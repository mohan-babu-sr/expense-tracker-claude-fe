import { Component, computed, input, output } from '@angular/core';

export type SetupStepId = 'salary' | 'expense' | 'limits' | 'regular' | 'goal' | 'reminders';

export interface SetupStep {
  id: SetupStepId;
  label: string;
  /** The button that takes me there. */
  action: string;
  done: boolean;
}

/**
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

  protected readonly done = computed(() => this.steps().filter((s) => s.done).length);
  protected readonly percent = computed(() => Math.round((this.done() / Math.max(1, this.steps().length)) * 100));
}
