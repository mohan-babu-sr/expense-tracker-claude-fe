import { Location } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, finalize, map, merge } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { MonthBar } from '../../../shared/month-bars/month-bars';
import { SalaryPrivacyService } from '../../../shared/privacy/salary-privacy.service';
import { currentMonth, monthLabel, monthToDate, ordinal } from '../../../shared/utils/date.utils';
import { saveBlobResponse } from '../../../shared/utils/download.utils';
import { memberColorIndex, memberColorKey } from '../../../shared/utils/member-color';
import { inrExact } from '../../../shared/utils/money';
import { MONEY_MASK, amountsHidden } from '../../../shared/utils/privacy';
import { YearDetails, YearSavings } from '../year.model';
import { YearService } from '../year.service';

const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const dayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const dayLongMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long' });
const names = new Intl.ListFormat('en-IN', { type: 'conjunction' });
const nameOf = (month: string) => long.format(monthToDate(month));
const rupees = (n: number) => inrExact(Math.round(n));

const CHANGES_SHOWN = 5;
const SAVED_WORDS = {
  title: 'Show what was saved',
  message: 'Enter your sign-in PIN to see what was saved.',
  confirmText: 'Show',
  passkeyMessage: 'Use your fingerprint / Face ID or your sign-in PIN to see what was saved.',
};

/** Two amounts as words: "₹4,200" and "less". */
const change = (now: number, before: number) => {
  const diff = Math.round(now) - Math.round(before);
  return { diff, amount: Math.abs(diff), word: diff > 0 ? 'more' : 'less' };
};

/**
 * A whole year (v25.0, R121 AC1–AC10, design §80.3): spent, average and saved; the months against last year; what changed most; where it
 * went; who paid; worth remembering. What was saved is asked for only after Face ID or the PIN (AC8) and forgotten with the page.
 */
