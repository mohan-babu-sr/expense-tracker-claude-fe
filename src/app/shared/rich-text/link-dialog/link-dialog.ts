import { Component, inject } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';

export interface LinkDialogData {
  /** Current address when editing a link. */
  href: string | null;
  /** Ask for the link text too — only when nothing is selected (otherwise the selection becomes the link). */
  askText: boolean;
}

export interface LinkDialogResult {
  href: string;
  text: string | null;
}

/**
 * Turns what the user typed into a link the server will keep (R44 AC10: http, https, mailto, tel only):
 * "example.com" → "https://example.com", "a@b.in" → "mailto:a@b.in", "+91 98400 12345" → "tel:+919840012345".
 * Returns null when it can't be a valid link.
 */
export function normalizeLink(raw: string): string | null {
  const value = raw.trim();
  if (!value || /\s/.test(value.replace(/^\+?[\d\s()-]+$/, ''))) return null;
  if (/^(mailto|tel):/i.test(value)) return value;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return `mailto:${value}`;
  if (/^\+?[\d\s()-]{6,}$/.test(value)) return `tel:${value.replace(/[\s()-]/g, '')}`;
  const withScheme = /^https?:\/\//i.test(value) ? value : /^[a-z][a-z0-9+.-]*:/i.test(value) ? null : `https://${value}`;
  if (!withScheme) return null; // another scheme (javascript:, ftp: …)
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') || url.hostname === 'localhost' ? url.href : null;
  } catch {
    return null;
  }
}

function linkValidator(control: AbstractControl): ValidationErrors | null {
  return !control.value || normalizeLink(control.value) ? null : { link: true };
}

/** Add / edit a link in a note (R44 AC3, design §22.4). */
@Component({
  selector: 'app-link-dialog',
  standalone: false,
  templateUrl: './link-dialog.html',
  styleUrl: './link-dialog.scss',
})
export class LinkDialog {
  protected readonly data = inject<LinkDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<LinkDialog, LinkDialogResult>>(MatDialogRef);

  protected readonly form = new FormGroup({
    href: new FormControl(this.data.href ?? '', { nonNullable: true, validators: [Validators.required, linkValidator] }),
    text: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
  });

  static open(dialog: MatDialog, data: LinkDialogData): Observable<LinkDialogResult | undefined> {
    return dialog
      .open<LinkDialog, LinkDialogData, LinkDialogResult>(LinkDialog, {
        data,
        width: '420px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'input',
        restoreFocus: false, // the editor takes focus back itself, at the right place
      })
      .afterClosed();
  }

  protected save(): void {
    const href = normalizeLink(this.form.controls.href.value);
    if (this.form.invalid || !href) {
      this.form.markAllAsTouched();
      return;
    }
    const text = this.form.controls.text.value.trim();
    this.ref.close({ href, text: this.data.askText && text ? text : null });
  }
}
