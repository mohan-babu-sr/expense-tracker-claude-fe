import {
  Component,
  DoCheck,
  ElementRef,
  OnDestroy,
  computed,
  inject,
  input,
  signal
} from '@angular/core';
import { ControlValueAccessor, FormGroupDirective, NgControl, NgForm, Validators } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MAT_FORM_FIELD, MatFormFieldControl } from '@angular/material/form-field';
import { Subject } from 'rxjs';
import { Category } from '../../models';
import { CategoryPickerService } from './category-picker.service';

let nextId = 0;

/**
 * The expense's Category field (v14.2, R54, design §25.7): looks like the other fields inside a `mat-form-field`
 * (label, outline, mat-error), shows the chosen category as a chip, and opens the grid picker instead of a list.
 * A ControlValueAccessor, so forms keep `formControlName="categoryId"`.
 *
 *   <mat-form-field><mat-label>Category</mat-label>
 *     <app-category-select formControlName="categoryId" [categories]="…" [recentIds]="…" [excludedId]="…" />
 *   </mat-form-field>
 */
@Component({
  selector: 'app-category-select',
  standalone: false,
  templateUrl: './category-select.html',
  styleUrl: './category-select.scss',
  providers: [{ provide: MatFormFieldControl, useExisting: CategorySelect }],
  host: { '[id]': 'id', class: 'category-select' },
})
export class CategorySelect implements ControlValueAccessor, MatFormFieldControl<string>, DoCheck, OnDestroy {
  readonly categories = input<Category[]>([]);
  readonly recentIds = input<string[]>([]);
  readonly excludedId = input<string | null>(null);
  /** Outside a mat-form-field (Add several's grid): the field's name, e.g. "Category, row 3". */
  readonly label = input<string | null>(null);

  readonly ngControl = inject(NgControl, { optional: true, self: true });
  private readonly formField = inject(MAT_FORM_FIELD, { optional: true });
  private readonly errorMatcher = inject(ErrorStateMatcher);
  private readonly parentForm = inject(NgForm, { optional: true });
  private readonly parentFormGroup = inject(FormGroupDirective, { optional: true });
  private readonly picker = inject(CategoryPickerService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  readonly stateChanges = new Subject<void>();
  readonly id = `category-select-${nextId++}`;
  readonly controlType = 'app-category-select';
  readonly placeholder = '';
  /** The label is tied to the button with aria-labelledby (a `<label for>` can't name a custom element). */
  readonly disableAutomaticLabeling = true;
  focused = false;
  // Shown in the template: signals, so a change redraws the field (v20.3, R111). Material reads the plain getters.
  protected readonly invalid = signal(false);
  protected readonly off = signal(false);
  protected readonly describedBy = signal<string | null>(null);
  private opened = false;

  private readonly valueId = signal<string | null>(null);
  protected readonly selected = computed(() => this.categories().find((c) => c.id === this.valueId()));
  protected readonly notCounted = computed(() => !!this.valueId() && this.valueId() === this.excludedId());
  protected readonly ariaLabel = computed(() => {
    const label = this.label();
    // aria-required isn't allowed on a button (axe aria-allowed-attr, 2026-12-10) — say it in the name instead.
    return label ? `${label}: ${this.selected()?.name ?? 'not chosen, required'}` : null;
  });
  protected readonly labelledBy = computed(() =>
    [this.formField?.getLabelId(), `${this.id}-value`].filter(Boolean).join(' '),
  );

  private onChange: (value: string | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  get errorState(): boolean {
    return this.invalid();
  }
  get disabled(): boolean {
    return this.off();
  }

  get value(): string | null {
    return this.valueId();
  }
  set value(v: string | null) {
    this.valueId.set(v || null);
    this.stateChanges.next();
  }

  get empty(): boolean {
    return !this.valueId();
  }

  get shouldLabelFloat(): boolean {
    return this.focused || !this.empty;
  }

  get required(): boolean {
    return !!this.ngControl?.control?.hasValidator(Validators.required);
  }

  ngDoCheck(): void {
    // Same rule as Material's own fields: red after touched or a submit attempt.
    const control = this.ngControl?.control ?? null;
    const state = this.errorMatcher.isErrorState(control, this.parentFormGroup ?? this.parentForm);
    if (state !== this.errorState) {
      this.invalid.set(state);
      this.stateChanges.next();
    }
  }

  ngOnDestroy(): void {
    this.stateChanges.complete();
  }

  setDescribedByIds(ids: string[]): void {
    this.describedBy.set(ids.length ? ids.join(' ') : null);
  }

  onContainerClick(): void {
    this.open();
  }

  writeValue(value: string | null): void {
    this.value = value;
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.off.set(disabled);
    this.stateChanges.next();
  }

  protected focusChanged(focused: boolean): void {
    if (this.focused === focused) return;
    this.focused = focused;
    if (!focused && !this.opened) this.onTouched();
    this.stateChanges.next();
  }

  /** ↓ / Alt+↓ open it too, like a select (Enter and Space are the button's own click). */
  protected keydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open();
    }
  }

  open(): void {
    if (this.disabled || this.opened) return;
    this.opened = true;
    const origin = this.formField?.getConnectedOverlayOrigin() ?? this.host;
    this.picker
      .open(
        {
          categories: this.categories,
          selectedId: this.valueId(),
          recentIds: this.recentIds,
          excludedId: this.excludedId(),
        },
        origin,
      )
      .subscribe((id) => {
        this.opened = false;
        if (id && id !== this.valueId()) {
          this.value = id;
          this.onChange(id);
        }
        this.onTouched();
        this.trigger()?.focus(); // back where the user was (the sheet does this itself; the panel doesn't)
      });
  }

  private trigger(): HTMLButtonElement | null {
    return this.host.nativeElement.querySelector('button');
  }
}
