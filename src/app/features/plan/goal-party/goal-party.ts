import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { SavingsGoal } from '../../../shared/models';

/** One piece of confetti: where it falls, and where it lies when nothing moves. */
interface Piece {
  x: string;
  w: string;
  h: string;
  round: string;
  colour: number;
  time: string;
  wait: string;
  y: string;
  turn: string;
  end: string;
}

const PIECES = 46;

/** The same picture every time; beside the words, never on them. */
const CONFETTI: Piece[] = Array.from({ length: PIECES }, (_, i) => {
  const part = (n: number) => (((Math.sin(i * n + 1) * 9999) % 1) + 1) % 1;
  const width = 7 + part(3) * 6;
  const round = part(11) < 0.4;
  return {
    x: `${(part(7) < 0.5 ? part(5) * 9 : 88 + part(5) * 9).toFixed(1)}%`,
    w: `${width.toFixed()}px`,
    h: `${(round ? width : width * 1.8).toFixed()}px`,
    round: round ? '50%' : '2px',
    colour: i % 4,
    time: `${(2.2 + part(13) * 1.6).toFixed(2)}s`,
    wait: `${(0.7 + part(17) * 0.9).toFixed(2)}s`,
    y: `${(8 + part(19) * 92).toFixed()}cqh`,
    turn: `${(part(23) * 360).toFixed()}deg`,
    end: `${(360 + part(23) * 500).toFixed()}deg`,
  };
});

/**
 * Half of a goal is saved: a green sea rises to half of the screen. All of it: the sea fills the screen, gold ring, confetti (v26.2, R127
 * AC8, design §83.6). Plain CSS. It can be closed at any moment; "Reduce motion" shows the last picture. Closes with true for "Use it".
 */
@Component({
  selector: 'app-goal-party',
  standalone: false,
  templateUrl: './goal-party.html',
  styleUrl: './goal-party.scss',
})
export class GoalParty {
  protected readonly goal = inject<SavingsGoal>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<GoalParty, boolean>>(MatDialogRef);
  protected readonly full = this.goal.cheer === 'full';
  /** Exact at half and full; in between what it is now. */
  protected readonly pct = this.full ? 100 : Math.floor((this.goal.saved / this.goal.target) * 100);
  protected readonly confetti = this.full ? CONFETTI : [];

  static open(dialog: MatDialog, goal: SavingsGoal): Observable<boolean | undefined> {
    return dialog
      .open<GoalParty, SavingsGoal, boolean>(GoalParty, {
        data: goal,
        width: '100vw',
        maxWidth: '100vw',
        height: '100dvh',
        panelClass: 'full-screen-dialog',
        enterAnimationDuration: '0ms',
        ariaLabelledBy: 'party-title',
        autoFocus: 'button',
      })
      .afterClosed();
  }
}
