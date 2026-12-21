import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivityItem } from '../../../shared/models';
import {
  JOB_TITLE,
  Tone,
  countOf,
  durationOf,
  jobIcon,
  notEmailedWhy,
  refusedWhy,
  sizeOf,
  statusLook,
  whatToDo,
  whenOf,
} from '../admin-activity-page/activity-words';

/**
 * Admin › Activity › a row's details (v17.8 R83 AC7, design §43.9): what happened, and for a problem the amber
 * "what to do" note. A bottom sheet on the phone, a centred dialog elsewhere (a reading popup — R62 rules).
 */
@Component({
  selector: 'app-activity-details',
  standalone: false,
  templateUrl: './activity-details.html',
  styleUrl: './activity-details.scss',
})
export class ActivityDetails {
  private readonly dialogRef = inject(MatDialogRef<ActivityDetails>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<ActivityDetails>, { optional: true });
  protected readonly item: ActivityItem =
    inject<ActivityItem | null>(MAT_DIALOG_DATA, { optional: true }) ?? inject<ActivityItem>(MAT_BOTTOM_SHEET_DATA);

  protected readonly title = JOB_TITLE[this.item.job];
  protected readonly icon = jobIcon(this.item);
  protected readonly look = statusLook(this.item.status);
  protected readonly tone: Tone = this.look.tone === 'off' ? 'ok' : this.look.tone;
  protected readonly rows = facts(this.item);
  protected readonly todo = whatToDo(this.item);

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean, item: ActivityItem): void {
    const label = JOB_TITLE[item.job];
    if (phone) sheet.open(ActivityDetails, { data: item, ariaLabel: label });
    else dialog.open(ActivityDetails, { data: item, width: '480px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'activity-details-title' });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}

/** The key / value card: only what the row knows. */
function facts(item: ActivityItem): [string, string][] {
  const d = item.details;
  const rows: [string, string][] = [];
  const add = (k: string, v: string | null | undefined) => {
    if (v) rows.push([k, v]);
  };
  const missed = item.status === 'missed';
  add(missed ? 'Expected by' : item.job === 'error' ? 'Last at' : 'Started', whenOf(item.at));

  switch (item.job) {
    case 'backup':
      if (d.bytes !== undefined || d.records !== undefined)
        add('File sent', [d.bytes !== undefined ? sizeOf(d.bytes) : null, d.records !== undefined ? `${countOf(d.records)} records` : null, d.ms !== undefined ? durationOf(d.ms) : null].filter(Boolean).join(' · '));
      if (item.status === 'saved') add('Saved in Drive', item.endedAt ? whenOf(item.endedAt) : 'Yes');
      if (item.status === 'notConfirmed') add('Saved in Drive', 'No answer from the script');
      if (item.status === 'sent') add('Saved in Drive', d.reason ?? 'Waiting for the script');
      if (item.status === 'saved' || item.status === 'notConfirmed' || d.sheet) add('Family sheet', d.sheet === 'updated' ? 'Updated' : 'Not updated');
      if (item.status === 'unreachable' || item.status === 'failed') add('Error', d.reason ?? d.errorName);
      break;
    case 'daily':
      if (!missed && item.status !== 'failed' && item.status !== 'running') {
        add('Sent', countOf(d.sent ?? 0));
        add('Failed', countOf(d.failed ?? 0));
        if (d.recap !== undefined) add('Month recap', `${countOf(d.recap)} told`);
      }
      if (item.status === 'failed') add('Error', [d.errorName, d.reason].filter(Boolean).join(': ') || 'The run stopped part-way');
      if (d.ms !== undefined) add('Time taken', durationOf(d.ms));
      break;
    case 'export':
      add('Who', `User · ${item.groupName ?? 'A deleted group'}`);
      if (d.bytes !== undefined) add('File size', sizeOf(d.bytes));
      if (d.ms !== undefined) add('Time taken', durationOf(d.ms));
      if (item.status === 'refused') add('Why', refusedWhy(d.reason));
      if (item.status === 'failed') add('Error', d.errorName ?? 'The file could not be made');
      break;
    case 'error':
      add('Where', d.where);
      add('Error', [d.errorName, d.message].filter(Boolean).join(': '));
      add('Times', item.count > 1 ? `${countOf(item.count)} times within the hour` : 'Once');
      add('Email', item.status === 'emailed' ? 'Sent to the alert address' : `Not sent — ${notEmailedWhy(d.reason)}`);
      break;
  }
  return rows;
}
