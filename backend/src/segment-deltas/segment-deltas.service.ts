import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SegmentDelta, SegmentDeltaDocument } from './segment-delta.schema';

@Injectable()
export class SegmentDeltasService {
  constructor(
    @InjectModel(SegmentDelta.name) private deltaModel: Model<SegmentDeltaDocument>,
  ) {}

  async findAll(): Promise<SegmentDelta[]> {
    return this.deltaModel.find().exec();
  }

  async findBySegment(segmentId: string): Promise<SegmentDelta[]> {
    return this.deltaModel.find({ segmentId }).exec();
  }

  async create(delta: SegmentDelta): Promise<SegmentDelta> {
    const createdDelta = new this.deltaModel(delta);
    return createdDelta.save();
  }
}
