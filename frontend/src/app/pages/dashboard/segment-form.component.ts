import { Component, Input, Output, EventEmitter, OnInit } from '@angular/core'
import { FormsModule } from '@angular/forms'
import { Segment } from '../../services/segments.service'

interface RuleRow { field: string; operator: string; value: number }

@Component({
  selector: 'app-segment-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './segment-form.component.html',
  styleUrl: './segment-form.component.scss',
})
export class SegmentFormComponent implements OnInit {
  @Input() segment: Segment | null = null
  @Input() allSegments: Segment[] = []
  @Output() saved = new EventEmitter<any>()
  @Output() cancelled = new EventEmitter<void>()

  readonly FIELDS = [
    { value: 'lastTransactionDate', label: 'Days since last transaction' },
    { value: 'totalSpent',          label: 'Total spent (₾)'            },
    { value: 'transactionCount',    label: 'Transaction count'           },
    { value: 'isActive',            label: 'Is active (1 = yes, 0 = no)'},
  ]

  readonly OPERATORS = [
    { value: 'gt',  label: '>'  },
    { value: 'gte', label: '≥'  },
    { value: 'lt',  label: '<'  },
    { value: 'lte', label: '≤'  },
    { value: 'eq',  label: '='  },
    { value: 'ne',  label: '≠'  },
  ]

  name = ''
  id   = ''
  type: 'dynamic' | 'static' = 'dynamic'
  rules: RuleRow[] = []
  deps = new Set<string>()

  get isEdit()        { return !!this.segment }
  get candidateDeps() { return this.allSegments.filter(s => s.id !== this.segment?.id) }

  ngOnInit() {
    if (this.segment) {
      this.name  = this.segment.name
      this.id    = this.segment.id
      this.type  = this.segment.type
      this.rules = this.segment.rules.map(r => ({ ...r, value: Number(r.value) }))
      this.deps  = new Set(this.segment.dependsOn)
    }
  }

  onNameInput() {
    if (!this.isEdit) {
      this.id = this.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
    }
  }

  addRule() {
    this.rules = [...this.rules, { field: 'totalSpent', operator: 'gt', value: 0 }]
  }

  removeRule(i: number) {
    this.rules = this.rules.filter((_, idx) => idx !== i)
  }

  toggleDep(segId: string) {
    this.deps.has(segId) ? this.deps.delete(segId) : this.deps.add(segId)
    this.deps = new Set(this.deps)
  }

  save() {
    if (!this.name.trim() || !this.id.trim()) return
    this.saved.emit({
      id:        this.id.trim(),
      name:      this.name.trim(),
      type:      this.type,
      rules:     this.type === 'static' ? [] : this.rules,
      dependsOn: this.type === 'static' ? [] : [...this.deps],
    })
  }

  onOverlayClick(ev: MouseEvent) {
    if ((ev.target as HTMLElement).classList.contains('modal-overlay')) {
      this.cancelled.emit()
    }
  }
}
