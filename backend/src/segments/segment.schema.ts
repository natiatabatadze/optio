import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose'
import { Document } from 'mongoose'

export type SegmentDocument = Segment & Document

export interface SegmentRule {
  field: string
  operator: string
  value: number | string
}

@Schema({ timestamps: true })
export class Segment {
  @Prop({ required: true, unique: true })
  id!: string

  @Prop({ required: true })
  name!: string

  @Prop({ enum: ['dynamic', 'static'], default: 'dynamic' })
  type!: string

  @Prop({ type: [String], default: [] })
  dependsOn!: string[]

  @Prop({ type: [Object], default: [] })
  rules!: SegmentRule[]

  @Prop()
  frozenAt?: Date

  @Prop({ default: 0 })
  memberCount!: number
}

export const SegmentSchema = SchemaFactory.createForClass(Segment)