@Component({
  selector: 'app-year-page',
  standalone: false,
  templateUrl: './year-page.html',
  styleUrl: './year-page.scss',
  providers: [SalaryPrivacyService],
})
export class YearPage {
  private readonly service = inject(YearService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly notification = inject(NotificationService);
  protected readonly privacy = inject(SalaryPrivacyService);
  private readonly me = inject(AuthService).userMe;
  private readonly group = inject(GroupService);
  private readonly layout = inject(LayoutService);
  protected readonly phone = this.layout.isPhone;
  protected readonly hidden = amountsHidden;
  private readonly navigation = this.router.currentNavigation();

  private readonly thisYear = currentMonth().slice(0, 4);
  /** Without a year, or with one that can't be, the running one. */
  protected readonly year = toSignal(
    inject(ActivatedRoute).queryParamMap.pipe(
      map((q) => q.get('year') ?? ''),
      map((y) => (/^20\d\d$/.test(y) && y <= this.thisYear ? y : this.thisYear)),
    ),
    { requireSync: true },
  );

  protected readonly details = signal<YearDetails | null>(null);
  protected readonly loadError = signal(false);
  protected readonly savings = signal<YearSavings | null>(null);
  protected readonly saving = signal(false);
  private readonly wantsSaved = signal(false);
  protected readonly exporting = signal(false);
  protected readonly allCategories = signal(false);
  private request?: Subscription;
  private savingsRequest?: Subscription;

  protected readonly canGoBack = computed(() => this.details()?.earlier ?? false);
  protected readonly canGoOn = computed(() => this.year() < this.thisYear);
  protected readonly before = computed(() => String(+this.year() - 1));

  // ---- numbers ----
  /** Finished months since the group's first one, those without expenses too (AC6). */
  private readonly finished = computed(() => {
    const d = this.details();
    return d?.first ? d.months.filter((m) => m.month >= d.first! && m.month < currentMonth()) : [];
  });
  protected readonly average = computed(() => {
    const list = this.finished();
    return list.length ? list.reduce((sum, m) => sum + m.amount, 0) / list.length : null;
  });
  /** This year without a finished month: "after January". */
  protected readonly after = `after ${nameOf(currentMonth())}`;

  /** "none" = no plan in this year; "later" = its first month isn't over; "hidden" = behind Face ID or the PIN. */
  protected readonly saved = computed<'none' | 'later' | 'hidden' | 'shown'>(() => {
    const d = this.details();
    if (!d?.planFrom || d.planFrom.slice(0, 4) > d.year) return 'none';
    if (d.planFrom >= currentMonth() || currentMonth() === `${d.year}-01`) return 'later';
    return this.savings() ? 'shown' : 'hidden';
  });
  protected readonly mode = computed<'spent' | 'saved'>(() => (this.wantsSaved() && this.saved() === 'shown' ? 'saved' : 'spent'));

  protected readonly title = computed(() => `Spent in ${this.year()}${this.details()?.toDay ? ' so far' : ''}`);

  /** "₹4,200 less" and "than by 14 June 2025". */
  protected readonly against = computed(() => {
    const d = this.details()!;
    if (!d.compared) return { bold: '', text: d.first?.startsWith(d.year) && !d.first.endsWith('-01') ? `Since ${nameOf(d.first)}` : '' };
    if (this.hidden()) return { bold: '', text: '' };
    const last = this.before();
    const { amount, word } = change(d.compared.now, d.compared.before);
    const span = d.compared.partial
      ? `in the same ${d.toDay ? 'part' : 'months'} of ${last}`
      : d.toDay
        ? `by ${dayLongMonth.format(new Date(`${d.toDay}T00:00:00`))} ${last}`
        : `in ${last}`;
    return amount ? { bold: `${rupees(amount)} ${word}`, text: `than ${span}` } : { bold: '', text: `The same as ${span}` };
  });

  protected readonly notes = computed(() => {
    const d = this.details()!;
    const s = this.savings();
    const lines: string[] = [];
    const count = this.finished().length;
    if (d.toDay && count) lines.push(`${this.saved() === 'none' ? 'The average counts' : 'Average and saved count'} finished months only.`);
    else if (s?.compared && !this.hidden()) {
      const { amount, word } = change(s.compared.now, s.compared.before);
      const span = s.compared.partial ? `in the same months of ${this.before()}` : `in ${this.before()}`;
      if (amount) lines.push(`You saved ${rupees(amount)} ${word} than ${span}.`);
    }
    if (d.notCounted) lines.push(`${rupees(d.notCounted)} was not counted.`);
    return lines;
  });

  // ---- months ----
  protected readonly bars = computed<MonthBar[]>(() => {
    const d = this.details()!;
    const now = currentMonth();
    const last = this.before();
    const saved = this.mode() === 'saved' ? new Map(this.savings()!.months.map((m) => [m.month, m])) : null;
    return d.months.map(({ month, amount, before }, i) => {
      const s = saved?.get(month);
      const value = saved ? (s?.actual ?? 0) : amount;
      const old = saved ? (s?.before ?? null) : before;
      const words = !saved ? (amount ? inrExact(amount) : 'No expenses') : this.hidden() ? MONEY_MASK : value < 0 ? `${inrExact(-value)} short` : `${inrExact(value)} saved`;
      const lines: string[] = [];
      if (!this.hidden() && old !== null) {
        const { amount: diff, word } = change(value, old);
        lines.push(diff ? `${rupees(diff)} ${word} than in ${last}` : `The same as in ${last}`);
      } else if (!saved && month === d.first) lines.push('Your first month');
      else if (!saved && !this.hidden() && d.first && month > d.first && month < now && i && amount && d.months[i - 1].amount) {
        const { amount: diff, word } = change(amount, d.months[i - 1].amount);
        if (diff) lines.push(`${rupees(diff)} ${word} than in ${nameOf(d.months[i - 1].month)}`);
      }
      const running = month === now ? `, to the ${ordinal(+d.toDay!.slice(8))}` : '';
      const title = monthLabel(month) + running;
      const spokenBefore = old === null || this.hidden() ? '' : `${last}: ${old < 0 ? `${rupees(-old)} short` : rupees(old)}`;
      return {
        month,
        value,
        mark: this.hidden() ? null : old,
        off: saved ? !s : !d.first || month < d.first || month > now,
        label: [title, words, spokenBefore].filter(Boolean).join(', '),
        title,
        amount: words,
        lines,
        opens: true,
      };
    });
  });
  protected readonly hasMarks = computed(() => this.bars().some((b) => !b.off && b.mark !== null));

  // ---- cards ----
  /** With hidden amounts even the direction would tell something (AC9): then this card isn't there. */
  protected readonly changes = computed(() => {
    if (this.hidden()) return [];
    const rows = this.details()!
      .categories.map((c) => ({ category: c.category, ...change(c.compared?.now ?? 0, c.compared?.before ?? 0) }))
      .filter((c) => c.amount)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, CHANGES_SHOWN);
    return rows.map((r) => ({ ...r, width: (r.amount / rows[0].amount) * 50 }));
  });
  protected readonly changesHint = computed(() => (this.details()!.compared?.partial ? `against the same months of ${this.before()}` : `against ${this.before()}`));

  private readonly spentOn = computed(() => this.details()!.categories.filter((c) => c.amount > 0));
  private readonly shownFirst = computed(() => (this.layout.navMode() === 'bar' ? 6 : 5));
  protected readonly more = computed(() => this.spentOn().length - this.shownFirst());
  /** Small bars for each month tell something from three months on; before that one bar against the biggest. */
  protected readonly byMonth = computed(() => this.details()!.months.filter((m) => m.amount > 0).length > 2);
  protected readonly categories = computed(() => {
    const all = this.spentOn();
    const total = this.details()!.total;
    return (this.allCategories() ? all : all.slice(0, this.shownFirst())).map((c) => {
      const top = Math.max(...c.months);
      return { ...c, pct: Math.round((c.amount / total) * 100), width: (c.amount / all[0].amount) * 100, heights: c.months.map((m) => (m / top) * 100) };
    });
  });

