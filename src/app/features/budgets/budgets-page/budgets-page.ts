import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Observable, Subscription, filter, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { BudgetService } from '../../../core/services/budget.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { NotificationService } from '../../../core/services/notification.service';
import { BudgetLevel, BudgetStatus, BudgetSummary, Category, MemberBudget } from '../../../shared/models';
import { currentMonth } from '../../../shared/utils/date.utils';
import { BudgetDialog, BudgetDialogData, BudgetDialogResult } from '../budget-dialog/budget-dialog';
import { MemberLimitDialog, MemberLimitDialogData, MemberLimitDialogResult } from '../member-limit-dialog/member-limit-dialog';
import { categorySummary, overSubject } from '../category-summary';
import { RefreshService } from '../../../core/services/refresh.service';

/**
 * Budgets page (R8, R15; v17.2 R77): pick a month, see
 *  - the hero "Category budgets": Σ left of Σ budgets, one bar, one line (R77 AC2),
 *  - By category: stacked rows per category budget (R8 AC2, AC3; R77 AC3),
 *  - People · limits: the group total (sum of the member limits, R15 AC3) in the head, then each member's limit,
 *    spent and balance — visible to everyone, "You" first (R15 AC2, AC4).
 * Limits and budgets have no month — the month only decides which spending they're compared with.
 * Only the owner sees add / edit buttons (R15 AC5); the API enforces it anyway.
 */
@Component({
  selector: 'app-budgets-page',
  standalone: false,
  templateUrl: './budgets-page.html',
  styleUrl: './budgets-page.scss',
})
export class BudgetsPage {
  private readonly budgetService = inject(BudgetService);
  private readonly categoryService = inject(CategoryService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);

  protected readonly month = signal(currentMonth());
  protected readonly summary = signal<BudgetSummary | null>(null);
  private readonly categories = signal<Category[]>([]);
  private request?: Subscription;

  protected readonly isOwner = this.auth.isOwner;
  protected readonly myId = computed(() => this.auth.userMe()?.user.id ?? null);

  protected readonly overall = computed(() => this.summary()?.overall ?? null);
  protected readonly items = computed(() => this.summary()?.items ?? []);
  protected readonly overCount = computed(() => this.items().filter((i) => i.status === 'danger').length);
  /** v17.2 (T308): the hero says "1 near limit" rather than "all on track" when a row is amber. */
  protected readonly nearCount = computed(() => this.items().filter((i) => i.status === 'warning').length);

  /** R8 AC6 (v8.4): words for "Overall has money left but Food is over" — null when there are no category budgets. */
  protected readonly catSummary = computed(() =>
    this.items().length ? categorySummary(this.items(), this.overall()) : null,
  );
  protected readonly overSubject = overSubject;

  /** v17.2 (R77 AC2): the hero bar = Σ spent / Σ category budgets, with the server's levels (≥ 80% warning, > 100% over). */
  protected readonly heroPercent = computed(() => {
    const s = this.catSummary();
    return s && s.budgetTotal > 0 ? Math.round((s.spentTotal / s.budgetTotal) * 1000) / 10 : 0;
  });
  protected readonly heroStatus = computed<BudgetLevel>(() => {
    const p = this.heroPercent();
    return p > 100 ? 'danger' : p >= 80 ? 'warning' : 'ok';
  });

  /** The signed-in member first, then the others by name (as the server sorts them) — R15 AC4. */
  protected readonly members = computed(() => {
    const list = this.summary()?.members ?? [];
    const me = this.myId();
    return [...list.filter((m) => m.user.id === me), ...list.filter((m) => m.user.id !== me)];
  });
  protected readonly overMembers = computed(() => this.members().filter((m) => (m.balance ?? 0) < 0).length);
  protected readonly ownerName = computed(
    () => this.members().find((m) => m.user.role === 'owner')?.user.name ?? 'the group owner',
  );

  constructor() {
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.categoryService.getAll().subscribe((list) => this.categories.set(list));
    // Re-fetch whenever the month changes (spending is month-specific).
    effect(() => {
      this.month();
      untracked(() => this.load());
    });
  }

  private load(): void {
    this.request?.unsubscribe(); // a newer month wins over a slower older request
    this.request = this.budgetService.getStatus(this.month()).subscribe((s) => this.summary.set(s));
  }

  /** Add or edit a category budget (owner only). */
  protected openDialog(existing?: BudgetStatus): void {
    const data: BudgetDialogData = {
      existing,
      // R42 AC3 (v12): the not-counted category can't have a budget (its spending is never tracked).
      categories: this.categories().filter((c) => !c.notCounted),
      budgetedCategoryIds: this.items().map((i) => i.category!.id),
    };
    this.dialog
      .open<BudgetDialog, BudgetDialogData, BudgetDialogResult>(BudgetDialog, {
        data,
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: existing ? 'input' : 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe((result) => {
        this.load();
        if (result !== 'saved') this.offerUndo('Budget', () => this.budgetService.save(result.removed.previous));
      });
  }

  /** Set / change / remove a member's monthly limit (owner only). Reloads: the overall total changes too. */
  protected editLimit(member: MemberBudget): void {
    this.dialog
      .open<MemberLimitDialog, MemberLimitDialogData, MemberLimitDialogResult>(MemberLimitDialog, {
        data: { member, isMe: member.user.id === this.myId() },
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'input',
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe((result) => {
        this.load();
        if ('removed' in result) {
          const previous = result.removed.previous;
          this.offerUndo('Limit', () => this.budgetService.setMemberLimit(member.user.id, previous));
        }
      });
  }

  /**
   * v17.2 (R77 AC4): "Budget removed · Undo" (5 s, like an expense delete). Undo saves the same amount again —
   * a budget or limit has no month, so putting it back is just setting it.
   */
  private offerUndo(what: 'Budget' | 'Limit', restore: () => Observable<unknown>): void {
    this.notification
      .undo(`${what} removed`)
      .pipe(switchMap(restore))
      .subscribe(() => {
        this.notification.success(`${what} restored`);
        this.load();
      });
  }
}
