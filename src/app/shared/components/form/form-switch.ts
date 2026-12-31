import { Component, input } from '@angular/core';
import { FormControl } from '@angular/forms';

let nextId = 0;

/** A yes / no of a form in one row: icon, name, what it does, switch (v26.2, R126–R128). */
@Component({
  selector: 'app-form-switch',
  standalone: false,
  template: `
    <span class="switch__icon" aria-hidden="true"><mat-icon [fontIcon]="icon()" /></span>
    <span class="switch__text">
      <span class="switch__name" [id]="id">{{ label() }}</span>
      <span class="switch__hint" [id]="id + '-hint'">{{ hint() }}</span>
    </span>
    <mat-slide-toggle hideIcon [aria-labelledby]="id" [aria-describedby]="id + '-hint'" [formControl]="control()" />
  `,
  styleUrl: './form-switch.scss',
})
export class FormSwitch {
  readonly label = input.required<string>();
  readonly control = input.required<FormControl<boolean>>();
  readonly icon = input.required<string>();
  readonly hint = input('');
  protected readonly id = `form-switch-${nextId++}`;
}
