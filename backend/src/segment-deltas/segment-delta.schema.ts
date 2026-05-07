import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SegmentDeltaDocument = SegmentDelta & Document;

@Schema()
export class SegmentDelta {
  @Prop({ required: true })
  segmentId!: string;

  @Prop([String])
  added!: string[];

  @Prop([String])
  removed!: string[];

  @Prop({ default: Date.now })
  timestamp!: Date;
}

export const SegmentDeltaSchema = SchemaFactory.createForClass(SegmentDelta);
