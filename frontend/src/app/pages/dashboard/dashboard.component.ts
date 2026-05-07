import { Component, signal, computed, inject, OnInit, OnDestroy } from '@angular/core'
import { DatePipe, DecimalPipe } from '@angular/common'
import { firstValueFrom, Subscription } from 'rxjs'
import { SegmentsService, Segment, DeltaEvent } from '../../services/segments.service'
import { SegmentFormComponent } from './segment-form.component'
import { StaticMembersComponent } from './static-members.component'

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, DecimalPipe, SegmentFormComponent, StaticMembersComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  private segmentsService = inject(SegmentsService)

  segments = this.segmentsService.segments
  selectedId = signal<string | null>(null)
  selectedSegment = computed(() => this.segments().find((s) => s.id === this.selectedId()) ?? null)
  members = signal<any[]>([])
  deltas = signal<any[]>([])
  deltaFeed = signal<DeltaEvent[]>([])
  campaignLog = signal<any[]>([])
  recentDelta = signal<DeltaEvent | null>(null)
  showForm = signal(false)
  editingSegment = signal<Segment | null>(null)
  showMembersEditor = signal(false)
  loading = signal(false)
  toast = signal<string | null>(null)

  currentMemberIds = computed(() => this.members().map((m) => m.id))

  private subs: Subscription[] = []
  private deltaFlashTimer: any = null

  ngOnInit() {
    this.segmentsService.load()

    this.subs.push(
      this.segmentsService.deltaEvents$.subscribe((ev) => {
        this.deltaFeed.update((f) => [ev, ...f].slice(0, 40))
        this.segmentsService.load()
        if (this.selectedId() === ev.segmentId) {
          this.loadDetails(ev.segmentId)
          this.flashDelta(ev)
        }
      }),
      this.segmentsService.campaignActions$.subscribe((ev) => {
        this.campaignLog.update((l) => [ev, ...l].slice(0, 60))
      }),
    )
  }

  ngOnDestroy() {
    this.subs.forEach((s) => s.unsubscribe())
    clearTimeout(this.deltaFlashTimer)
  }

  private flashDelta(ev: DeltaEvent) {
    this.recentDelta.set(ev)
    clearTimeout(this.deltaFlashTimer)
    this.deltaFlashTimer = setTimeout(() => this.recentDelta.set(null), 4000)
  }

  select(id: string) {
    this.selectedId.set(id)
    this.loadDetails(id)
  }

  loadDetails(id: string) {
    this.segmentsService.getMembers(id).subscribe((m) => this.members.set(m))
    this.segmentsService.getDeltas(id).subscribe((d) => this.deltas.set(d))
  }

  openMembersEditor() {
    this.showMembersEditor.set(true)
  }

  async onMembersSaved() {
    this.showMembersEditor.set(false)
    const id = this.selectedId()
    if (id) this.loadDetails(id)
    this.segmentsService.load()
    this.showToast('Members updated')
  }

  async refreshStatic(id: string) {
    this.loading.set(true)
    try {
      const r: any = await firstValueFrom(this.segmentsService.refresh(id))
      this.segmentsService.load()
      this.loadDetails(id)
      this.showToast(`Snapshot refreshed: +${r.added} joined, −${r.removed} left`)
    } finally {
      this.loading.set(false)
    }
  }

  openCreate() {
    this.editingSegment.set(null)
    this.showForm.set(true)
  }

  openEdit(seg: Segment, ev: Event) {
    ev.stopPropagation()
    this.editingSegment.set(seg)
    this.showForm.set(true)
  }

  closeForm() { this.showForm.set(false) }

  async onSegmentSaved(data: any) {
    this.loading.set(true)
    try {
      if (this.editingSegment()) {
        await firstValueFrom(this.segmentsService.updateSegment(this.editingSegment()!.id, data))
        this.showToast(`"${data.name}" updated`)
        if (this.selectedId() === this.editingSegment()!.id) this.loadDetails(this.editingSegment()!.id)
      } else {
        await firstValueFrom(this.segmentsService.createSegment(data))
        this.showToast(`"${data.name}" created`)
      }
      this.segmentsService.load()
      this.closeForm()
    } finally {
      this.loading.set(false)
    }
  }

  async deleteSegment(seg: Segment, ev: Event) {
    ev.stopPropagation()
    if (!confirm(`Delete segment "${seg.name}"? This also removes all its membership and delta history.`)) return
    this.loading.set(true)
    try {
      await firstValueFrom(this.segmentsService.deleteSegment(seg.id))
      if (this.selectedId() === seg.id) this.selectedId.set(null)
      this.segmentsService.load()
      this.showToast(`"${seg.name}" deleted`)
    } finally {
      this.loading.set(false)
    }
  }

  joinNames(arr: { id: string; name: string }[]): string {
    return arr.map((m) => m.name).join(', ')
  }

  ruleLabel(rule: any): string {
    const fieldMap: Record<string, string> = {
      lastTransactionDate: 'Last Txn',
      totalSpent: 'Total Spent',
      transactionCount: 'Txn Count',
      isActive: 'Active',
    }
    const opMap: Record<string, string> = { gt: '>', lt: '<', gte: '≥', lte: '≤', eq: '=', ne: '≠' }
    const f = fieldMap[rule.field] ?? rule.field
    const op = opMap[rule.operator] ?? rule.operator
    const v = rule.field === 'lastTransactionDate' ? `${rule.value}d` : rule.value
    return `${f} ${op} ${v}`
  }

  showToast(msg: string) {
    this.toast.set(msg)
    setTimeout(() => this.toast.set(null), 3000)
  }
}
