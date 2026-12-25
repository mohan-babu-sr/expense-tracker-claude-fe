import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

/**
 * v20.0 (R108, design §67): does the device have a connection? The browser is only sure when it says no: Wi-Fi without
 * internet behind it counts as online.
 */
@Injectable({ providedIn: 'root' })
export class ConnectionService {
  private readonly state = signal(navigator.onLine !== false);
  readonly online = this.state.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    win?.addEventListener('online', () => this.state.set(true));
    win?.addEventListener('offline', () => this.state.set(false));
  }
}