  /** Only where there is more than one to tell apart. */
  protected readonly people = computed(() => {
    const { members, total } = this.details()!;
    const me = this.me()?.user.id;
    const rows = members.filter((m) => m.amount > 0);
    if (rows.length < 2) return [];
    const ids = this.group.members().map((m) => m.id);
    return rows.map((m) => ({ ...m, person: m.name, name: m.id === me ? 'You' : m.name, colour: `var(--member-${memberColorKey(memberColorIndex(m.id, ids))})`, pct: Math.round((m.amount / total) * 100) }));
  });

  protected readonly remember = computed(() => {
    const d = this.details()!;
    const rows: { icon: string; what: string; which: string; amount: number }[] = [];
    const spent = this.finished().filter((m) => m.amount > 0);
    if (spent.length > 1) {
      const most = spent.reduce((a, m) => (m.amount > a.amount ? m : a));
      const least = spent.reduce((a, m) => (m.amount < a.amount ? m : a));
      rows.push({ icon: 'arrow_upward', what: 'Most spent', which: nameOf(most.month), amount: most.amount });
      rows.push({ icon: 'arrow_downward', what: 'Least spent', which: nameOf(least.month), amount: least.amount });
    }
    const best = this.savings()?.months.reduce<YearSavings['months'][number] | null>((a, m) => (m.actual > (a?.actual ?? 0) ? m : a), null);
    if (best) rows.push({ icon: 'savings', what: 'Saved most', which: nameOf(best.month), amount: best.actual });
    if (d.biggest) {
      rows.push({ icon: 'receipt_long', what: 'Biggest expense', which: `${d.biggest.what}, ${dayMonth.format(new Date(`${d.biggest.date}T00:00:00`))}`, amount: d.biggest.amount });
    }
    if (d.trips) rows.push({ icon: 'flight', what: d.trips.names.length > 1 ? 'Trips' : 'Trip', which: names.format(d.trips.names), amount: d.trips.amount });
    return rows;
  });

  /** Of twelve columns on a laptop: 5 + 7 a row; a card that isn't there leaves its room to the next (design §80.3). */
  protected readonly widths = computed(() => {
    const people = this.people().length > 0;
    if (this.changes().length) return { where: 7, who: 5, remember: people ? 7 : 12 };
    return people ? { where: 8, who: 4, remember: 12 } : { where: 7, who: 0, remember: 5 };
  });

  constructor() {
    // Back from a month: the same numbers at the same place at once, then loaded again (AC3).
    const last = this.navigation?.trigger === 'popstate' ? this.service.last() : null;
    if (last?.year === this.year()) this.details.set(last);
    effect(() => {
      this.year();
      untracked(() => {
        this.allCategories.set(false);
        this.load();
      });
    });
    const events = inject(ExpenseEventsService);
    merge(events.added$, events.changed$, inject(RefreshService).refresh$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected load(): void {
    const year = this.year();
    this.request?.unsubscribe();
    if (this.details()?.year !== year) this.details.set(null);
    this.loadError.set(false);
    this.request = this.service.details(year).subscribe({
      next: (d) => {
        this.details.set(d);
        this.service.last.set(d);
      },
      error: () => this.loadError.set(!this.details()), // a failed refresh keeps what is on screen
    });
    if (this.privacy.revealed()) this.loadSavings();
  }

  /** The button in the tile, and Saved in the switch: cancelled leaves everything as it was. */
  protected showSaved(chart = false): void {
    this.privacy.reveal(SAVED_WORDS).subscribe(() => {
      if (chart) this.wantsSaved.set(true);
      if (!this.savings() && !this.saving()) this.loadSavings();
    });
  }

  protected showSpent(): void {
    this.wantsSaved.set(false);
  }

  private loadSavings(): void {
    const year = this.year();
    this.savingsRequest?.unsubscribe();
    if (this.savingsYear !== year) this.savings.set(null);
    this.savingsYear = year;
    this.saving.set(true);
    this.savingsRequest = this.service
      .savings(year)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({ next: (s) => this.savings.set(s), error: () => undefined }); // the interceptor says it; the button stays
  }
  private savingsYear = '';

  /** Another year takes this one's place in the history: Back leads to where I came from. */
  protected go(step: number): void {
    void this.router.navigate([], { queryParams: { year: +this.year() + step }, replaceUrl: true });
  }

  protected open(month: string): void {
    void this.router.navigate(['/dashboard'], { queryParams: { month } });
  }

  protected excel(): void {
    this.exporting.set(true);
    this.service
      .export(this.year())
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (response) => this.notification.success(`Downloaded ${saveBlobResponse(response, `expense-tracker-${this.year()}.xlsx`)}`),
        error: () => undefined, // error snackbar shown by the interceptor
      });
  }

  protected readonly back = () => {
    if (this.navigation?.previousNavigation) this.location.back();
    else void this.router.navigate(['/dashboard'], { replaceUrl: true });
  };
}
