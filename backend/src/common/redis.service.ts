import { Injectable, OnModuleDestroy } from '@nestjs/common'
import Redis from 'ioredis'

@Injectable()
export class RedisService implements OnModuleDestroy {
  private client = new Redis({
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    retryStrategy: (times) => Math.min(times * 200, 5000),
    maxRetriesPerRequest: null,
  })

  constructor() {
    this.client.on('error', (err: Error) => console.error(`[Redis] ${err.message}`))
  }

  async set(key: string, value: string) {
    return this.client.set(key, value)
  }
  async setEx(key: string, value: string, ttlSeconds: number) {
    return this.client.set(key, value, 'EX', ttlSeconds)
  }

  async get(key: string) {
    return this.client.get(key)
  }

  async sadd(key: string, value: string) {
    return this.client.sadd(key, value)
  }

  async saddMultiple(key: string, values: string[]) {
    if (!values.length) return
    return this.client.sadd(key, ...values)
  }

  async smembers(key: string) {
    return this.client.smembers(key)
  }

  async del(key: string) {
    return this.client.del(key)
  }

  async quit() {
    await this.client.quit()
  }

  onModuleDestroy() {
    return this.quit()
  }
}