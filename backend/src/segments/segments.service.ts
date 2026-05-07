import { Injectable, Logger } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { Cron, CronExpression } from '@nestjs/schedule'
import { Segment, SegmentDocument, SegmentRule } from './segment.schema'
import { Customer, CustomerDocument } from '../customers/customer.schema'
import { EventsService } from '../events/events.service'
import { GraphService } from './graph/graph.service'
import { SegmentsRepository } from './segments.repository'

@Injectable()
export class SegmentsService {
  private readonly logger = new Logger(SegmentsService.name)

  constructor(
    @InjectModel(Segment.name) private segmentModel: Model<SegmentDocument>,
    @InjectModel(Customer.name) private customerModel: Model<CustomerDocument>,
    private events: EventsService,
    private graphService: GraphService,
    private repo: SegmentsRepository,
  ) {}

  async findAll(): Promise<Segment[]> {
    return this.segmentModel.find().lean().exec() as any
  }

  async findById(id: string): Promise<Segment | null> {
    return this.segmentModel.findOne({ id }).lean().exec() as any
  }

  async create(data: Partial<Segment>): Promise<Segment> {
    const doc = new this.segmentModel(data)
    return doc.save() as any
  }

  async update(id: string, data: any): Promise<Segment | null> {
    const { id: _id, ...payload } = data
    return this.segmentModel
      .findOneAndUpdate({ id }, { $set: payload }, { new: true })
      .lean()
      .exec() as any
  }

  async remove(id: string): Promise<void> {
    await this.repo.deleteSegmentData(id)
  }

  async seed(): Promise<Segment[]> {
    await this.segmentModel.deleteMany({})

    const docs = [
      {
        id: 'active-buyers',
        name: 'Active Buyers',
        type: 'dynamic',
        dependsOn: [],
        rules: [{ field: 'lastTransactionDate', operator: 'lt', value: 30 }],
        memberCount: 0,
      },
      {
        id: 'vip-customers',
        name: 'VIP Customers',
        type: 'dynamic',
        dependsOn: [],
        rules: [{ field: 'totalSpent', operator: 'gt', value: 5000 }],
        memberCount: 0,
      },
      {
        id: 'risk-group',
        name: 'Risk Group',
        type: 'dynamic',
        dependsOn: [],
        rules: [
          { field: 'lastTransactionDate', operator: 'gt', value: 90 },
          { field: 'transactionCount', operator: 'gt', value: 0 },
        ],
        memberCount: 0,
      },
      {
        id: 'vip-at-risk',
        name: 'VIP at Risk',
        type: 'dynamic',
        dependsOn: ['vip-customers', 'risk-group'],
        rules: [],
        memberCount: 0,
      },
      {
        id: 'march-campaign',
        name: 'March Campaign',
        type: 'static',
        dependsOn: [],
        rules: [],
        memberCount: 0,
        frozenAt: new Date('2024-03-01'),
      },
    ]

    return this.segmentModel.insertMany(docs) as any
  }

  async recalculateAll(_customerIds: string[]) {
    const segments = await this.segmentModel.find().lean().exec() as any[]
    if (!segments.length) return

    const allCustomers = await this.customerModel.find({}).lean().exec() as any[]

    try {
      this.graphService.build(segments)
    } catch (err) {
      console.error('Graph build error:', err)
      return
    }

    const order = this.graphService.getOrder(segments)
    const computedMembers = new Map<string, Set<string>>()

    for (const segId of order) {
      const segment = segments.find((s) => s.id === segId)
      if (!segment) continue

      if (segment.type === 'static') {
        computedMembers.set(segment.id, await this.repo.getMembers(segment.id))
        continue
      }

      const oldMembers = await this.repo.getMembers(segment.id)
      const newMembers = this.evaluateSegment(segment, allCustomers, computedMembers)
      computedMembers.set(segment.id, newMembers)

      const { added, removed } = this.diff(oldMembers, newMembers)

      await this.repo.replaceDynamicMembers(segment.id, newMembers)
      await this.repo.updateMemberCount(segment.id, newMembers.size)

      if (added.length || removed.length) {
        await this.repo.saveDelta(segment.id, added, removed)
        await this.events.emitSegmentUpdated(segment.id, added, removed)
      }
    }
  }

