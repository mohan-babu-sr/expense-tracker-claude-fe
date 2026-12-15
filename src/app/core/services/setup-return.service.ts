import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/**
 * v16.2 (R67 AC2, design §31.9): "Back to Get started". Home sets it just before a Get started step leaves Home
 * (limits, regular payments, goal, reminders); the shell shows a link at the top of the page while it is set; any
 * arrival on Home clears it. Memory only — a reload forgets it.
 */
@Injectable({ providedIn: 'root' })
export class SetupReturnService {
  private readonly router = inject(Router);
  private readonly active = signal(false);
  readonly show = this.active.asReadonly();

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        if (e.urlAfterRedirects.startsWith('/dashboard')) this.active.set(false);
      });
  }

  /** Call right before navigating away from Home for a Get started step. */
  leaveHome(): void {
    this.active.set(true);
  }
}
