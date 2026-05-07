import { Injectable, inject } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { API } from './segments.service'

export interface Customer {
  id: string
  name: string
  email?: string
  totalSpent: number
  lastTransactionDate?: string
  transactionCount: number
  isActive: boolean
}

@Injectable({ providedIn: 'root' })
export class CustomersService {
  private http = inject(HttpClient)

  getAll() {
    return this.http.get<Customer[]>(`${API}/customers`)
  }

  seed() {
    return this.http.post<any>(`${API}/customers/seed`, {})
  }

  simulateRandom() {
    return this.http.post<any>(`${API}/customers/simulate`, {})
  }

  simulateBulk() {
    return this.http.post<any>(`${API}/customers/simulate-bulk`, {})
  }

  updateBulk() {
    return this.http.post<any>(`${API}/customers/update-bulk`, {})
  }

  simulate20k() {
    return this.http.post<any>(`${API}/customers/simulate-20k`, {})
  }

  update20k() {
    return this.http.post<any>(`${API}/customers/update-20k`, {})
  }

  clearAll() {
    return this.http.post<any>(`${API}/customers/clear-all`, {})
  }

  addTransaction(id: string, amount: number) {
    return this.http.post<any>(`${API}/customers/${id}/transaction`, { amount })
  }

  makeInactive(id: string) {
    const d = new Date()
    d.setDate(d.getDate() - 120)
    return this.http.post<any>(`${API}/customers/${id}/profile`, {
      isActive: false,
      lastTransactionDate: d.toISOString(),
    })
  }
}