  async setStaticMembers(segmentId: string, customerIds: string[]) {
    const segment = await this.segmentModel.findOne({ id: segmentId }).lean().exec() as any
    if (!segment || segment.type !== 'static') throw new Error('Not a static segment')

    const oldMembers = await this.repo.getMembers(segmentId)
    const newMembers = new Set(customerIds)
    const { added, removed } = this.diff(oldMembers, newMembers)

    const customers = await this.customerModel.find({ id: { $in: customerIds } }).lean().exec() as any[]
    const snapshotMap = new Map(customers.map((c) => [c.id, c]))

    await this.repo.freezeStaticSnapshot(segmentId, newMembers, snapshotMap)
    await this.repo.updateMemberCount(segmentId, newMembers.size)
    await this.segmentModel.updateOne({ id: segmentId }, { frozenAt: new Date() })

    if (added.length || removed.length) {
      await this.repo.saveDelta(segmentId, added, removed)
      await this.events.emitSegmentUpdated(segmentId, added, removed)
    }

    return { added: added.length, removed: removed.length, total: newMembers.size }
  }

  async refreshStatic(segmentId: string) {
    const segment = await this.segmentModel.findOne({ id: segmentId }).lean().exec() as any
    if (!segment || segment.type !== 'static') {
      throw new Error('Segment not found or not static')
    }

    const members = await this.repo.getMembers(segmentId)
    const memberIds = [...members]
    const customers = await this.customerModel.find({ id: { $in: memberIds } }).lean().exec() as any[]
    const snapshotMap = new Map(customers.map((c) => [c.id, c]))

    await this.repo.freezeStaticSnapshot(segmentId, members, snapshotMap)
    await this.repo.updateMemberCount(segmentId, members.size)
    await this.segmentModel.updateOne({ id: segmentId }, { frozenAt: new Date() })

    this.logger.log(`Static snapshot refreshed [${segmentId}]: ${members.size} members with current data`)

    return { added: 0, removed: 0 }
  }

  evaluateSegment(
    segment: any,
    allCustomers: any[],
    computedMembers: Map<string, Set<string>>,
  ): Set<string> {
    let candidates: Set<string>

    if (segment.dependsOn?.length) {
      const sets = segment.dependsOn.map(
        (dep: string) => computedMembers.get(dep) ?? new Set<string>(),
      )
      candidates = sets.reduce((acc: Set<string>, s: Set<string>) =>
        new Set([...acc].filter((x) => s.has(x))),
      )
    } else {
      candidates = new Set(allCustomers.map((c) => c.id))
    }

    for (const rule of segment.rules ?? []) {
      candidates = this.applyRule(candidates, rule, allCustomers)
    }

    return candidates
  }

  applyRule(candidates: Set<string>, rule: SegmentRule, customers: any[]): Set<string> {
    const now = new Date()
    const result = new Set<string>()

    for (const id of candidates) {
      const customer = customers.find((c) => c.id === id)
      if (!customer) continue

      let fieldValue: any = customer[rule.field]
      const threshold = Number(rule.value)

      if (rule.field === 'lastTransactionDate') {
        if (!fieldValue) {
          fieldValue = rule.operator === 'gt' || rule.operator === 'gte' ? 99999 : -1
        } else {
          const diffMs = now.getTime() - new Date(fieldValue).getTime()
          fieldValue = Math.floor(diffMs / 86400000)
        }
      }

      let pass = false
      switch (rule.operator) {
        case 'gt':  pass = fieldValue > threshold; break
        case 'gte': pass = fieldValue >= threshold; break
        case 'lt':  pass = fieldValue < threshold; break
        case 'lte': pass = fieldValue <= threshold; break
        case 'eq':  pass = fieldValue == threshold; break
        case 'ne':  pass = fieldValue != threshold; break
      }

      if (pass) result.add(id)
    }

    return result
  }

