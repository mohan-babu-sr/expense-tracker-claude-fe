import { MonthRecap } from '../models';

/** v23.2 (R117 AC1): there was a budget or a limit, and nothing ended over it. */
export const underBudget = ({ hadLimits, overBudget, overMembers }: MonthRecap): boolean => hadLimits && !overBudget.length && !overMembers.length;
