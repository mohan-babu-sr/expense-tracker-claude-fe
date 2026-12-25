import { DOCUMENT } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { ConnectionService } from '../../services/connection.service';
import { NotificationService } from '../../services/notification.service';

const BACK_ONLINE_MS = 3000;

/**
 * v20.0 (R108 AC4, design §67): says on every page that the device lost its connection, before something is typed for
 * nothing. In the page's flow, so it pushes the page down and covers nothing.
 */
@Component({
  selector: 'app-connection-bar',
  standalone: false,
  templateUrl: './connection-bar.html',
  styleUrl: './connection-bar.scss',
})
export class ConnectionBar {
  private readonly online = inject(ConnectionService).online;
  private readonly notify = inject(NotificationService);
  private readonly document = inject(DOCUMENT);
  protected readonly state = signal<'offline' | 'back' | null>(null);

  constructor() {
    effect((onCleanup) => {
      const online = this.online();
      untracked(() => {
        if (!online) {
          this.state.set('offline');
          // A form or sheet is open over the page: the bar is behind it, so say it on top as well.
          if (this.document.querySelector('.cdk-overlay-backdrop')) this.notify.error("You're offline. Nothing can be saved until you're back.");
        } else if (this.state() === 'offline') this.state.set('back');
      });
      if (!online) return;
      const timer = setTimeout(() => this.state.set(null), BACK_ONLINE_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
