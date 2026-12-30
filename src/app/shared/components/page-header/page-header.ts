import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LayoutService } from '../../../core/services/layout.service';

/**
 * Page title + optional subtitle + projected actions (NFR6). Used at the top of every page:
 *
 *   <app-page-header title="Expenses" subtitle="November 2026">
 *     <button mat-flat-button>Add expense</button>
 *   </app-page-header>
 *
 * v16.7 (R72 AC5, design §32, board 8.06): the phone has no toolbar row any more — the title row carries the eye
 * (privacy) and the page's own icon button, projected with the `headerIcon` attribute (⋮ on Expenses, Customise on
 * Home). Tablet / laptop are unchanged (the eye lives in their rail / side nav).
 * v17.9 (R84 AC2, design §44.4): the bell is on every member page — on the phone's title row before the eye, else at
 * the right end after the page's own buttons.
 */
@Component({
  selector: 'app-page-header',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-header.html',
  styleUrl: './page-header.scss',
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** v24.1 (R120 AC15): the month or days, shown beside the title in the slim bar. */
  readonly detail = input<string>();
  /** False: no slim bar on this page (Add several). */
  readonly slim = input(true);
  /** v19.6 (R104 AC12): a clock button before the bell opens Changes with this filter. */
  readonly changes = input<'limits' | 'savings'>();

  private readonly layout = inject(LayoutService);
  /** The phone's bar layout: the eye and the page's icon button sit on the title row. */
  protected readonly bar = computed(() => this.layout.navMode() === 'bar');
}
