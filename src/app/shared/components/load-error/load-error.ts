import { Component, input, output } from '@angular/core';

/** v19.2 (R100 AC1, NFR2): a page or list that could not load says so, with a way to try again — never "nothing here". */
@Component({
  selector: 'app-load-error',
  standalone: false,
  template: `<app-empty-state
    icon="cloud_off"
    [title]="title()"
    message="Check your connection and try again. The server may take a moment to wake up."
    actionLabel="Try again"
    actionIcon="refresh"
    (action)="retry.emit()"
  />`,
})
export class LoadError {
  readonly title = input.required<string>();
  readonly retry = output<void>();
}
