import { Component, Input, Output, EventEmitter, OnInit, signal, computed, inject } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { firstValueFrom } from 'rxjs'
import { CustomersService, Customer } from '../../services/customers.service'
import { SegmentsService } from '../../services/segments.service'

@Component({
  selector: 'app-static-members',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './static-members.component.html',
  styleUrl: './static-members.component.scss',
})
export class StaticMembersComponent implements OnInit {
  @Input() segmentId!: string
  @Input() segmentName!: string
  @Input() currentMemberIds: string[] = []
  @Output() saved = new EventEmitter<void>()
  @Output() cancelled = new EventEmitter<void>()

  private customersService = inject(CustomersService)
  private segmentsService = inject(SegmentsService)

  allCustomers = signal<Customer[]>([])
  selected = signal<Set<string>>(new Set())
  search = signal('')
  saving = signal(false)

  original = new Set<string>()

  filtered = computed(() => {
    const q = this.search().toLowerCase()
    return this.allCustomers().filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
    )
  })

  toAdd = computed(() => [...this.selected()].filter((id) => !this.original.has(id)).length)
  toRemove = computed(() => [...this.original].filter((id) => !this.selected().has(id)).length)
  hasChanges = computed(() => this.toAdd() > 0 || this.toRemove() > 0)

  ngOnInit() {
    this.original = new Set(this.currentMemberIds)
    this.selected.set(new Set(this.currentMemberIds))
    this.customersService.getAll().subscribe((customers) => {
      this.allCustomers.set(
        [...customers].sort((a, b) => {
          const aIn = this.original.has(a.id) ? 0 : 1
          const bIn = this.original.has(b.id) ? 0 : 1
          return aIn - bIn || a.name.localeCompare(b.name)
        }),
      )
    })
  }

  toggle(id: string) {
    this.selected.update((s) => {
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  selectAll() {
    this.selected.update(() => new Set(this.filtered().map((c) => c.id)))
  }

  clearAll() {
    this.selected.update((s) => {
      const next = new Set(s)
      this.filtered().forEach((c) => next.delete(c.id))
      return next
    })
  }

  isSelected(id: string) { return this.selected().has(id) }
  wasOriginal(id: string) { return this.original.has(id) }

  async apply() {
    this.saving.set(true)
    try {
      await firstValueFrom(this.segmentsService.setMembers(this.segmentId, [...this.selected()]))
      this.saved.emit()
    } finally {
      this.saving.set(false)
    }
  }
}
