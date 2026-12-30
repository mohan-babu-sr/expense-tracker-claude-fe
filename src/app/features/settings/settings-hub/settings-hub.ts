import { Component, computed, inject, input, output } from '@angular/core';
import { APP_VERSION } from '../../../core/app-version';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { PushService } from '../../../core/services/push.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SectionGroup, SectionKey } from '../settings-sections';

const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const COLOUR_LABEL = { mint: 'Mint', lake: 'Lake', plum: 'Plum' } as const;

/** Settings on phone and tablet (R74 AC2; v24.1 R120 AC8, design §79.3): three groups of pages, each with a line about how things are now. */
@Component({
  selector: 'app-settings-hub',
  standalone: false,
  templateUrl: './settings-hub.html',
  styleUrls: ['../settings-list.scss', '../sections/section.scss'],
})
export class SettingsHub {
  private readonly auth = inject(AuthService);
  private readonly group = inject(GroupService).group;
  private readonly push = inject(PushService);
  private readonly settings = inject(SettingsService).settings;

  /** The pages this person may open. */
  readonly groups = input.required<readonly SectionGroup[]>();
  readonly signOut = output<void>();
  protected readonly userMe = this.auth.userMe;

  private readonly lines = computed<Record<SectionKey, string>>(() => {
    const n = this.group()?.members.length ?? 0;
    const s = this.settings();
    const me = this.auth.me();
    return {
      profile: me?.kind === 'admin' ? `${me.username} · Administrator` : '',
      notifications: this.push.state() === 'on' ? 'On for this device' : 'Off for this device',
      members: `${n} ${n === 1 ? 'person' : 'people'} · invite code`,
      money: 'How amounts are counted',
      appearance: `${THEME_LABEL[s.theme]} · ${COLOUR_LABEL[s.palette]}`,
      privacy: 'Hidden amounts, export',
      help: `Version ${APP_VERSION}`,
    };
  });
  protected readonly line = (key: SectionKey) => this.lines()[key];
}
