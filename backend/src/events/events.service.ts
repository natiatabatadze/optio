import { Injectable } from '@nestjs/common'
import {
  ClientProxy,
  ClientProxyFactory,
  Transport,
} from '@nestjs/microservices'
import { SegmentsGateway } from '../ws/segments.gateway'

@Injectable()
export class EventsService {
  private client: ClientProxy

  constructor(
    private gateway: SegmentsGateway,
  ) {
    this.client = ClientProxyFactory.create({
      transport: Transport.RMQ,
      options: {
        urls: [process.env.RABBITMQ_URL ?? 'amqp://localhost:5672'],
        queue: 'events',
      },
    })
  }

  async emitCustomerUpdated(customerId: string) {
    return this.client.emit('customer.updated', { customerId })
  }

  async emitSegmentUpdated(
    segmentId: string,
    added: string[],
    removed: string[],
  ) {

    this.gateway.emitSegmentUpdate({
      segmentId,
      added,
      removed,
      timestamp: Date.now(),
    });

    return this.client.emit('segment.updated', {
      segmentId,
      added,
      removed,
    })
  }
}