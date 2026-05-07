import { Logger } from '@nestjs/common'
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets'
import { Cron } from '@nestjs/schedule'
import { Server } from 'socket.io'

interface SegmentDelta {
  added: string[]
  removed: string[]
  timestamp: number
}

@WebSocketGateway({ cors: { origin: '*' } })
export class SegmentsGateway {
  @WebSocketServer() server!: Server
  private readonly logger = new Logger(SegmentsGateway.name)

  private segmentBuffer = new Map<string, SegmentDelta>()
  private campaignBuffer: any[] = []

  emitSegmentUpdate(payload: { segmentId: string; added: string[]; removed: string[]; timestamp: number }) {
    const existing = this.segmentBuffer.get(payload.segmentId)
    if (existing) {
      existing.added.push(...payload.added)
      existing.removed.push(...payload.removed)
      existing.timestamp = payload.timestamp
    } else {
      this.segmentBuffer.set(payload.segmentId, {
        added: [...payload.added],
        removed: [...payload.removed],
        timestamp: payload.timestamp,
      })
    }
  }

  emitCampaignAction(payload: any) {
    this.campaignBuffer.push(payload)
  }

  @Cron('*/1 * * * * *')
  flush() {
    if (this.segmentBuffer.size) {
      const batch = Array.from(this.segmentBuffer.entries()).map(([segmentId, delta]) => ({
        segmentId,
        ...delta,
      }))
      this.server.emit('segments.batch', batch)
      this.logger.log(`Flushed ${batch.length} segment update(s) (${batch.reduce((n, b) => n + b.added.length + b.removed.length, 0)} member changes)`)
      this.segmentBuffer.clear()
    }

    if (this.campaignBuffer.length) {
      this.server.emit('campaign.batch', this.campaignBuffer)
      this.logger.log(`Flushed ${this.campaignBuffer.length} campaign action(s)`)
      this.campaignBuffer = []
    }
  }
}
