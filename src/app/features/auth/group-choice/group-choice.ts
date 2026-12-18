import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { RegisterGroup } from '../../../shared/models';
import { GROUP_CODE_PATTERN } from '../../../shared/utils/validators';

export type GroupMode = 'create' | 'join';
export type GroupChoiceForm = FormGroup<{
  mode: FormControl<GroupMode>;
  name: FormControl<string>;
  code: FormControl<string>;
}>;

/** The group part of a form: create (name + code) or join (code). Field names match the API's (`group.name`…). */
export function groupChoiceForm(mode: GroupMode = 'create'): GroupChoiceForm {
  return new FormGroup({
    mode: new FormControl<GroupMode>(mode, { nonNullable: true }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(40)] }),
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(GROUP_CODE_PATTERN)] }),
  });
}

/** What the API takes: `{ mode: 'create', name, code }` or `{ mode: 'join', code }`, trimmed. */
export function groupChoiceValue(form: GroupChoiceForm): RegisterGroup {
  const v = form.getRawValue();
  return v.mode === 'create' ? { mode: 'create', name: v.name.trim(), code: v.code.trim() } : { mode: 'join', code: v.code.trim() };
}

/**
 * New group | Join a group, with its fields (R13 AC2; v16.1 R66 AC2) — register step 3 and, v17.6 (R81 AC7, design
 * §41.7), the "no group yet" page. "Join" needs only the code: the name is disabled, so it leaves validation.
 */
@Component({
  selector: 'app-group-choice',
  standalone: false,
  templateUrl: './group-choice.html',
  styleUrl: './group-choice.scss',
})
export class GroupChoice implements OnInit {
  readonly form = input.required<GroupChoiceForm>();
  private readonly destroyRef = inject(DestroyRef);
  protected readonly mode = signal<GroupMode>('create');

  ngOnInit(): void {
    const { mode, name } = this.form().controls;
    const apply = (m: GroupMode) => {
      this.mode.set(m);
      if (m === 'join') name.disable({ emitEvent: false });
      else name.enable({ emitEvent: false });
    };
    apply(mode.value);
    mode.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(apply);
  }
}
