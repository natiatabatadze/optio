import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { BatchService } from './batch.service'
import { RedisService } from '../common/redis.service'

@Injectable()
export class BatchScheduler {
  private readonly logger = new Logger(BatchScheduler.name)

  constructor(
    private batchService: BatchService,
    private redis: RedisService,
  ) {}

  @Cron('*/1 * * * * *')
  async handleBatch() {
    const isDirty = await this.redis.get('batch:dirty')
    if (!isDirty) return

    const lock = await this.redis.get('batch:lock')
    if (lock) return

    const lastEvent = await this.redis.get('batch:last_event_ts')

    if (lastEvent) {
      const elapsed = Date.now() - Number(lastEvent)
      if (elapsed < 3000) {
        this.logger.log(`⏳ Debounce: waiting ${elapsed}ms / 3000ms — still collecting events`)
        return
      }
    }

    await this.redis.setEx('batch:lock', '1', 10)

    try {
      const customers = await this.redis.smembers('batch:customers')

      if (!customers.length) {
        this.logger.log('No customers in batch — clearing dirty flag')
        await this.redis.del('batch:dirty')
        await this.redis.del('batch:lock')
        return
      }

      const changedFields = await this.redis.smembers('batch:changedFields')

      this.logger.log(`🔥 Debounce window closed — flushing batch of ${customers.length} customers`)
      await this.batchService.processBatch(customers, changedFields.length ? changedFields : undefined)

      await this.redis.del('batch:customers')
      await this.redis.del('batch:changedFields')
      await this.redis.del('batch:dirty')
      await this.redis.del('batch:lock')
      await this.redis.del('batch:last_event_ts')
      this.logger.log(`Batch complete — Redis keys cleaned up`)

    } catch (err) {
      this.logger.error('Batch processing failed', err)
      await this.redis.del('batch:lock')
    }
  }
}