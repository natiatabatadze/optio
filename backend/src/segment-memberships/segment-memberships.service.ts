import { Injectable } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { SegmentMembership, SegmentMembershipDocument } from './segment-membership.schema'

@Injectable()
export class SegmentMembershipsService {
  constructor(
    @InjectModel(SegmentMembership.name)
    private membershipModel: Model<SegmentMembershipDocument>,
  ) {}

  async findAll() {
    return this.membershipModel.find().lean().exec()
  }

  async findBySegment(segmentId: string) {
    return this.membershipModel.find({ segmentId }).lean().exec()
  }

  async findByCustomer(customerId: string) {
    return this.membershipModel.find({ customerId }).lean().exec()
  }
}
