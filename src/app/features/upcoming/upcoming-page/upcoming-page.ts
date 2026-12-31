import { DatePipe } from '@angular/common';
import { Component, LOCALE_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Subscription, catchError, filter, forkJoin, interval, of, switchMap, tap } from 'rxjs';
import { LayoutService } from '../../../core/services/layout.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { quietContext } from '../../../core/interceptors/http-context.tokens';
import { CardService } from '../../../core/services/card.service';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { OUTCOME_WORDS } from '../../../shared/components/upcoming-item/upcoming-item';
import { CardDue, Upcoming } from '../../../shared/models';
import { inrExact } from '../../../shared/utils/money';
import { currentMonth, daysUntil, monthLabel } from '../../../shared/utils/date.utils';
import { AddedSheet } from '../added-sheet/added-sheet';
import { MarkDoneSheet } from '../mark-done-sheet/mark-done-sheet';
import { FormWindow } from '../../../shared/components/form/form-window';
import { UpcomingDialog } from '../upcoming-dialog/upcoming-dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RefreshService } from '../../../core/services/refresh.service';
import { haptic } from '../../../shared/utils/motion';

/** A payment of the group, or the bill of a card of mine (v26.0, R122 AC21). */
interface UpcomingRow {
  id: string;
  due: string;
  amount: number;
  payment?: Upcoming;
  card?: CardDue;
}

interface UpcomingGroup {
  key: string;
  title: string;
  items: UpcomingRow[];
  /** null = no total (the Done list). */
  total: number | null;
}

const row = (payment: Upcoming): UpcomingRow => ({ id: payment.id, due: payment.dueDate.slice(0, 10), amount: payment.amount, payment });
const sum = (items: UpcomingRow[]) => items.reduce((s, i) => s + i.amount, 0);

/**
 * Upcoming page (R14 AC2–AC5; v18.1 R87): open payments grouped Overdue / This week / Next 30 days / Later, each with its
 * total, the 30-day total (overdue included) in the hero, an Open / Done switch, add / edit (with Delete) and Mark done.
 * Grouping and "days left" are computed here from today's LOCAL date (design §9.2), not on the server.
 */
@Component({
  selector: 'app-upcoming-page',
  standalone: false,
  templateUrl: './upcoming-page.html',
  styleUrl: './upcoming-page.scss',
})
export class UpcomingPage {
  private readonly upcomingService = inject(UpcomingService);
  private readonly cardService = inject(CardService);
  private readonly payments = inject(CardPayments);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly forms = inject(FormWindow);
  private readonly layout = inject(LayoutService);
  private readonly expenses = inject(ExpenseService);
  private readonly expenseEvents = inject(ExpenseEventsService);
  private readonly datePipe = new DatePipe(inject(LOCALE_ID));

  protected readonly status = signal<'open' | 'done'>('open');
  protected readonly items = signal<Upcoming[] | null>(null);
  /** My open card bills, for me only; null = they could not load. */
  protected readonly cards = signal<CardDue[] | null>([]);
  private request?: Subscription;
  /** Ticks every 30 s, so Undo leaves the Done list when its 10 minutes are over (R90 AC1). */
  private readonly clock = signal(Date.now());

  /** R87 AC1 — the server already sorts by due date, so each group stays sorted. Empty groups are hidden. */
  protected readonly groups = computed<UpcomingGroup[]>(() => {
    const groups: UpcomingGroup[] = [
      { key: 'overdue', title: 'Overdue', items: [], total: 0 },
      { key: 'week', title: 'This week', items: [], total: 0 },
      { key: 'next30', title: 'Next 30 days', items: [], total: 0 },
      { key: 'later', title: 'Later', items: [], total: 0 },
    ];
    const cards = (this.cards() ?? []).map((card): UpcomingRow => ({ id: card.id, due: card.dueOn, amount: card.left, card }));
    for (const item of [...cards, ...(this.items() ?? []).map(row)].sort((a, b) => a.due.localeCompare(b.due))) {
      const days = daysUntil(item.due);
      groups[days < 0 ? 0 : days <= 7 ? 1 : days <= 30 ? 2 : 3].items.push(item);
    }
    return groups.filter((g) => g.items.length).map((g) => ({ ...g, total: sum(g.items) }));
  });

  /** R87 AC7 — the Done list by month, newest first (as sent). */
  protected readonly doneGroups = computed<UpcomingGroup[]>(() => {
    const groups = new Map<string, UpcomingGroup>();
    for (const item of this.items() ?? []) {
      const key = this.datePipe.transform(item.doneAt, 'yyyy-MM') ?? '';
      const title = key === currentMonth() ? 'This month' : monthLabel(key);
      if (!groups.has(key)) groups.set(key, { key, title, items: [], total: null });
      groups.get(key)!.items.push(row(item));
    }
    return [...groups.values()];
  });

  /** R14 AC3 — total of everything due in the next 30 days, overdue included. */
  protected readonly next30Total = computed(() =>
    this.groups()
      .filter((g) => g.key !== 'later')
      .reduce((s, g) => s + (g.total ?? 0), 0),
  );
  protected readonly overdueCount = computed(() => this.countIn('overdue'));
  protected readonly weekCount = computed(() => this.countIn('week'));

  protected readonly subtitle = computed(() =>
    this.status() === 'done' ? 'Last 50 payments marked done' : 'Payments you know are coming',
  );

  /** v26.2 (R126 AC6): the payment whose message was tapped; opened when the Done list is there. */
  private wanted: string | null = null;

