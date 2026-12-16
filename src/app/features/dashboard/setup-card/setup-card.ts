import { Component, computed, input, output, signal } from '@angular/core';

export type SetupStepId = 'salary' | 'expense' | 'limits' | 'regular' | 'goal' | 'reminders';

export interface SetupStep {
  id: SetupStepId;
  label: string;
  /** The button that takes me there. */
  action: string;
  done: boolean;
  /** v16.8 (R73 AC6): skipped on this device — counts as finished, can be undone. */
  skipped: boolean;
}

/**
 * v17.0 (R75 AC1): folded to one row with Continue; "Show all steps" opens the list.
 * v14.1 Get started (R52, design §25.6): "2 of 6 done" with a progress ring and one row per step — a tick and "Done",
 * or a button to the place. The page works out the steps (data + this device) and what each button does.
 */
@Component({
  selector: 'app-setup-card',
  standalone: false,
  templateUrl: './setup-card.html',
  styleUrl: './setup-card.scss',
})
export class SetupCard {
  readonly steps = input.required<SetupStep[]>();
  readonly go = output<SetupStepId>();
  readonly hide = output<void>();
  readonly skip = output<SetupStepId>();
  readonly unskip = output<SetupStepId>();

  protected readonly done = computed(() => this.steps().filter((s) => s.done).length);
  protected readonly skippedCount = computed(() => this.steps().filter((s) => s.skipped).length);
  /** v17.0 (R75 AC1): the first step that is neither done nor skipped — what Continue runs. */
  protected readonly next = computed(() => this.steps().find((s) => !s.done && !s.skipped) ?? null);
  /** Folded on every visit (not stored): the list opens with "Show all steps". */
  protected readonly expanded = signal(false);
  protected readonly percent = computed(() =>
    Math.round(((this.done() + this.skippedCount()) / Math.max(1, this.steps().length)) * 100),
  );
}
