import { Controller, Get, Post, Patch, Delete, Param, Body, HttpCode, HttpStatus } from '@nestjs/common'
import { SegmentsService } from './segments.service'
import { SegmentsRepository } from './segments.repository'

@Controller('segments')
export class SegmentsController {
  constructor(
    private segmentsService: SegmentsService,
    private repo: SegmentsRepository,
  ) {}

  @Get()
  findAll() {
    return this.segmentsService.findAll()
  }

  @Post('seed')
  seed() {
    return this.segmentsService.seed()
  }

  @Post('recalculate')
  async recalculate() {
    await this.segmentsService.recalculateAll([])
    return { ok: true }
  }

  @Post()
  async create(@Body() body: any) {
    const segment = await this.segmentsService.create(body)
    if (segment.type === 'dynamic') {
      await this.segmentsService.recalculateAll([])
    }
    return segment
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.segmentsService.findById(id)
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: any) {
    const segment = await this.segmentsService.update(id, body)
    if (segment?.type === 'dynamic') {
      await this.segmentsService.recalculateAll([])
    }
    return segment
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.segmentsService.remove(id)
  }

  @Get(':id/members')
  getMembers(@Param('id') id: string) {
    return this.repo.getMemberDetails(id)
  }

  @Get(':id/deltas')
  getDeltas(@Param('id') id: string) {
    return this.repo.getDeltaHistory(id)
  }

  @Patch(':id/members')
  setMembers(@Param('id') id: string, @Body() body: { customerIds: string[] }) {
    return this.segmentsService.setStaticMembers(id, body.customerIds)
  }

  @Post(':id/refresh')
  refresh(@Param('id') id: string) {
    return this.segmentsService.refreshStatic(id)
  }
}
