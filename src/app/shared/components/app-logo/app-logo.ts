import { Component, input } from '@angular/core';

let nextId = 0;

/**
 * v16.0 (R65 AC4, design §31.4, DESIGN.md §5): the "Slice" logo — the same shapes as public/icons/icon.svg, drawn
 * inline so it is sharp at any size. Decorative (aria-hidden): the name next to it, or the page title, is what is
 * read. Its brand colours never follow the user's colour theme. Lives in its own AppLogoModule so the app shell
 * (CoreModule) can show it without importing SharedModule.
 */
@Component({
  selector: 'app-logo',
  standalone: false,
  templateUrl: './app-logo.html',
  styleUrl: './app-logo.scss',
})
export class AppLogo {
  /** Width and height in px. */
  readonly size = input(36);
  /** Each logo needs its own gradient id: two logos on one page must not share (or lose) one. */
  protected readonly gradientId = `app-logo-gradient-${nextId++}`;
}
