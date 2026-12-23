import { RemindDays, Repeat } from '../models';

export interface RepeatOption {
  value: Repeat;
  label: string;
}

/** R14 AC1 — order used in the select. `value` must match the server enum. */
export const REPEAT_OPTIONS: readonly RepeatOption[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Every 3 months' },
  { value: 'half_yearly', label: 'Every 6 months' },
  { value: 'yearly', label: 'Yearly' },
];

/** "Remind" choices of an upcoming payment (R87 AC6). */
export const REMIND_OPTIONS: readonly { value: RemindDays; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 1, label: '1 day before' },
  { value: 3, label: '3 days before' },
  { value: 7, label: '7 days before' },
];

/** Quick lookup: REPEAT_LABELS['yearly'] → 'Yearly'. */
export const REPEAT_LABELS: Readonly<Record<Repeat, string>> = Object.fromEntries(
  REPEAT_OPTIONS.map((o) => [o.value, o.label]),
) as Record<Repeat, string>;