  constructor() {
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((q) => {
      const added = q.get('added');
      if (!added) return;
      this.wanted = added === 'all' ? null : added;
      if (this.status() === 'done') this.load();
      else this.status.set('done');
      // Leaves the address, so the same message works again.
      void router.navigate([], { relativeTo: route, queryParams: { added: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.cardService.changed$.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    interval(30_000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.clock.set(Date.now()));
    effect(() => {
      this.status();
      this.items.set(null); // the other list → placeholders; a reload keeps what is on screen
      untracked(() => this.load());
    });
  }

  private countIn(key: string): number {
    return this.groups().find((g) => g.key === key)?.items.length ?? 0;
  }

  /** v19.2 (R100 AC1) */
  protected readonly loadError = signal(false);

  protected load(): void {
    this.request?.unsubscribe(); // switching Open / Done quickly: the newer request wins
    this.loadError.set(false);
    const cards = this.status() === 'open' ? this.cardService.due(quietContext()).pipe(catchError(() => of(null))) : of([]);
    this.request = forkJoin([this.upcomingService.list(this.status()), cards]).subscribe({
      next: ([list, due]) => {
        this.cards.set(due);
        this.items.set(list);
        this.openWanted(list);
      },
      error: () => this.loadError.set(!this.items()), // a failed refresh keeps what is on screen
    });
  }

  /** AC21: a card's bill is paid, never "marked done": the expenses are already counted. */
  protected payCard(card: CardDue): void {
    this.payments.openFor(card.id).subscribe();
  }

  protected add(): void {
    UpcomingDialog.open(this.forms)
      .pipe(filter(Boolean))
      .subscribe(() => this.showOpen());
  }

  protected edit(item: Upcoming): void {
    UpcomingDialog.open(this.forms, { item })
      .pipe(filter(Boolean))
      .subscribe((result) => (result === 'delete' ? this.remove(item) : this.load()));
  }

  /**
   * R87 AC2–AC5: the sheet asks what to do with the money and saves; then "Added to Expenses · next one due 25 Jan" with
   * Undo for 8 s, which also takes the expense and the next one back.
   */
  protected markDone(item: Upcoming): void {
    MarkDoneSheet.open(this.forms, item)
      .pipe(
        filter(Boolean),
        tap(() => this.load()),
        filter((result) => result !== 'reload'),
        switchMap(({ done, next, expense }) => {
          haptic(); // R38 AC4
          if (expense) this.expenseEvents.notifyAdded(expense); // totals elsewhere refresh
          const what = OUTCOME_WORDS[done.outcome ?? 'not_added'];
          const message = next ? `${what} · next one due ${this.datePipe.transform(next.dueDate, 'd MMM y')}` : what;
          return this.notification.undo(message, 'Undo', 8000).pipe(
            switchMap(() => this.upcomingService.undoDone(item.id)),
            tap(() => expense && this.expenseEvents.notifyChanged()),
          );
        }),
      )
      .subscribe(() => {
        this.notification.success('Undone: the payment is open again');
        this.load();
      });
  }

  private openWanted(list: Upcoming[]): void {
    if (!this.wanted || this.status() !== 'done') return;
    const item = list.find((i) => i.id === this.wanted);
    this.wanted = null;
    if (item?.byItself) this.view(item);
    else if (!item) this.notification.success('It was undone. The payment is under Open.');
  }

  protected view(item: Upcoming): void {
    AddedSheet.open(this.forms, item)
      .pipe(filter(Boolean))
      .subscribe((what) => (what === 'undo' ? this.undo(item) : this.changeExpense(item.expenseId!)));
  }

  private changeExpense(id: string): void {
    this.expenses
      .get(id)
      .pipe(
        switchMap((expense) => ExpenseFormDialog.open(this.dialog, this.layout.fullScreenForms(), { expense })),
        filter(Boolean),
      )
      .subscribe(() => this.load());
  }

  protected undoable(item: Upcoming): boolean {
    return !!item.undoUntil && Date.parse(item.undoUntil) > this.clock();
  }

  /** R90 AC1: Undo from the Done list — the same as the message's Undo. Too late, or the next one is done → said, reloaded. */
  protected undo(item: Upcoming): void {
    this.upcomingService.undoDone(item.id).subscribe({
      next: () => {
        if (item.outcome !== 'regular' && item.paidAmount !== undefined) this.expenseEvents.notifyChanged();
        this.notification.success('Undone: the payment is open again');
        this.load();
      },
      error: () => this.load(),
    });
  }

  /** R14 AC4 (same flow as R4): confirm → delete → "Item deleted · UNDO" (5 s) → restore on Undo. */
  protected remove(item: Upcoming): void {
    ConfirmDialog.open(this.dialog, { title: 'Delete upcoming item?', message: `${item.title} · ${inrExact(item.amount)}` })
      .pipe(
        filter(Boolean),
        switchMap(() =>
          this.upcomingService.delete(item.id).pipe(
            // Marked done by someone else meanwhile (R89 AC4): the message is shown already → the list as it is now.
            catchError(() => {
              this.load();
              return EMPTY;
            }),
          ),
        ),
        tap(() => this.load()),
        switchMap(() => this.notification.undo('Item deleted')),
        switchMap(() => this.upcomingService.restore(item.id)),
      )
      .subscribe(() => {
        this.notification.success('Item restored');
        this.load();
      });
  }

  /** After adding, make sure the new (open) item is visible. */
  private showOpen(): void {
    if (this.status() === 'open') this.load();
    else this.status.set('open');
  }
}
