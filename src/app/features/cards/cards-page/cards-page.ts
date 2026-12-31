import { BreakpointObserver } from '@angular/cdk/layout';
import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, filter, map, merge } from 'rxjs';
import { CardService } from '../../../core/services/card.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LayoutService } from '../../../core/services/layout.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Card, CardDetails, CardList } from '../../../shared/models';
import { byDue, dueChip, shortDate } from '../../../shared/utils/card-text';
import { todayIso } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { amountsHidden } from '../../../shared/utils/privacy';
import { CardForm } from '../card-form/card-form';
import { RemoveCardSheet } from '../remove-card-sheet/remove-card-sheet';

/** From here the list and a card stand side by side (an iPad held upright too). */
const TWO_COLUMNS = '(min-width: 740px)';

/**
 * Credit cards (v26.0, R122, design §81.6). `/cards` is the list, `/cards/:id` one card; side by side on tablet and laptop, where the
 * first card is open by itself. A removed card is a page of its own. `?pay=1` (a reminder) opens Record payment.
 */
@Component({
  selector: 'app-cards-page',
  standalone: false,
  templateUrl: './cards-page.html',
  styleUrl: './cards-page.scss',
})
export class CardsPage {
  private readonly cards = inject(CardService);
  private readonly payments = inject(CardPayments);
  private readonly forms = inject(FormWindow);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  protected readonly phone = inject(LayoutService).isPhone;
  protected readonly hidden = amountsHidden;
  private readonly cameFromApp = !!this.router.currentNavigation()?.previousNavigation;

  private readonly wide = toSignal(inject(BreakpointObserver).observe(TWO_COLUMNS).pipe(map((s) => s.matches)), { requireSync: true });
  protected readonly id = toSignal(this.route.paramMap.pipe(map((p) => p.get('id'))), { requireSync: true });

  protected readonly list = signal<CardList | null>(null);
  protected readonly loadError = signal(false);
  protected readonly mine = computed(() => byDue(this.list()?.mine ?? []));
  /** Side by side only for a card in the list; a removed one stands alone. */
  protected readonly split = computed(() => this.wide() && (!this.id() || !this.list() || this.mine().some((c) => c.id === this.id())));
  protected readonly alone = computed(() => !!this.id() && !this.split());
  protected readonly openId = computed(() => this.id() ?? (this.wide() ? (this.mine()[0]?.id ?? null) : null));

  private readonly details = signal<CardDetails | null>(null);
  protected readonly card = computed(() => (this.details()?.id === this.openId() ? this.details() : null));
  protected readonly cardError = signal<'' | 'gone' | 'failed'>('');
  private listRequest?: Subscription;
  private cardRequest?: Subscription;

  protected readonly dueChip = dueChip;
  protected readonly total = computed(() => this.mine().reduce((sum, c) => sum + Math.round(c.left * 100), 0) / 100);
  protected readonly nextText = computed(() => {
    const first = this.mine().find((c) => c.left > 0);
    if (!first) return this.mine().length ? 'Everything is paid' : '';
    const due = first.bill!.dueOn;
    return due < todayIso() ? `${first.name} was due on ${shortDate(due)}` : `Next: ${first.name}, ${inrExact(first.left)} by ${shortDate(due)}`;
  });

  constructor() {
    effect(() => {
      if (!this.id() || this.wide()) untracked(() => !this.list() && this.loadList());
    });
    effect(() => {
      const id = this.openId();
      this.cardError.set('');
      if (id) untracked(() => this.loadCard(id));
    });
    const events = inject(ExpenseEventsService);
    merge(this.cards.changed$, inject(RefreshService).refresh$, events.added$, events.changed$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.reload());
  }

  private reload(): void {
    if (this.list() || !this.id()) this.loadList();
    const id = this.openId();
    if (id) this.loadCard(id);
  }

  protected loadList(): void {
    this.listRequest?.unsubscribe();
    this.loadError.set(false);
    this.listRequest = this.cards.list().subscribe({
      next: (list) => this.list.set(list),
      error: () => this.loadError.set(!this.list()), // a failed refresh keeps what is on screen
    });
  }

  protected loadCard(id: string): void {
    this.cardRequest?.unsubscribe();
    this.cardError.set('');
    this.cardRequest = this.cards.get(id).subscribe({
      next: (card) => {
        this.details.set(card);
        this.payFromLink(card);
      },
      error: (err: HttpErrorResponse) => this.cardError.set(err.status === 404 ? 'gone' : this.card() ? '' : 'failed'),
    });
  }

  /** Once: going back must not open it again. */
  private payFromLink(card: CardDetails): void {
    if (!this.route.snapshot.queryParamMap.has('pay')) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    if (card.left > 0 && !card.removedOn) this.payments.open({ card }).subscribe();
  }

  /** "₹4,000 paid of ₹12,000" with its bar, only when a part is paid. */
  protected partPaid(c: Card): { pct: number; text: string } | null {
    const b = c.bill;
    if (!b || b.paid <= 0 || b.left <= 0) return null;
    return { pct: this.hidden() ? 0 : (b.paid / b.total) * 100, text: `${inrExact(b.paid)} paid of ${inrExact(b.total)}` };
  }

  protected add(): void {
    CardForm.open(this.forms)
      .pipe(filter(Boolean))
      .subscribe((card) => card !== 'remove' && this.wide() && this.show(card.id));
  }

  protected edit(card: CardDetails): void {
    CardForm.open(this.forms, card)
      .pipe(filter((r) => r === 'remove'))
      .subscribe(() => this.askRemove(this.card() ?? card));
  }

  private askRemove(card: CardDetails): void {
    RemoveCardSheet.open(this.forms, card).subscribe((result) => {
      if (result === 'removed') void this.router.navigate(['/cards'], { replaceUrl: true, info: 'still' });
      // Paid everything → the question again, this time with Remove.
      else if (result === 'pay') this.payments.open({ card, everything: true }).subscribe(() => this.cards.get(card.id).subscribe((now) => this.askRemove(now)));
    });
  }

  private show(id: string): void {
    void this.router.navigate(['/cards', id], { info: 'still' });
  }

  protected readonly back = () => {
    if (this.cameFromApp) this.location.back();
    else void this.router.navigate(['/cards'], { replaceUrl: true });
  };
}
