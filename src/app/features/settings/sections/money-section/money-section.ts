import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { GroupService } from '../../../../core/services/group.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { ResponsiveDialogService } from '../../../../core/services/responsive-dialog.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { NotCountedSheet, notCountedValue } from '../../not-counted-sheet/not-counted-sheet';
import { SAFE_TO_SPEND_OPTIONS, SafeToSpendDialog } from '../../safe-to-spend-dialog/safe-to-spend-dialog';

/** Settings › Money & expenses (R120 AC8, design §79.4), active members only: Safe to spend (R43 AC2), Not-counted category (R42), table edits (R59 AC3). */
@Component({
  selector: 'app-money-section',
  standalone: false,
  templateUrl: './money-section.html',
  styleUrls: ['../../settings-list.scss', '../section.scss'],
})
export class MoneySection {
  private readonly auth = inject(AuthService);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly groupService = inject(GroupService);
  private readonly settingsService = inject(SettingsService);
  private readonly layout = inject(LayoutService);

  protected readonly isOwner = this.auth.isOwner;
  protected readonly safeToSpendLabel = computed(() => SAFE_TO_SPEND_OPTIONS.find((o) => o.value === this.auth.safeToSpend())?.short ?? '');
  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  protected readonly notCountedValue = computed(() =>
    notCountedValue(this.groupService.excludeNotCounted(), this.groupService.notCountedCategoryId(), this.categories()),
  );
  protected readonly confirmTableEdits = computed(() => this.settingsService.settings().confirmTableEdits);
  protected readonly showConfirmEdits = computed(() => this.layout.navMode() !== 'bar');

  protected openSafeToSpend(): void {
    SafeToSpendDialog.open(this.popups);
  }

  protected openNotCounted(): void {
    NotCountedSheet.open(this.popups);
  }

  protected setConfirmTableEdits(confirmTableEdits: boolean): void {
    this.settingsService.update({ confirmTableEdits });
  }
}
