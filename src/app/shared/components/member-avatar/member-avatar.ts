import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GroupService } from '../../../core/services/group.service';
import { FORMER_MEMBER } from '../../utils/former-member';
import { memberColorIndex, memberColorKey } from '../../utils/member-color';

/**
 * A member's initials in their colour (R41 AC1, design §20.4): `<app-member-avatar [userId]="u.id" [name]="u.name" />`.
 * Decorative (aria-hidden) — the name is always written next to it or in the row's label.
 * Colour = the member's place in GroupService.members (A–Z), shared with the By-member chart.
 */
@Component({
  selector: 'app-member-avatar',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-avatar.html',
  styleUrl: './member-avatar.scss',
})
export class MemberAvatar {
  readonly userId = input<string | null>(null);
  readonly name = input.required<string>();
  /** xs 20px (v17.1 row badge), sm 24px (table rows), md 32px (default), lg 40px (cards). */
  readonly size = input<'xs' | 'sm' | 'md' | 'lg'>('md');

  private readonly group = inject(GroupService);
  private readonly key = computed(() =>
    memberColorKey(memberColorIndex(this.userId(), this.group.members().map((m) => m.id))),
  );
  protected readonly bg = computed(() => `var(--member-${this.key()})`);
  protected readonly fg = computed(() => `var(--on-member-${this.key()})`);

  /** v17.5 (R80 AC2, design §40.3): a deleted account → a neutral person icon instead of "FM". */
  protected readonly former = computed(() => this.name() === FORMER_MEMBER);

  /** "Abhinaya" → "A", "T39 Test" → "TT"; at most 2 letters. */
  protected readonly initials = computed(() => {
    const words = this.name().trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0]?.[0] ?? '?');
    return letters.toUpperCase();
  });
}
