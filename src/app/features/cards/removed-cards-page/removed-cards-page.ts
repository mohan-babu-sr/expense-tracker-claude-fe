import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { merge } from 'rxjs';
import { CardService } from '../../../core/services/card.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { CardFields } from '../../../shared/models';

/** Cards I removed (v26.0, R122 AC17): only to look at their bills and payments. */
@Component({
  selector: 'app-removed-cards-page',
  standalone: false,
  templateUrl: './removed-cards-page.html',
  styleUrl: './removed-cards-page.scss',
})
export class RemovedCardsPage {
  private readonly cards = inject(CardService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly cameFromApp = !!this.router.currentNavigation()?.previousNavigation;
  protected readonly list = signal<CardFields[] | null>(null);
  protected readonly loadError = signal(false);

  constructor() {
    this.load();
    merge(this.cards.changed$, inject(RefreshService).refresh$).pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  protected load(): void {
    this.loadError.set(false);
    this.cards.removed().subscribe({ next: (list) => this.list.set(list), error: () => this.loadError.set(!this.list()) });
  }

  protected readonly back = () => {
    if (this.cameFromApp) this.location.back();
    else void this.router.navigate(['/cards'], { replaceUrl: true });
  };
}
