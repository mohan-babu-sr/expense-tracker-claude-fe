import { Component } from '@angular/core';

/**
 * First page when signed out (R13 AC1; v16.1 R66 AC1, board 1.01): a front door — a small preview of the Home card,
 * the value line, three points, then Create account / Sign in, and the admin link.
 */
@Component({
  selector: 'app-welcome-page',
  standalone: false,
  templateUrl: './welcome-page.html',
  styleUrl: './welcome-page.scss',
})
export class WelcomePage {
  /** The preview card shows this month's name, like Home would. */
  protected readonly month = new Date().toLocaleDateString('en-IN', { month: 'long' });
}
