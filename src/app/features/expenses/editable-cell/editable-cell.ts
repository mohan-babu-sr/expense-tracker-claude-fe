import { CdkConnectedOverlay, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, ElementRef, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { SettingsService } from '../../../core/services/settings.service';
import { CategoryPickerService } from '../../../shared/components/category-picker/category-picker.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { PAYMENT_METHODS } from '../../../shared/constants';
import { Expense } from '../../../shared/models';
import { cardLine } from '../../../shared/utils/card-text';
import { AMOUNT_VALIDATORS, expenseErrorMessage, readAmount } from '../../../shared/utils/expense-validators';
import { withOwn } from '../../../shared/utils/payment-key';
import { InlineExpenseEdit, InlineField, InlineValue } from './inline-expense-edit.service';

type State = 'view' | 'editing' | 'confirming' | 'asking' | 'saving';

/**
 * One editable value in the expense table (v14.3, R59, design §25.11): view → editing → confirming → saving.
 * Starts ONLY with a double-click, the ✎ that shows on hover / focus, or F2 on the focused cell — never one click.
 * Enter = ✓, Esc = ✕; clicking elsewhere or Tab cancels ("Not saved"). ✓ asks "Change amount from ₹250 to ₹300?"
 * (focus on Change, so Enter, Enter) unless switched off in Settings; a closed month (R31) gets its dialog instead.
 * Category edits through the category picker. Not my expense / phone / touch screen → just the value (AC6).
 */
@Component({
  selector: 'app-editable-cell',
  standalone: false,
  templateUrl: './editable-cell.html',
  styleUrl: './editable-cell.scss',
  host: {
    '[class.editable]': 'enabled()',
    '[class.editing]': "state() !== 'view'",
    '[attr.tabindex]': "enabled() && state() === 'view' ? 0 : null",
    '[attr.aria-label]': "enabled() && state() === 'view' ? ariaLabel() : null",
    '(dblclick)': 'onDblClick()',
    '(keydown)': 'onKey($event)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class EditableCell {
  readonly expense = input.required<Expense>();
  readonly field = input.required<InlineField>();

  private readonly edit = inject(InlineExpenseEdit, { optional: true });
  private readonly settings = inject(SettingsService);
  private readonly dialog = inject(MatDialog);
  private readonly picker = inject(CategoryPickerService);
  private readonly injector = inject(Injector);
  protected readonly hostRef: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly editor = viewChild<ElementRef<HTMLInputElement | HTMLSelectElement>>('editor');
  private readonly overlay = viewChild(CdkConnectedOverlay);

  protected readonly state = signal<State>('view');
  protected readonly notSaved = signal(false);
  protected readonly control = new FormControl('', { nonNullable: true });
  /** The value waiting for "Change" in the confirm. */
  private pending: InlineValue = null;
  protected readonly question = signal('');
  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly cards = computed(() => withOwn(this.edit?.cards.choices() ?? [], this.expense().card));
  protected readonly line = cardLine;
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 }, // the amount, at the right edge
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
  ];

  protected readonly enabled = computed(() => !!this.edit?.canEdit(this.expense()));
  protected readonly label = computed(() => this.edit?.label(this.field()) ?? '');
  protected readonly ariaLabel = computed(() => {
    const e = this.expense();
    return `${this.capital(this.label())} ${this.edit?.show(this.field(), this.edit.current(e, this.field()), e) ?? ''}, press F2 to edit`;
  });
  protected readonly error = signal('');
  private notSavedTimer?: ReturnType<typeof setTimeout>;

  // ---- start --------------------------------------------------------------------------------------------------

  protected onDblClick(): void {
    if (!this.enabled() || this.state() !== 'view') return;
    this.document().getSelection()?.removeAllRanges(); // a double-click selects a word — not wanted here
    this.start();
  }

  protected start(event?: Event): void {
    event?.stopPropagation(); // the ✎ inside a row doesn't also open the detail panel
    if (!this.enabled() || !this.edit || this.state() !== 'view') return;
    this.notSaved.set(false);
    const field = this.field();
    if (field === 'categoryId') return this.pickCategory();
    const current = this.edit.current(this.expense(), field);
    this.control.setValidators(field === 'amount' ? AMOUNT_VALIDATORS : field === 'merchant' ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)] /* T204 */ : field === 'note' ? [Validators.maxLength(200)] : []);
    this.control.setValue(current === null ? '' : String(current));
    this.error.set('');
    this.state.set('editing');
    afterNextRender(
      () => {
        const el = this.editor()?.nativeElement;
        el?.focus();
        if (el instanceof HTMLInputElement) el.select();
      },
      { injector: this.injector },
    );
  }

  private pickCategory(): void {
    const e = this.expense();
    this.state.set('asking');
    this.picker
      .open({ categories: this.edit!.categories, selectedId: e.categoryId, excludedId: null }, this.hostRef)
      .subscribe((id) => {
        if (!id || id === e.categoryId) return this.toView(false);
        this.decide(id);
      });
  }

  // ---- keys and focus -----------------------------------------------------------------------------------------

  protected onKey(event: KeyboardEvent): void {
    const state = this.state();
    if (state === 'view' && event.key === 'F2' && this.enabled()) {
      event.preventDefault();
      event.stopPropagation();
      this.start();
    } else if (state === 'editing' && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.commit();
    } else if (state === 'editing' && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // not also closing the panel / leaving selection
      this.toView(false);
    }
  }

  /** Clicking elsewhere or Tab while editing → cancel; nothing is saved without ✓ / Enter (R59 AC2). */
  protected onFocusOut(event: FocusEvent): void {
    if (this.state() !== 'editing') return;
    // Only focus leaving the editor counts — not the ✎ (just removed) losing it as editing starts.
    if (!(event.target as HTMLElement).closest('.ec__editor')) return;
    const next = event.relatedTarget as Node | null;
    if (next && this.hostRef.nativeElement.contains(next)) return;
    this.toView(true);
  }

  // ---- ✓ → confirm → save -------------------------------------------------------------------------------------

  protected commit(): void {
    if (!this.edit || this.state() !== 'editing') return;
    const field = this.field();
    if (this.control.invalid) {
      this.error.set(expenseErrorMessage(field === 'amount' ? 'amount' : field === 'note' ? 'note' : 'merchant', this.control.errors ?? {}));
      return;
    }
    const raw = this.control.value;
    const value: InlineValue = field === 'amount' ? readAmount(raw) : field === 'paymentMethod' ? raw || null : raw.trim();
    const before = this.edit.current(this.expense(), field);
    if (field === 'amount' && Number(value) < (this.expense().refund?.amount ?? 0)) return this.error.set('The refund is more than this');
    if ((value ?? '') === (before ?? '')) return this.toView(false); // nothing changed
    this.decide(value);
  }

  /** R31 dialog for a closed month; else the small confirm (setting on) or straight to saving. */
  private decide(value: InlineValue): void {
    const edit = this.edit!;
    const e = this.expense();
    const field = this.field();
    this.pending = value;
    const closed = edit.closedLines(e, field, value);
    if (closed.length) {
      this.state.set('asking');
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: closed.join('\n\n'), confirmText: 'Save anyway' }).subscribe((ok) =>
        ok ? this.save() : this.toView(true),
      );
      return;
    }
    if (!this.settings.settings().confirmTableEdits) return this.save();
    this.question.set(`Change ${edit.label(field)} from ${edit.show(field, edit.current(e, field), e)} to ${edit.show(field, value, e)}?`);
    this.state.set('confirming');
  }

  /** Focus on "Change" so Enter, Enter saves (R59 AC3); the overlay's content renders just after `attach`. */
  protected onConfirmAttached(): void {
    setTimeout(() => this.overlay()?.overlayRef?.overlayElement.querySelector<HTMLElement>('[data-confirm-change]')?.focus());
  }

  protected confirmed(): void {
    if (this.state() === 'confirming') this.save();
  }

  protected confirmCancelled(): void {
    if (this.state() === 'confirming') this.toView(true);
  }

  private save(): void {
    this.state.set('saving');
    this.edit!.save(this.expense(), this.field(), this.pending).subscribe((ok) => {
      if (ok) this.toView(false);
      else this.state.set('view'); // the error snackbar says why; the old value stays
    });
  }

  protected toView(notSaved: boolean): void {
    const wasEditing = this.state() !== 'view';
    this.state.set('view');
    this.error.set('');
    if (notSaved) {
      this.notSaved.set(true);
      clearTimeout(this.notSavedTimer);
      this.notSavedTimer = setTimeout(() => this.notSaved.set(false), 2500);
    }
    // Keyboard users stay on the cell (unless they tabbed / clicked away).
    if (wasEditing && !notSaved) afterNextRender(() => this.hostRef.nativeElement.focus(), { injector: this.injector });
  }

  private capital(s: string): string {
    return s ? s[0].toUpperCase() + s.slice(1) : s;
  }

  private document(): Document {
    return this.hostRef.nativeElement.ownerDocument;
  }
}
