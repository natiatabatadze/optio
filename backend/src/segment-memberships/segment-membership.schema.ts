import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SegmentMembershipDocument = SegmentMembership & Document;

@Schema()
export class SegmentMembership {
  @Prop({ required: true })
  segmentId!: string;

  @Prop({ required: true })
  customerId!: string;

  @Prop({ default: Date.now })
  joinedAt!: Date;

  @Prop({ type: Object })
  snapshotData?: Record<string, any>;
}

export const SegmentMembershipSchema = SchemaFactory.createForClass(SegmentMembership);
