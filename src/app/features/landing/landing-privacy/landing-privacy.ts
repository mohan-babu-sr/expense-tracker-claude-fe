import { Component, signal } from '@angular/core';
import { MONEY_MASK } from '../../../shared/utils/privacy';
import { rupees } from '../rupees';

/** "Your money stays your business" (R113 AC5). "Hide amounts" has its own switch: the device's setting stays as it is (AC7). */
@Component({
  selector: 'app-landing-privacy',
  standalone: false,
  templateUrl: './landing-privacy.html',
  styleUrl: './landing-privacy.scss',
})
export class LandingPrivacy {
  protected readonly points = [
    { icon: 'account_balance_wallet', title: 'No bank login', text: 'You add what you spend. We never ask for bank details.' },
    { icon: 'lock', title: 'Salaries stay hidden', text: 'They show only after your PIN, Face ID or fingerprint.' },
    { icon: 'block', title: 'No ads, no tracking cookies', text: 'The only cookie keeps you signed in.' },
    { icon: 'download', title: 'Take it with you, or delete it', text: "Export your group's data to Excel, or delete your account in Settings." },
  ];
  protected readonly amounts = [
    { title: 'Left to spend', text: 'December', value: 18_270 },
    { title: 'Spent', text: '15 expenses', value: 31_730 },
    { title: 'Total saved', text: 'Goal: family trip', value: 150_000 },
  ];
  protected readonly hidden = signal(false);
  protected readonly show = (value: number) => (this.hidden() ? MONEY_MASK : rupees(value));
}
