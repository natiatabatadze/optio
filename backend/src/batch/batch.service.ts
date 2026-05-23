import { Injectable, Logger } from '@nestjs/common'
import { SegmentsService } from '../segments/segments.service'
import { RedisService } from '../common/redis.service'

const CHUNK_SIZE = 500

@Injectable()
export class BatchService {
  private readonly logger = new Logger(BatchService.name)

  constructor(
    private redis: RedisService,
    private segmentsService: SegmentsService,
  ) {}

  async processBatch(customerIds: string[], changedFields?: string[]) {
    const totalChunks = Math.ceil(customerIds.length / CHUNK_SIZE)
    this.logger.log(
      `Batch: ${customerIds.length} customers → ${totalChunks} chunk(s)` +
      (changedFields?.length ? ` | fields: [${changedFields.join(', ')}]` : ' | all segments'),
    )

    for (let i = 0; i < customerIds.length; i += CHUNK_SIZE) {
      const chunk = customerIds.slice(i, i + CHUNK_SIZE)
      const n = Math.floor(i / CHUNK_SIZE) + 1
      const t0 = Date.now()
      await this.segmentsService.recalculateForChunk(chunk, changedFields)
      this.logger.log(`Chunk ${n}/${totalChunks}: done in ${Date.now() - t0}ms`)
    }

    this.logger.log(`All ${totalChunks} chunk(s) processed`)
  }

  async addCustomerUpdate(customerId: string, changedFields?: string[]) {
    await this.redis.sadd('batch:customers', customerId)
    if (changedFields?.length) {
      await this.redis.saddMultiple('batch:changedFields', changedFields)
    }
    await this.redis.set('batch:last_event_ts', Date.now().toString())
    await this.redis.set('batch:dirty', '1')
  }

  async enqueueCustomerUpdates(customerIds: string[], changedFields?: string[]) {
    if (!customerIds.length) return
    await this.redis.saddMultiple('batch:customers', customerIds)
    if (changedFields?.length) {
      await this.redis.saddMultiple('batch:changedFields', changedFields)
    }
    await this.redis.set('batch:last_event_ts', Date.now().toString())
    await this.redis.set('batch:dirty', '1')
    this.logger.log(`📥 Enqueued ${customerIds.length} IDs into Redis set (single SADD)`)
  }
}
