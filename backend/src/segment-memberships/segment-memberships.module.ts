import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SegmentMembershipsController } from './segment-memberships.controller';
import { SegmentMembership, SegmentMembershipSchema } from './segment-membership.schema';
import { SegmentMembershipsService } from './segment-memberships.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: SegmentMembership.name, schema: SegmentMembershipSchema }])],
  controllers: [SegmentMembershipsController],
  providers: [SegmentMembershipsService],
})
export class SegmentMembershipsModule {}
