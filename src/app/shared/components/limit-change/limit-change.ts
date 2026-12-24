import { Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { MemberBudget } from '../../models';

/**
 * "₹15,000 + ₹3,000 from Asha" — a member's own limit and what transfers changed this month (v19.0, R98 AC6). Nothing without transfers.
 * On the Budgets page and Home's My balance.
 */
@Component({
  selector: 'app-limit-change',
  standalone: false,
  templateUrl: './limit-change.html',
  styleUrl: './limit-change.scss',
})
export class LimitChange {
  readonly member = input.required<MemberBudget>();
  private readonly myId = inject(AuthService).userMe;

  /** Without a limit there is nothing to change. */
  protected readonly parts = computed(() => {
    const m = this.member();
    if (m.baseLimit === null) return [];
    const me = this.myId()?.user.id;
    return m.transfers.map((t) => ({ got: t.amount > 0, amount: Math.abs(t.amount), name: t.user.id === me ? 'you' : t.user.name }));
  });
  /** More came in than went out. */
  protected readonly up = computed(() => (this.member().limit ?? 0) > (this.member().baseLimit ?? 0));
}
