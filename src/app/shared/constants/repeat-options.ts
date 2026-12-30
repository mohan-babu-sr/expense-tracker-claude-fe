import { RemindDays, Repeat } from '../models';

export interface RepeatOption {
  value: Repeat;
  label: string;
  icon?: string;
  mark?: string;
}

/** R14 AC1 — order of the choices. `value` must match the server enum. */
export const REPEAT_OPTIONS: readonly RepeatOption[] = [
  { value: 'none', label: 'Once', icon: 'event' },
  { value: 'monthly', label: 'Every month', mark: '1' },
  { value: 'quarterly', label: 'Every 3 months', mark: '3' },
  { value: 'half_yearly', label: 'Every 6 months', mark: '6' },
  { value: 'yearly', label: 'Every year', mark: '12' },
];

/** "Remind" choices of an upcoming payment (R87 AC6). */
export const REMIND_OPTIONS: readonly { value: RemindDays; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 1, label: '1 day before' },
  { value: 3, label: '3 days before' },
  { value: 7, label: '7 days before' },
];

/** Quick lookup: REPEAT_LABELS['yearly'] → 'Every year'. */
export const REPEAT_LABELS: Readonly<Record<Repeat, string>> = Object.fromEntries(
  REPEAT_OPTIONS.map((o) => [o.value, o.label]),
) as Record<Repeat, string>;
