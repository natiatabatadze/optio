import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose'
import { Document } from 'mongoose'

export type CustomerDocument = Customer & Document

@Schema({ timestamps: true })
export class Customer {
  @Prop({ required: true, unique: true })
  id!: string

  @Prop({ required: true })
  name!: string

  @Prop()
  email?: string

  @Prop({ default: 0 })
  totalSpent!: number

  @Prop()
  lastTransactionDate?: Date

  @Prop({ default: 0 })
  transactionCount!: number

  @Prop({ default: true })
  isActive!: boolean
}

export const CustomerSchema = SchemaFactory.createForClass(Customer)