  async recalculateForChunk(customerIds: string[]) {
    const segments = await this.segmentModel.find().lean().exec() as any[]
    if (!segments.length) return

    const customers = await this.customerModel.find({ id: { $in: customerIds } }).lean().exec() as any[]
    if (!customers.length) return

    try {
      this.graphService.build(segments)
    } catch (err) {
      this.logger.error('Graph build error:', err)
      return
    }

    const order = this.graphService.getOrder(segments)
    const chunkSet = new Set(customerIds)

    const fullMemberSets = new Map<string, Set<string>>()

    for (const segId of order) {
      const segment = segments.find((s) => s.id === segId)
      if (!segment) continue

      if (segment.type === 'static') {
        fullMemberSets.set(segId, await this.repo.getMembers(segId))
        continue
      }

      const existingMembers = await this.repo.getMembers(segId)

      let candidates = new Set(customers.map((c) => c.id))

      if (segment.dependsOn?.length) {
        const parentSets = segment.dependsOn.map(
          (dep: string) => fullMemberSets.get(dep) ?? new Set<string>(),
        )
        candidates = parentSets.reduce(
          (acc: Set<string>, s: Set<string>) => new Set([...acc].filter((id) => s.has(id))),
          candidates,
        )
      }

      for (const rule of segment.rules ?? []) {
        candidates = this.applyRule(candidates, rule, customers)
      }

      const added = [...candidates].filter((id) => !existingMembers.has(id))
      const removed = customerIds.filter((id) => existingMembers.has(id) && !candidates.has(id))

      const newMembers = new Set([...existingMembers].filter((id) => !chunkSet.has(id)))
      candidates.forEach((id) => newMembers.add(id))
      fullMemberSets.set(segId, newMembers)

      if (!added.length && !removed.length) {
        this.logger.log(`  [${segId}] no changes in this chunk`)
        continue
      }

      this.logger.log(`  [${segId}] +${added.length} added / -${removed.length} removed → total ${newMembers.size}`)
      await this.repo.replaceDynamicMembers(segId, newMembers)
      await this.repo.updateMemberCount(segId, newMembers.size)
      await this.repo.saveDelta(segId, added, removed)
      await this.events.emitSegmentUpdated(segId, added, removed)
    }
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async expireInactiveCustomers() {
    const inactivityDays = await this.getInactivityThreshold()
    if (inactivityDays === null) {
      await this.recalculateAll([])
      return
    }

    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - inactivityDays)

    const expired = await this.customerModel
      .find({ isActive: true, lastTransactionDate: { $lt: cutoff } })
      .lean()
      .exec() as any[]

    if (!expired.length) return

    await this.customerModel.updateMany(
      { id: { $in: expired.map((c: any) => c.id) } },
      { $set: { isActive: false } },
    )

    this.logger.log(
      `Expired ${expired.length} customer(s) past ${inactivityDays}-day threshold: ` +
      expired.map((c: any) => c.name).join(', '),
    )
    await this.recalculateAll([])
  }

  private async getInactivityThreshold(): Promise<number | null> {
    const segments = await this.segmentModel.find({ type: 'dynamic' }).lean().exec() as any[]
    const days = segments
      .flatMap((s: any) => s.rules ?? [])
      .filter((r: any) => r.field === 'lastTransactionDate' && (r.operator === 'lt' || r.operator === 'lte'))
      .map((r: any) => Number(r.value))

    return days.length ? Math.min(...days) : null
  }

  diff(oldSet: Set<string>, newSet: Set<string>): { added: string[]; removed: string[] } {
    return {
      added: [...newSet].filter((x) => !oldSet.has(x)),
      removed: [...oldSet].filter((x) => !newSet.has(x)),
    }
  }
}
