import { Component, signal, inject } from '@angular/core'
import { firstValueFrom } from 'rxjs'
import { SegmentsService } from '../services/segments.service'
import { CustomersService } from '../services/customers.service'

@Component({
  selector: 'app-sim-bar',
  standalone: true,
  templateUrl: './sim-bar.component.html',
  styleUrl: './sim-bar.component.scss',
})
export class SimBarComponent {
  private segmentsService = inject(SegmentsService)
  private customersService = inject(CustomersService)

  loading = signal(false)
  toast = signal<string | null>(null)

  async seedAll() {
    this.loading.set(true)
    try {
      await firstValueFrom(this.segmentsService.seed())
      await firstValueFrom(this.customersService.seed())
      this.segmentsService.load()
      this.showToast('Data seeded and segments recalculated!')
    } finally {
      this.loading.set(false)
    }
  }

  async simulate20k() {
    this.loading.set(true)
    try {
      const r: any = await firstValueFrom(this.customersService.simulate20k())
      this.segmentsService.load()
      this.showToast(`${r.count} customers added — segments recalculated`)
    } finally {
      this.loading.set(false)
    }
  }

  async update20k() {
    this.loading.set(true)
    try {
      const r: any = await firstValueFrom(this.customersService.update20k())
      this.showToast(`${r.count} customers updated — batch processing after 3s debounce`)
    } finally {
      this.loading.set(false)
    }
  }

  async clearAll() {
    if (!confirm('Delete ALL customers and segment data? This cannot be undone.')) return
    this.loading.set(true)
    try {
      await firstValueFrom(this.customersService.clearAll())
      this.segmentsService.load()
      this.showToast('All data cleared')
    } finally {
      this.loading.set(false)
    }
  }

  private showToast(msg: string) {
    this.toast.set(msg)
    setTimeout(() => this.toast.set(null), 3000)
  }
}
