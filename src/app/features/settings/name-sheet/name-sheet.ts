import { Component, inject } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { NotificationService } from '../../../core/services/notification.service';
import { formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';

export interface NameSheetData {
  title: string;
  note?: string;
  value: string;
  empty: string;
  saved: string;
  autocomplete?: string;
  save: (name: string) => Observable<unknown>;
}

/** Your name and Group name (R74 AC6, R81 AC1); one short form for both since v24.1 (R120, design §79.3). 1 to 40 letters. */
@Component({
  selector: 'app-name-sheet',
  standalone: false,
  templateUrl: './name-sheet.html',
})
export class NameSheet {
  protected readonly data = popupData<NameSheetData>();
  protected readonly popup = formPopup<void>();
  private readonly notification = inject(NotificationService);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.data.value, [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]],
  });

  static open(forms: FormWindow, data: NameSheetData): void {
    forms.open<NameSheet, NameSheetData>(NameSheet, { data, label: data.title, start: 'text' });
  }

  protected error(): string {
    return this.popup.error(this.form.controls.name, { else: this.data.empty });
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    this.popup.send(this.data.save(this.form.controls.name.value.trim()), this.form, () => {
      this.notification.success(this.data.saved);
      this.popup.finish();
    });
  }
}
