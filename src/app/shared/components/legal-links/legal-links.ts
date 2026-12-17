import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LEGAL } from '../../../core/legal';

/**
 * v17.3 (R78 AC2–AC3, design §38.3): "Terms · Privacy · Contact" — small muted links, centred, wrapping.
 * The 4 guest pages (Welcome, Sign in, Create account, Forgot PIN) and, without Contact, the Settings hub
 * (laptop: under the section list).
 */
@Component({
  selector: 'app-legal-links',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './legal-links.html',
  styleUrl: './legal-links.scss',
})
export class LegalLinks {
  /** Show "Contact" (a mailto link to the support email). Settings: false. */
  readonly contact = input(true);
  protected readonly mailto = `mailto:${LEGAL.email}`;
}
