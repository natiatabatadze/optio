import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SegmentDeltasController } from './segment-deltas.controller';
import { SegmentDeltasService } from './segment-deltas.service';
import { SegmentDelta, SegmentDeltaSchema } from './segment-delta.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: SegmentDelta.name, schema: SegmentDeltaSchema }])],
  controllers: [SegmentDeltasController],
  providers: [SegmentDeltasService],
})
export class SegmentDeltasModule {}
