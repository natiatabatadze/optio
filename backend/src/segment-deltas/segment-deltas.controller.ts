import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { SegmentDeltasService } from './segment-deltas.service';
import { SegmentDelta } from './segment-delta.schema';

@Controller('segment-deltas')
export class SegmentDeltasController {
  constructor(private readonly segmentDeltasService: SegmentDeltasService) {}

  @Get()
  async findAll(): Promise<SegmentDelta[]> {
    return this.segmentDeltasService.findAll();
  }

  @Get('segment/:segmentId')
  async findBySegment(@Param('segmentId') segmentId: string): Promise<SegmentDelta[]> {
    return this.segmentDeltasService.findBySegment(segmentId);
  }

  @Post()
  async create(@Body() delta: SegmentDelta): Promise<SegmentDelta> {
    return this.segmentDeltasService.create(delta);
  }
}
