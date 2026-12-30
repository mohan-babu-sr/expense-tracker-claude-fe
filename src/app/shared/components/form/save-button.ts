import { Component, input } from '@angular/core';

/** The Save of every form (v24.0, R119 AC7, design §78.8): says what happens; saved, it shrinks to a round tick for a moment. */
@Component({
  selector: 'app-save-button',
  standalone: false,
  template: `<button mat-flat-button type="submit" class="save" [class.save--done]="done()" [disabled]="disabled() || (busy() && !done())">
    @if (done()) {
      <mat-icon class="save__tick" aria-hidden="true">check</mat-icon>
    }
    <span [class.cdk-visually-hidden]="done()">{{ done() ? 'Saved' : busy() ? 'Saving…' : label() }}</span>
  </button>`,
  styleUrl: './save-button.scss',
})
export class SaveButton {
  readonly label = input('Save');
  readonly busy = input(false);
  readonly done = input(false);
  readonly disabled = input(false);
}
