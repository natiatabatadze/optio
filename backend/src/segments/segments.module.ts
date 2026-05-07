import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SegmentsController } from './segments.controller';
import { SegmentsService } from './segments.service';
import { SegmentsRepository } from './segments.repository';
import { Segment, SegmentSchema } from './segment.schema';
import { SegmentMembership, SegmentMembershipSchema } from '../segment-memberships/segment-membership.schema';
import { SegmentDelta, SegmentDeltaSchema } from '../segment-deltas/segment-delta.schema';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { EventsConsumer } from '../events/events.consumer';
import { EventsService } from '../events/events.service';
import { RedisService } from '../common/redis.service';
import { BatchService } from '../batch/batch.service';
import { BatchScheduler } from '../batch/batch.scheduler';
import { GraphService } from './graph/graph.service';
import { GraphCache } from './graph/graph.cache';
import { SegmentsGateway } from '../ws/segments.gateway';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Segment.name, schema: SegmentSchema },
      { name: SegmentMembership.name, schema: SegmentMembershipSchema },
      { name: SegmentDelta.name, schema: SegmentDeltaSchema },
      { name: Customer.name, schema: CustomerSchema },
    ]),
    ClientsModule.register([
      {
        name: 'EVENTS_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL ?? 'amqp://localhost:5672'],
          queue: 'segments',
        },
      },
    ]),
  ],
  controllers: [SegmentsController, EventsConsumer],
  providers: [
    SegmentsService,
    SegmentsRepository,
    EventsService,
    RedisService,
    BatchService,
    BatchScheduler,
    GraphService,
    GraphCache,
    SegmentsGateway,
  ],
  exports: [EventsService, SegmentsService, SegmentsRepository, BatchService],
})
export class SegmentsModule {}
