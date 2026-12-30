import { Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { InsightsService } from '../../../core/services/insights.service';
import { Insight, InsightKind } from '../../../shared/models';

/** Icon per kind — the words say what it means; the icon and tint only help scanning (NFR5). */
const ICONS: Record<InsightKind, string> = {
  bill: 'event_upcoming',
  above: 'trending_up',
  regular: 'event_repeat',
  below: 'trending_down',
  nospend: 'savings',
  biggest: 'receipt_long',
};

interface Line extends Insight {
  icon: string;
  /** Text around the `{amount}` token; `after` is null when the line has no amount. */
  before: string;
  after: string | null;
  /** The sentence without the amount — for the buttons' names ("Hide: Electricity is due in 2 days"). */
  plain: string;
  /** Where › goes, in words. */
  goLabel: string;
}

const GO_LABELS: Record<string, string> = { '/upcoming': 'open Upcoming', '/plan': 'open the plan', '/expenses': 'show these expenses' };

/**
 * "Insights for today" on top of the notifications (R118 AC8, v23.3; R49): each with a way in and a ✕. The amount goes through
 * the app's pipe, so privacy mode (R48) masks it. While it is on screen the insights count as seen.
 */
@Component({
  selector: 'app-insights-today',
  standalone: false,
  templateUrl: './insights-today.html',
  styleUrl: './insights-today.scss',
})
export class InsightsToday {
  protected readonly service = inject(InsightsService);
  /** Notifications follow below: they get the title "Earlier". */
  readonly earlier = input(false);
  /** Another page is opening from here: the side panel closes. */
  readonly opened = output<void>();

  protected readonly lines = computed<Line[]>(() =>
    this.service.visible().map((i) => {
      const [before, after] = i.text.split('{amount}');
      const withAmount = i.amount !== undefined && after !== undefined;
      return {
        ...i,
        icon: ICONS[i.kind] ?? 'lightbulb',
        before,
        after: withAmount ? after : null,
        plain: (withAmount ? `${before}${after}` : i.text).replace(/\s+/g, ' ').replace(/\s·\s*$/, '').trim(),
        goLabel: GO_LABELS[i.link?.path ?? ''] ?? 'open',
      };
    }),
  );

  constructor() {
    this.service.load();
    effect(() => {
      this.lines();
      untracked(() => this.service.markSeen());
    });
  }
}
