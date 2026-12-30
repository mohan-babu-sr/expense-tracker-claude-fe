import { Component, computed, inject } from '@angular/core';
import { SettingsService } from '../../../core/services/settings.service';

@Component({
  selector: 'app-shortcuts-dialog',
  standalone: false,
  templateUrl: './shortcuts-dialog.html',
  styleUrl: './shortcuts-dialog.scss',
})
export class ShortcutsDialog {
  private readonly settings = inject(SettingsService);
  protected readonly on = computed(() => this.settings.settings().shortcuts);
  protected readonly keys = [
    { key: 'N', does: 'Add an expense' },
    { key: '/', does: 'Search in Expenses' },
    { key: '?', does: 'Show these keys' },
  ];

  protected set(shortcuts: boolean): void {
    this.settings.update({ shortcuts });
  }
}
