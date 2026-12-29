import { formatCurrency } from '@angular/common';

/**
 * Example amounts of the landing page. Not `inrCurrency`: that one follows the device's "Hide amounts", and a hidden example
 * would look broken (R113 AC7).
 */
export const rupees = (value: number): string => formatCurrency(value, 'en-IN', '₹', 'INR', '1.0-0');
