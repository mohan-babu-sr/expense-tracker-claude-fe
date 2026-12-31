import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { MonthRecap } from '../../../shared/models';
import { addMonths, monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { memberColorIndex, memberColorKey } from '../../../shared/utils/member-color';
import { inrExact } from '../../../shared/utils/money';
import { prefersReducedMotion } from '../../../shared/utils/motion';
import { amountsHidden } from '../../../shared/utils/privacy';
import { underBudget } from '../../../shared/utils/recap';
import type { RecapResult } from '../open-month-recap';

export interface RecapData {
  recap: MonthRecap;
  phone: boolean;
}
interface Idea {
  text: string;
  amount: number | null;
  button: string;
  icon: string;
  to: RecapResult;
}
type Page = 'spent' | 'where' | 'who' | 'saved';

const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const nameOf = (month: string) => long.format(monthToDate(month));
const rupees = (n: number) => inrExact(Math.round(Math.abs(n)));
const WORDS = ['No one', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * The month recap (v25.0, R121 AC11–AC15, design §80.5; before: R32, R68 AC4): how much, where it went, who paid, what was saved. On the
 * phone one page at a time, to swipe (native scroll-snap), with Next, ← → or the marks on top; elsewhere all in one window.
 * Never salaries. A page without anything to say isn't there.
 */
@Component({
  selector: 'app-month-recap',
  standalone: false,
  templateUrl: './month-recap.html',
  styleUrl: './month-recap.scss',
  host: { '(keydown.arrowright)': 'step(1, $event)', '(keydown.arrowleft)': 'step(-1, $event)' },
})
export class MonthRecapWindow {
  private readonly data = inject<RecapData>(MAT_DIALOG_DATA);
  protected readonly recap = this.data.recap;
  protected readonly phone = this.data.phone;
  private readonly ref = inject<MatDialogRef<MonthRecapWindow, RecapResult>>(MatDialogRef);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly me = inject(AuthService).userMe;
  private readonly group = inject(GroupService);
  protected readonly hidden = amountsHidden;

  protected readonly year = this.recap.month.slice(0, 4);
  protected readonly december = this.recap.month.endsWith('-12');
  protected readonly month = nameOf(this.recap.month);
  protected readonly before = nameOf(addMonths(this.recap.month, -1));
  protected readonly next = nameOf(addMonths(this.recap.month, 1));
  /** An older one says its year. */
  protected readonly title = `${this.recap.isLatest ? this.month : monthLabel(this.recap.month)} recap`;

  protected readonly pages: readonly Page[] = [
    'spent',
    'where',
    ...(this.recap.members.length > 1 ? (['who'] as const) : []),
    ...(this.recap.saved !== null ? (['saved'] as const) : []),
  ];

  // ---- titles ----
  protected readonly titles = computed<Record<Page, string>>(() => {
    const { spent, prevSpent, categories, saved } = this.recap;
    const diff = Math.round(spent) - Math.round(prevSpent);
    const hidden = this.hidden();
    return {
      spent: hidden
        ? `Your ${this.month}`
        : !prevSpent
          ? `You spent ${rupees(spent)}`
          : Math.abs(diff) < prevSpent / 100
            ? `About the same as in ${this.before}`
            : `You spent ${rupees(diff)} ${diff > 0 ? 'more' : 'less'} than in ${this.before}`,
      where: `${categories[0]?.category?.name ?? 'Uncategorised'} took the most`,
      who: hidden ? 'Who paid' : this.limitWords(),
      saved: hidden ? 'What was saved' : saved! < 0 ? `${rupees(saved!)} short` : `You saved ${rupees(saved!)}`,
    };
  });

  /** The template's `page` has no type (ngTemplateOutlet). */
  protected titleOf = (page: Page) => this.titles()[page];

  private limitWords(): string {
    const all = this.recap.members;
    const limited = all.filter((m) => m.limit !== null);
    const over = limited.filter((m) => m.left! < 0);
    if (!limited.length) return 'Who paid';
    if (!over.length) {
      if (limited.length === 1) return this.isMe(limited[0].id) ? 'You stayed under your limit' : `${limited[0].name} stayed under their limit`;
      return limited.length < all.length ? 'Everyone with a limit stayed under it' : `${all.length === 2 ? 'Both' : 'Everyone'} stayed under their limit`;
    }
    if (over.length === 1) return `${this.isMe(over[0].id) ? 'You' : over[0].name} went over by ${rupees(over[0].left!)}`;
    if (over.length === limited.length) return `${over.length === 2 ? 'Both' : 'Everyone'} went over their limit`;
    const n = limited.length;
    return `${WORDS[over.length] ?? over.length} of ${(WORDS[n] ?? String(n)).toLowerCase()} went over`;
  }

  // ---- how much ----
  /** The two columns in %; the same height while amounts are hidden (AC9). */
  protected readonly columns = computed(() => {
    const { spent, prevSpent } = this.recap;
    const top = Math.max(spent, prevSpent);
    return this.hidden() ? { before: 100, now: 100 } : { before: (prevSpent / top) * 100, now: (spent / top) * 100 };
  });
  protected readonly over = [...this.recap.overBudget, ...this.recap.overMembers].join(', ');
  protected readonly good = underBudget(this.recap);

  // ---- where it went ----
  protected readonly categories = computed(() =>
    this.recap.categories.map((c) => ({ ...c, width: this.hidden() ? 100 : (c.amount / this.recap.categories[0].amount) * 100 })),
  );
  protected readonly change = computed(() => {
    const c = this.recap.biggestChange;
    if (!c || this.hidden()) return null;
    const diff = Math.round(c.now) - Math.round(c.before);
    return diff ? { name: c.name, text: `${rupees(diff)} ${diff > 0 ? 'more' : 'less'} than in ${this.before}` } : null;
  });

  // ---- who paid ----
  protected readonly people = computed(() => {
    const ids = this.group.members().map((m) => m.id);
    const top = Math.max(...this.recap.members.map((m) => m.spent), 1);
    return this.recap.members.map((m) => ({
      ...m,
      shown: this.isMe(m.id) ? 'You' : m.name,
      over: !this.hidden() && m.left !== null && m.left < 0,
      width: this.hidden() ? 100 : Math.min(100, (m.spent / (m.limit || top)) * 100),
      colour: `var(--member-${memberColorKey(memberColorIndex(m.id, ids))})`,
    }));
  });
  private isMe(id: string | null): boolean {
    return id !== null && id === this.me()?.user.id;
  }

  // ---- saved ----
  protected readonly savedAgainst = computed(() => {
    const { saved, prevSaved } = this.recap;
    if (saved === null || prevSaved === null || this.hidden()) return '';
    const diff = Math.round(saved) - Math.round(prevSaved);
    return diff ? `${rupees(diff)} ${diff > 0 ? 'more' : 'less'} than in ${this.before}` : `The same as in ${this.before}`;
  });
  protected readonly goal = computed(() => {
    const g = this.recap.goal;
    if (!g) return null;
    const rest = g.target - g.saved;
    const months = this.recap.saved && this.recap.saved > 0 ? Math.ceil(rest / this.recap.saved) : 0;
    const time = !this.hidden() && months > 0 && months <= 24 ? `, about ${months === 1 ? 'one month' : `${(WORDS[months] ?? String(months)).toLowerCase()} months`} like this one` : '';
    return { ...g, reached: rest <= 0, rest, time, width: this.hidden() ? 100 : Math.max(0, Math.min(100, (g.saved / g.target) * 100)) };
  });

  // ---- the idea ----
  protected readonly idea = ((): Idea | null => {
    const idea = this.recap.idea;
    if (!idea) return null;
    if (idea.kind === 'budgets') return { text: `${this.over} ended over. Look if the amounts still fit.`, amount: null, button: 'Look at Budgets', icon: 'savings', to: { path: '/budgets' } };
    if (idea.kind === 'goal') return { text: 'You have no savings goal yet. A trip, a phone, or money for later?', amount: null, button: 'Set a savings goal', icon: 'flag', to: { path: '/plan', query: { tab: 'savings' } } };
    const { id, name } = idea.category;
    return { text: `${name} has no budget yet.`, amount: idea.amount, button: `Set a budget for ${name}`, icon: 'add', to: { path: '/budgets', query: { add: id } } };
  })();

  // ---- pages on the phone ----
  protected readonly at = signal(0);
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');

  protected scrolled(): void {
    const el = this.track()!.nativeElement;
    const page = Math.max(0, Math.min(this.pages.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (page === this.at()) return;
    this.at.set(page);
    void this.announcer.announce(`Page ${page + 1} of ${this.pages.length}. ${this.titles()[this.pages[page]]}`);
  }

  protected go(page: number): void {
    const el = this.track()?.nativeElement;
    el?.scrollTo({ left: page * el.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  protected step(by: number, event: Event): void {
    if (!this.phone) return;
    event.preventDefault();
    this.go(Math.max(0, Math.min(this.pages.length - 1, this.at() + by)));
  }

  protected forward(): void {
    if (this.at() < this.pages.length - 1) this.go(this.at() + 1);
    else this.last();
  }

  protected last(): void {
    if (this.december) this.close({ path: '/dashboard/year', query: { year: this.year } });
    else this.close('see');
  }

  protected close(result?: RecapResult): void {
    this.ref.close(result);
  }
}
