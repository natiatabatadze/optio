import { Controller } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { EventPattern, Payload } from '@nestjs/microservices'
import { Model } from 'mongoose'
import { BatchService } from '../batch/batch.service'
import { SegmentsGateway } from '../ws/segments.gateway'
import { Customer, CustomerDocument } from '../customers/customer.schema'

@Controller()
export class EventsConsumer {
  constructor(
    private batchService: BatchService,
    private gateway: SegmentsGateway,
    @InjectModel(Customer.name) private customerModel: Model<CustomerDocument>,
  ) {}

  @EventPattern('customer.updated')
  async handleCustomerUpdated(@Payload() data: any) {
    await this.batchService.addCustomerUpdate(data.customerId)
  }

  @EventPattern('customer.created')
  async handleCustomerCreated(@Payload() data: any) {
    await this.batchService.addCustomerUpdate(data.customerId)
  }

  @EventPattern('customer.deleted')
  async handleCustomerDeleted(@Payload() data: any) {
    await this.batchService.addCustomerUpdate(data.customerId)
  }

  @EventPattern('segment.updated')
  async handleSegmentUpdated(@Payload() data: any) {
    const { segmentId, added = [], removed = [] } = data
    if (!added.length && !removed.length) return

    const customers = await this.customerModel
      .find({ id: { $in: [...added, ...removed] } }, { id: 1, name: 1, _id: 0 })
      .lean()
      .exec() as any[]
    const nameMap = Object.fromEntries(customers.map((c) => [c.id, c.name]))

    for (const customerId of added) {
      this.gateway.emitCampaignAction({
        action: 'enroll',
        customerId,
        customerName: nameMap[customerId] ?? customerId,
        segmentId,
        timestamp: Date.now(),
      })
    }

    for (const customerId of removed) {
      this.gateway.emitCampaignAction({
        action: 'unenroll',
        customerId,
        customerName: nameMap[customerId] ?? customerId,
        segmentId,
        timestamp: Date.now(),
      })
    }
  }
}
