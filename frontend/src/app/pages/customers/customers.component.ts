import { Component, signal, computed, inject, OnInit } from '@angular/core'
import { DatePipe, DecimalPipe } from '@angular/common'
import { firstValueFrom } from 'rxjs'
import { CustomersService, Customer } from '../../services/customers.service'

const PAGE_SIZE = 24

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './customers.component.html',
  styleUrl: './customers.component.scss',
})
export class CustomersComponent implements OnInit {
  private customersService = inject(CustomersService)

  customers = signal<Customer[]>([])
  loading = signal(false)
  pendingId = signal<string | null>(null)
  toast = signal<string | null>(null)

  page = signal(0)
  readonly pageSize = PAGE_SIZE

  totalPages = computed(() => Math.max(1, Math.ceil(this.customers().length / PAGE_SIZE)))
  pageStart = computed(() => this.page() * PAGE_SIZE + 1)
  pageEnd = computed(() => Math.min((this.page() + 1) * PAGE_SIZE, this.customers().length))
  pagedCustomers = computed(() =>
    this.customers().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE),
  )

  visiblePages = computed((): (number | null)[] => {
    const total = this.totalPages()
    const cur = this.page()
    if (total <= 7) return Array.from({ length: total }, (_, i) => i)
    const pages: (number | null)[] = [0]
    if (cur > 2) pages.push(null)
    for (let p = Math.max(1, cur - 1); p <= Math.min(total - 2, cur + 1); p++) pages.push(p)
    if (cur < total - 3) pages.push(null)
    pages.push(total - 1)
    return pages
  })

  ngOnInit() {
    this.load()
  }

  load() {
    this.customersService.getAll().subscribe((c) => {
      this.customers.set(c)
      this.page.set(0)
    })
  }

  prevPage() { this.page.update((p) => Math.max(0, p - 1)) }
  nextPage() { this.page.update((p) => Math.min(this.totalPages() - 1, p + 1)) }

  async addTxn(id: string, amount: number) {
    this.pendingId.set(id)
    try {
      await firstValueFrom(this.customersService.addTransaction(id, amount))
      this.customersService.getAll().subscribe((c) => this.customers.set(c))
      this.showToast(`+₾${amount} transaction for ${id}`)
    } finally {
      this.pendingId.set(null)
    }
  }

  async makeInactive(id: string) {
    this.pendingId.set(id)
    try {
      await firstValueFrom(this.customersService.makeInactive(id))
      this.customersService.getAll().subscribe((c) => this.customers.set(c))
      this.showToast(`${id} set inactive (120 days ago)`)
    } finally {
      this.pendingId.set(null)
    }
  }

  showToast(msg: string) {
    this.toast.set(msg)
    setTimeout(() => this.toast.set(null), 3000)
  }
}
