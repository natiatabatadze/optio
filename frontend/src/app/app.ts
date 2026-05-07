import { Component } from '@angular/core'
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router'
import { SimBarComponent } from './shared/sim-bar.component'

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, SimBarComponent],
  template: `
    <nav class="nav">
      <span class="brand">OPTIO</span>
      <div class="links">
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{exact:true}">Segments</a>
        <a routerLink="/customers" routerLinkActive="active">Customers</a>
      </div>
    </nav>
    <app-sim-bar />
    <div class="page-content">
      <router-outlet />
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
    .nav {
      display: flex; align-items: center; padding: 0 20px; height: 52px;
      background: #0d1526; border-bottom: 1px solid #1e293b; flex-shrink: 0;
    }
    .brand { font-size: 16px; font-weight: 800; color: #6366f1; letter-spacing: .1em; margin-right: 28px; }
    .links { display: flex; gap: 4px; }
    .links a { padding: 6px 14px; border-radius: 6px; color: #64748b; font-size: 13px; font-weight: 500; transition: all .15s; }
    .links a:hover { background: #1e293b; color: #e2e8f0; }
    .links a.active { background: rgba(99,102,241,.15); color: #818cf8; }
    .page-content { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  `],
})
export class AppComponent {}
