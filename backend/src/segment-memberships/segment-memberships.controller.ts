import { Controller, Get, Post, Body, Param, Delete } from '@nestjs/common';
import { SegmentMembershipsService } from './segment-memberships.service';
import { SegmentMembership } from './segment-membership.schema';

@Controller('segment-memberships')
export class SegmentMembershipsController {
  constructor(private readonly segmentMembershipsService: SegmentMembershipsService) {}

  
}
