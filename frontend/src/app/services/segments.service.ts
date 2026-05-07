import { Injectable, signal, inject } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { Subject } from 'rxjs'
import { SocketService } from './socket.service'

export const API = 'http://localhost:3000'

export interface Segment {
  id: string
  name: string
  type: 'dynamic' | 'static'
  dependsOn: string[]
  rules: { field: string; operator: string; value: number }[]
  memberCount: number
  frozenAt?: string
}

export interface DeltaEvent {
  segmentId: string
  added: string[]
  removed: string[]
  timestamp: number
}

@Injectable({ providedIn: 'root' })
export class SegmentsService {
  private http = inject(HttpClient)
  private socket = inject(SocketService)

  segments = signal<Segment[]>([])
  deltaEvents$ = new Subject<DeltaEvent>()
  campaignActions$ = new Subject<any>()

  constructor() {
    this.socket.connect()
    this.socket.on('segments.batch', (batch: DeltaEvent[]) => {
      this.segments.update((segs) =>
        segs.map((s) => {
          const delta = batch.find((b) => b.segmentId === s.id)
          if (!delta) return s
          return { ...s, memberCount: Math.max(0, s.memberCount + delta.added.length - delta.removed.length) }
        }),
      )
      batch.forEach((delta) => this.deltaEvents$.next(delta))
    })
    this.socket.on('campaign.batch', (events: any[]) => {
      events.forEach((ev) => this.campaignActions$.next(ev))
    })
  }

  load() {
    this.http.get<Segment[]>(`${API}/segments`).subscribe((segs) => this.segments.set(segs))
  }

  seed() {
    return this.http.post<Segment[]>(`${API}/segments/seed`, {})
  }

  recalculate() {
    return this.http.post<any>(`${API}/segments/recalculate`, {})
  }

  getMembers(id: string) {
    return this.http.get<any[]>(`${API}/segments/${id}/members`)
  }

  getDeltas(id: string) {
    return this.http.get<any[]>(`${API}/segments/${id}/deltas`)
  }

  refresh(id: string) {
    return this.http.post<any>(`${API}/segments/${id}/refresh`, {})
  }

  createSegment(data: Partial<Segment>) {
    return this.http.post<Segment>(`${API}/segments`, data)
  }

  updateSegment(id: string, data: Partial<Segment>) {
    return this.http.patch<Segment>(`${API}/segments/${id}`, data)
  }

  deleteSegment(id: string) {
    return this.http.delete(`${API}/segments/${id}`)
  }

  setMembers(id: string, customerIds: string[]) {
    return this.http.patch<any>(`${API}/segments/${id}/members`, { customerIds })
  }
}
