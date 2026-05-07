import { Injectable } from '@angular/core'
import { io, Socket } from 'socket.io-client'

@Injectable({
  providedIn: 'root',
})
export class SocketService {
  private socket!: Socket

  connect() {
    this.socket = io('http://localhost:3000', {
      transports: ['websocket'],
    })

    this.socket.on('connect', () => {
      console.log('🟢 connected:', this.socket.id)
    })

    this.socket.on('disconnect', () => {
      console.log('🔴 disconnected')
    })
  }

  on(event: string, callback: (data: any) => void) {
    this.socket.on(event, callback)
  }

  emit(event: string, data: any) {
    this.socket.emit(event, data)
  }
}