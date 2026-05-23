import { Injectable, Logger } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { Cron, CronExpression } from '@nestjs/schedule'
import { Segment, SegmentDocument, SegmentRule } from './segment.schema'
import { Customer, CustomerDocument } from '../customers/customer.schema'
import { EventsService } from '../events/events.service'
import { GraphService } from './graph/graph.service'
import { SegmentsRepository } from './segments.repository'

type GraphCache = {
  segmentMap: Map<string, any>
  levels: string[][]
  fieldIndex: Map<string, string[]>
}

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

  private graphCache: GraphCache | null = null
  private graphBuildInFlight: Promise<GraphCache> | null = null

  private loadGraph(): Promise<GraphCache> {
    if (this.graphCache) return Promise.resolve(this.graphCache)
    return (this.graphBuildInFlight ??= this.buildGraphCache().finally(() => {
      this.graphBuildInFlight = null
    }))
  }

  private async buildGraphCache(): Promise<GraphCache> {
    const segments = await this.segmentModel.find().lean().exec() as any[]
    try {
      this.graphService.build(segments)
    } catch (err) {
      this.logger.error('Graph build failed — cache not updated', err)
      throw err
    }

    const segmentMap = new Map<string, any>(segments.map((s) => [s.id, s]))
    const order = this.graphService.getOrder(segments)
    const levels = this.buildLevels(segmentMap, order)

    const fieldIndex = new Map<string, string[]>()
    for (const seg of segments) {
      for (const rule of seg.rules ?? []) {
        const list = fieldIndex.get(rule.field) ?? []
        list.push(seg.id)
        fieldIndex.set(rule.field, list)
      }
    }

    this.graphCache = { segmentMap, levels, fieldIndex }
    return this.graphCache
  }

  
  private getAffectedLevels(changedFields: string[]): string[][] {
    const { fieldIndex, levels } = this.graphCache!

    const direct = [...new Set(changedFields.flatMap((field) => fieldIndex.get(field) ?? []))]
    if (!direct.length) return []

    const downstream = this.graphService.getAffected(direct)
    const affected = new Set([...direct, ...downstream])

    return levels
      .map((level) => level.filter((segId) => affected.has(segId)))
      .filter((level) => level.length > 0)
  }

  private invalidateGraphCache() {
    this.graphCache = null
    this.graphBuildInFlight = null
  }

  async findAll(): Promise<Segment[]> {
    return this.segmentModel.find().lean().exec() as any
  }

  async findById(id: string): Promise<Segment | null> {
    return this.segmentModel.findOne({ id }).lean().exec() as any
  }

  async create(data: Partial<Segment>): Promise<Segment> {
    const doc = new this.segmentModel(data)
    const saved = await doc.save()
    this.invalidateGraphCache()
    return saved as any
  }

  async update(id: string, data: any): Promise<Segment | null> {
    const { id: _id, ...payload } = data
    const result = await this.segmentModel
      .findOneAndUpdate({ id }, { $set: payload }, { new: true })
      .lean()
      .exec() as any
    this.invalidateGraphCache()
    return result
  }

  async remove(id: string): Promise<void> {
    await this.repo.deleteSegmentData(id)
    this.invalidateGraphCache()
  }

  async seed(): Promise<Segment[]> {
    await this.repo.clearAll()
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
    const result = await this.segmentModel.insertMany(docs) as any
    this.invalidateGraphCache()
    return result
  }

  async setStaticMembers(segmentId: string, customerIds: string[]) {
    const segment = await this.segmentModel.findOne({ id: segmentId }).lean().exec() as any
    if (!segment || segment.type !== 'static') throw new Error('Not a static segment')

    const newMembers = new Set(customerIds)
    const { added, removed } = await this.repo.computeFullDelta(segmentId, customerIds)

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
    if (!segment || segment.type !== 'static') throw new Error('Segment not found or not static')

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

  async recalculateAll() {
    const { segmentMap, levels } = await this.loadGraph()
    if (!segmentMap.size) return

    const idDocs = await this.customerModel.find({}, { id: 1, _id: 0 }).lean().exec() as any[]
    const allIds = idDocs.map((c: any) => c.id)
    if (!allIds.length) return

    const CHUNK_SIZE = 500
    this.logger.log(
      `recalculateAll: ${allIds.length} customers, ${levels.length} dep level(s), ` +
      `${Math.ceil(allIds.length / CHUNK_SIZE)} chunk(s)`,
    )

    for (const level of levels) {
      const dynamic = level
        .map((segId) => segmentMap.get(segId))
        .filter((s): s is any => s != null && s.type !== 'static')

      if (!dynamic.length) continue

      for (let i = 0; i < allIds.length; i += CHUNK_SIZE) {
        const chunk = allIds.slice(i, i + CHUNK_SIZE)
        const depSets = await this.prefetchDepSets(dynamic, chunk)
        await Promise.all(dynamic.map((segment) => this.processSegmentChunk(segment, chunk, depSets)))
      }
    }

    const dynamicIds = [...segmentMap.values()]
      .filter((s) => s.type !== 'static')
      .map((s) => s.id)
    const counts = await this.repo.countMemberships(dynamicIds)
    await Promise.all(counts.map(({ segmentId, count }) => this.repo.updateMemberCount(segmentId, count)))
  }

  
  async recalculateForChunk(customerIds: string[], changedFields?: string[]) {
    const { segmentMap, levels } = await this.loadGraph()
    if (!segmentMap.size) return

    const activeLevels = changedFields?.length
      ? this.getAffectedLevels(changedFields)
      : levels

    if (!activeLevels.length) return

    for (const level of activeLevels) {
      const dynamic = level
        .map((segId) => segmentMap.get(segId))
        .filter((s): s is any => s != null && s.type !== 'static')

      if (!dynamic.length) continue

      const depSets = await this.prefetchDepSets(dynamic, customerIds)
      await Promise.all(
        dynamic.map((segment) => this.processSegmentChunk(segment, customerIds, depSets)),
      )
    }
  }

  
  private buildLevels(segmentMap: Map<string, any>, order: string[]): string[][] {
    const levelOf = new Map<string, number>()
    for (const segId of order) {
      const seg = segmentMap.get(segId)
      if (!seg) continue
      const deps = (seg.dependsOn ?? []) as string[]
      const level = deps.length
        ? deps.reduce((max, d) => Math.max(max, levelOf.get(d) ?? 0), 0) + 1
        : 0
      levelOf.set(segId, level)
    }
    const maxLevel = levelOf.size ? [...levelOf.values()].reduce((a, b) => Math.max(a, b), 0) : 0
    const result: string[][] = Array.from({ length: maxLevel + 1 }, () => [])
    for (const [segId, level] of levelOf) result[level].push(segId)
    return result
  }

  private async prefetchDepSets(segments: any[], customerIds: string[]): Promise<Map<string, Set<string>>> {
    const depIds = [...new Set(segments.flatMap((s) => s.dependsOn ?? []))]
    if (!depIds.length) return new Map()
    const entries = await Promise.all(
      depIds.map(async (dep) => [dep, await this.repo.getMembersForChunk(dep, customerIds)] as const),
    )
    return new Map(entries)
  }

  private async processSegmentChunk(segment: any, customerIds: string[], depSets: Map<string, Set<string>>) {
    let scopedIds = customerIds
    if (segment.dependsOn?.length) {
      for (const dep of segment.dependsOn as string[]) {
        scopedIds = scopedIds.filter((id) => depSets.get(dep)!.has(id))
      }
    }

    // Evaluate rules directly in MongoDB — no customer data enters Node.js
    let candidates: Set<string>
    const rules: SegmentRule[] = segment.rules ?? []
    if (scopedIds.length && rules.length) {
      const docs = await this.customerModel
        .find({ $and: [{ id: { $in: scopedIds } }, this.buildMongoFilter(rules)] }, { id: 1, _id: 0 })
        .lean()
        .exec() as any[]
      candidates = new Set(docs.map((d: any) => d.id))
    } else {
      candidates = new Set(scopedIds)
    }

    const { added, removed } = await this.repo.computeChunkDelta(
      segment.id, customerIds, [...candidates],
    )

    if (!added.length && !removed.length) return

    this.logger.log(`  [${segment.id}] +${added.length} / -${removed.length}`)

    await this.repo.applyChunkDelta(segment.id, added, removed)
    await this.repo.incrementMemberCount(segment.id, added.length - removed.length)
    await this.repo.saveDelta(segment.id, added, removed)
    await this.events.emitSegmentUpdated(segment.id, added, removed)
  }

  private buildMongoFilter(rules: SegmentRule[]): Record<string, any> {
    const opMap: Record<string, string> = {
      gt: '$gt', gte: '$gte', lt: '$lt', lte: '$lte', eq: '$eq', ne: '$ne',
    }
    const dateFlip: Record<string, string> = {
      gt: '$lt', gte: '$lte', lt: '$gt', lte: '$gte', eq: '$eq', ne: '$ne',
    }

    const conditions = rules.map((rule) => {
      const val = Number(rule.value)
      if (rule.field === 'lastTransactionDate') {
        const cutoff = new Date(Date.now() - val * 86_400_000)
        return { lastTransactionDate: { [dateFlip[rule.operator]]: cutoff } }
      }
      return { [rule.field]: { [opMap[rule.operator]]: val } }
    })

    return conditions.length === 1 ? conditions[0] : { $and: conditions }
  }


  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async expireInactiveCustomers() {
    const { segmentMap } = await this.loadGraph()
    const inactivityDays = this.getInactivityThreshold(segmentMap)
    if (inactivityDays === null) return

    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - inactivityDays)

    const expired = await this.customerModel
      .find({ isActive: true, lastTransactionDate: { $lt: cutoff } }, { id: 1, _id: 0 })
      .lean()
      .exec() as any[]

    if (!expired.length) return

    const expiredIds = expired.map((c: any) => c.id)
    await this.customerModel.updateMany(
      { id: { $in: expiredIds } },
      { $set: { isActive: false } },
    )

    this.logger.log(`Expired ${expired.length} customer(s) past ${inactivityDays}-day threshold`)
    await this.recalculateAll()
  }

  private getInactivityThreshold(segmentMap: Map<string, any>): number | null {
    const days: number[] = []
    for (const seg of segmentMap.values()) {
      if (seg.type !== 'dynamic') continue
      for (const rule of seg.rules ?? []) {
        if (rule.field === 'lastTransactionDate' && (rule.operator === 'lt' || rule.operator === 'lte')) {
          days.push(Number(rule.value))
        }
      }
    }
    return days.length ? days.reduce((min, d) => Math.min(min, d), Infinity) : null
  }

}
