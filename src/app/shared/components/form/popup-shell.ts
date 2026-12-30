import { Directive, ElementRef, Injector, OnInit, afterNextRender, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { filter } from 'rxjs';
import { LayoutService } from '../../../core/services/layout.service';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { FormPopup } from './form-popup';
import { FormShell } from './form-shell';

/** The title's id: names the window for screen readers. */
export const FORM_TITLE_ID = 'form-title';

const picture = (form: AbstractControl) => JSON.stringify(form.getRawValue(), (_, v) => v ?? '');

/**
 * The two shells' common part (v24.0, R119 AC5–AC7, design §78.8): closing by ×, Esc, a click beside or pulling down, with "Discard
 * changes?" when something was changed; Save and Delete. The window is opened with `disableClose`, so every way out comes through `leave`.
 */
@Directive()
export abstract class PopupShell extends FormShell implements OnInit {
  readonly formTitle = input.required<string>();
  readonly form = input<AbstractControl>();
  readonly popup = input.required<Pick<FormPopup<never>, 'saving' | 'done'> & { close(): void }>();
  readonly saveLabel = input('Save');
  /** Without it there is no such button. */
  readonly deleteLabel = input('');
  /** False: closing never asks (Change PIN, Filters). */
  readonly asks = input(true);
  readonly save = output<void>();
  readonly remove = output<void>();

  readonly phone = inject(LayoutService).isPhone;
  readonly locked = computed(() => this.popup().saving());
  protected readonly titleId = FORM_TITLE_ID;
  /** Read out: everything that is wrong after Save, or in the server's answer. */
  protected readonly alert = signal('');
  private readonly dialog = inject(MatDialog);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private asking = false;
  private before = '';

  constructor() {
    super();
    const ref = inject(MatDialogRef, { optional: true }) ?? inject<MatBottomSheetRef<unknown>>(MatBottomSheetRef);
    ref
      .keydownEvents()
      .pipe(filter((e) => e.key === 'Escape' && !e.defaultPrevented), takeUntilDestroyed())
      .subscribe((e) => {
        e.preventDefault();
        if (this.locked()) return;
        if (this.padOpen()) this.closePad();
        else if (this.open()) (this.open() as { close(): void }).close();
        else this.leave();
      });
    let was = false;
    effect(() => {
      const now = this.locked();
      if (was && !now) this.showWrong();
      was = now;
    });
    ref.backdropClick().pipe(takeUntilDestroyed()).subscribe(() => this.leave());
  }

  ngOnInit(): void {
    const form = this.form();
    if (form) this.before = picture(form);
  }

  protected submit(): void {
    if (this.locked()) return;
    this.open.set(null);
    this.padOpen.set(false);
    this.alert.set('');
    this.save.emit();
    this.showWrong();
  }

  /** The first wrong field comes into view. */
  private showWrong(): void {
    afterNextRender(
      () => {
        const wrong = [...this.host.nativeElement.querySelectorAll<HTMLElement>('.amount__error, .text__error, .row__text--error, .row__hint--error, .ferror')];
        if (!wrong.length) return;
        this.alert.set(wrong.map((e) => e.textContent!.trim()).join('. '));
        wrong[0].closest('app-form-row, app-form-text-row, app-form-amount, .ferror')?.scrollIntoView({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  protected leave(): void {
    if (this.locked() || this.asking) return;
    const form = this.form();
    if (!this.asks() || !form || picture(form) === this.before) return this.popup().close();
    this.asking = true;
    ConfirmDialog.open(this.dialog, {
      title: 'Discard changes?',
      message: 'What you typed here is not saved.',
      confirmText: 'Discard',
      cancelText: 'Keep editing',
    }).subscribe((discard) => {
      this.asking = false;
      if (discard) this.popup().close();
    });
  }
}
