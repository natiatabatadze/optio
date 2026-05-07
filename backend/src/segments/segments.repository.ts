import { Injectable } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { Segment, SegmentDocument } from './segment.schema'
import { Customer, CustomerDocument } from '../customers/customer.schema'

@Injectable()
export class SegmentsRepository {
  constructor(
    @InjectModel(Segment.name) private segmentModel: Model<SegmentDocument>,
    @InjectModel('SegmentMembership') private membershipModel: Model<any>,
    @InjectModel('SegmentDelta') private deltaModel: Model<any>,
    @InjectModel(Customer.name) private customerModel: Model<CustomerDocument>,
  ) {}

  async getMembers(segmentId: string): Promise<Set<string>> {
    const docs = await this.membershipModel.find({ segmentId })
    return new Set(docs.map((d: any) => d.customerId))
  }

  // For dynamic segments only — called by the recalculation engine.
  // Static segments must never pass through here; use freezeStaticSnapshot instead.
  async replaceDynamicMembers(segmentId: string, members: Set<string>) {
    const seg = await this.segmentModel.findOne({ id: segmentId }, { type: 1 }).lean() as any
    if (seg?.type === 'static') {
      throw new Error(`[SegmentsRepository] Refusing to overwrite static segment "${segmentId}". Use freezeStaticSnapshot() for explicit snapshots.`)
    }
    await this.membershipModel.deleteMany({ segmentId })
    const docs = [...members].map((customerId) => ({ segmentId, customerId }))
    if (docs.length) await this.membershipModel.insertMany(docs)
  }

  // Only called for static segments — stores a snapshot of customer data at freeze time.
  async freezeStaticSnapshot(segmentId: string, members: Set<string>, snapshotMap?: Map<string, any>) {
    await this.membershipModel.deleteMany({ segmentId })
    const docs = [...members].map((customerId) => ({
      segmentId,
      customerId,
      snapshotData: snapshotMap?.get(customerId) ?? null,
    }))
    if (docs.length) await this.membershipModel.insertMany(docs)
  }

  async updateMemberCount(segmentId: string, count: number) {
    await this.segmentModel.updateOne({ id: segmentId }, { $set: { memberCount: count } })
  }

  async saveDelta(segmentId: string, added: string[], removed: string[]) {
    await this.deltaModel.create({ segmentId, added, removed, timestamp: new Date() })
  }

  async getDeltaHistory(segmentId: string, limit = 20) {
    const deltas = await this.deltaModel.find({ segmentId }).sort({ timestamp: -1 }).limit(limit).lean().exec()
    const allIds = [...new Set((deltas as any[]).flatMap((d: any) => [...(d.added ?? []), ...(d.removed ?? [])]))]
    const customers = await this.customerModel.find({ id: { $in: allIds } }, { id: 1, name: 1, _id: 0 }).lean().exec()
    const nameMap = Object.fromEntries((customers as any[]).map((c) => [c.id, c.name]))
    return (deltas as any[]).map((d) => ({
      ...d,
      added: (d.added ?? []).map((id: string) => ({ id, name: nameMap[id] ?? id })),
      removed: (d.removed ?? []).map((id: string) => ({ id, name: nameMap[id] ?? id })),
    }))
  }

  async getMemberDetails(segmentId: string) {
    const memberships = await this.membershipModel.find({ segmentId }).lean().exec() as any[]
    if (memberships.length && memberships[0].snapshotData) {
      return memberships.map((m) => m.snapshotData)
    }
    const customerIds = memberships.map((m) => m.customerId)
    return this.customerModel.find({ id: { $in: customerIds } }).lean().exec()
  }

  async findAll(): Promise<Segment[]> {
    return this.segmentModel.find().lean().exec() as any
  }

  async findById(id: string): Promise<Segment | null> {
    return this.segmentModel.findOne({ id }).lean().exec() as any
  }

  async getAllMemberships() {
    return this.membershipModel.find()
  }

  async deleteSegmentData(segmentId: string) {
    await Promise.all([
      this.segmentModel.deleteOne({ id: segmentId }),
      this.membershipModel.deleteMany({ segmentId }),
      this.deltaModel.deleteMany({ segmentId }),
    ])
  }

  async clearAll() {
    await Promise.all([
      this.segmentModel.deleteMany({}),
      this.membershipModel.deleteMany({}),
      this.deltaModel.deleteMany({}),
    ])
  }
}
