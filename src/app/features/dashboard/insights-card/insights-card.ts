import { Component, computed, input, output } from '@angular/core';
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

const GO_LABELS: Record<string, string> = { '/upcoming': 'Open Upcoming', '/plan': 'Open the plan', '/expenses': 'Show these expenses' };

/**
 * v14.1 Insights (R49, design §25.6): up to 3 plain-words lines about this month, each with an icon, a link where
 * useful and a ✕. The page decides which lines are left (✕ is remembered per device for the month); the amount is
 * formatted with the app's pipe, so privacy mode (R48) masks it.
 */
@Component({
  selector: 'app-insights-card',
  standalone: false,
  templateUrl: './insights-card.html',
  styleUrl: './insights-card.scss',
})
export class InsightsCard {
  readonly items = input.required<Insight[]>();
  readonly dismiss = output<string>();

  protected readonly lines = computed<Line[]>(() =>
    this.items().map((i) => {
      const [before, after] = i.text.split('{amount}');
      const withAmount = i.amount !== undefined && after !== undefined;
      return {
        ...i,
        icon: ICONS[i.kind] ?? 'lightbulb',
        before,
        after: withAmount ? after : null,
        plain: (withAmount ? `${before}${after}` : i.text).replace(/\s+/g, ' ').replace(/\s·\s*$/, '').trim(),
        goLabel: GO_LABELS[i.link?.path ?? ''] ?? 'Open',
      };
    }),
  );
}
