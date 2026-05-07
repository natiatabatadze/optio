import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SegmentsModule } from './segments/segments.module';
import { CustomersModule } from './customers/customers.module';
import { SegmentMembershipsModule } from './segment-memberships/segment-memberships.module';
import { SegmentDeltasModule } from './segment-deltas/segment-deltas.module';
import { CommonModule } from './common/common.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    MongooseModule.forRoot(process.env.MONGODB_URI ?? 'mongodb://localhost:27017/optio'),
    CommonModule,
    SegmentsModule,
    CustomersModule,
    SegmentMembershipsModule,
    SegmentDeltasModule,
    ScheduleModule.forRoot(),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
