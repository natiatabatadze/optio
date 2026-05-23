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
    const docs = await this.membershipModel
      .find({ segmentId }, { customerId: 1, _id: 0 })
      .lean()
      .exec()
    return new Set((docs as any[]).map((d) => d.customerId))
  }

  async getMembersForChunk(segmentId: string, customerIds: string[]): Promise<Set<string>> {
    if (!customerIds.length) return new Set()
    const docs = await this.membershipModel
      .find({ segmentId, customerId: { $in: customerIds } }, { customerId: 1, _id: 0 })
      .lean()
      .exec()
    return new Set((docs as any[]).map((d) => d.customerId))
  }

  async computeFullDelta(
    segmentId: string,
    newMemberIds: string[],
  ): Promise<{ added: string[]; removed: string[] }> {
    const result = await this.membershipModel.aggregate([
      { $match: { segmentId } },
      { $group: { _id: null, existing: { $addToSet: '$customerId' } } },
      {
        $project: {
          _id: 0,
          added:   { $setDifference: [newMemberIds, '$existing'] },
          removed: { $setDifference: ['$existing', newMemberIds] },
        },
      },
    ])

    if (!result.length) return { added: newMemberIds, removed: [] }
    return result[0] as { added: string[]; removed: string[] }
  }

  async computeChunkDelta(
    segmentId: string,
    customerIds: string[],     // full chunk scope
    newCandidateIds: string[], // desired members within this chunk
  ): Promise<{ added: string[]; removed: string[] }> {
    const result = await this.membershipModel.aggregate([
      { $match: { segmentId, customerId: { $in: customerIds } } },
      { $group: { _id: null, existing: { $addToSet: '$customerId' } } },
      {
        $project: {
          _id: 0,
          added:   { $setDifference: [newCandidateIds, '$existing'] },
          removed: { $setDifference: ['$existing', newCandidateIds] },
        },
      },
    ])

    if (!result.length) return { added: newCandidateIds, removed: [] }
    return result[0] as { added: string[]; removed: string[] }
  }

  async applyChunkDelta(segmentId: string, added: string[], removed: string[]): Promise<void> {
    const ops: Promise<any>[] = []
    if (added.length) {
      ops.push(
        this.membershipModel.bulkWrite(
          added.map((customerId) => ({
            updateOne: {
              filter: { segmentId, customerId },
              update: { $setOnInsert: { segmentId, customerId } },
              upsert: true,
            },
          })),
          { ordered: false },
        ),
      )
    }
    if (removed.length) {
      ops.push(this.membershipModel.deleteMany({ segmentId, customerId: { $in: removed } }))
    }
    if (ops.length) await Promise.all(ops)
  }

  async incrementMemberCount(segmentId: string, delta: number): Promise<void> {
    if (delta === 0) return
    await this.segmentModel.updateOne({ id: segmentId }, { $inc: { memberCount: delta } })
  }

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

  async countMemberships(segmentIds: string[]): Promise<{ segmentId: string; count: number }[]> {
    const result = await this.membershipModel.aggregate([
      { $match: { segmentId: { $in: segmentIds } } },
      { $group: { _id: '$segmentId', count: { $sum: 1 } } },
    ])
    const countMap = new Map((result as any[]).map((r) => [r._id, r.count]))
    return segmentIds.map((id) => ({ segmentId: id, count: countMap.get(id) ?? 0 }))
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
