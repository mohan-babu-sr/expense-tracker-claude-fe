import { Component, computed, inject, input, output } from '@angular/core';
import { LabelService } from '../../../core/services/label.service';
import { LabelPickerService } from './label-picker.service';

/** An expense's labels (v22.0, R114 AC3): chips with × and "Add label". The one who uses it keeps the ids. */
@Component({
  selector: 'app-label-field',
  standalone: false,
  templateUrl: './label-field.html',
  styleUrl: './label-field.scss',
})
export class LabelField {
  readonly ids = input<string[]>([]);
  readonly disabled = input(false);
  readonly changed = output<string[]>();

  private readonly service = inject(LabelService);
  private readonly picker = inject(LabelPickerService);
  protected readonly chosen = computed(() => this.service.of(this.ids()));

  constructor() {
    this.service.ensure();
  }

  protected remove(id: string): void {
    this.changed.emit(this.known().filter((x) => x !== id));
  }

  protected pick(): void {
    this.picker.open({ all: this.known() }).subscribe((r) => this.changed.emit(r.on));
  }

  /** Without labels deleted meanwhile; until the list is there, all of them. */
  private known(): string[] {
    return this.service.loaded() ? this.chosen().map((l) => l.id) : this.ids();
  }
}
