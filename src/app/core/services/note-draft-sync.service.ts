import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject } from '@angular/core';
import { NoteScope } from '../../shared/models';
import { listNoteDrafts, readNoteDraft, removeNoteDraft } from '../../shared/utils/note-drafts';
import { AuthService } from './auth.service';
import { NoteService } from './note.service';

/**
 * Sends unsaved month-note drafts left on this device (R44 AC5 v13.2, design §22.5) — without the user having to
 * reopen that month: when a user becomes signed in (app start), when the device is back online, and when the Notes
 * tab hands one over after switching away mid-save.
 *
 * The Notes tab owns the note it shows (`active`) and the notes it is saving (`busy`); those are skipped, so two
 * saves of the same note never race. A 409 leaves the draft alone: the next visit to that note shows the conflict
 * dialog (R44 AC6). Offline / other errors also leave it for the next try. Created at start-up (app-module).
 */
@Injectable({ providedIn: 'root' })
export class NoteDraftSync {
  private readonly auth = inject(AuthService);
  private readonly notes = inject(NoteService);

  /** Draft key of the note open in the Notes tab (null when the tab is closed). */
  active: string | null = null;
  /** Draft keys with a save in flight (from the tab or from here). */
  private readonly busy = new Set<string>();

  constructor() {
    // Signed in (start-up, or after signing in) → send what is left from earlier.
    effect(() => {
      if (this.auth.userMe()?.user.groupId) queueMicrotask(() => this.sync());
    });
    inject(DOCUMENT).defaultView?.addEventListener('online', () => this.sync());
  }

  markBusy(key: string): void {
    this.busy.add(key);
  }

  markIdle(key: string): void {
    this.busy.delete(key);
  }

  sync(): void {
    const me = this.auth.userMe()?.user;
    if (!me?.groupId || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    for (const { key, month, scope, draft } of listNoteDrafts(me.id, me.groupId)) {
      if (key === this.active || this.busy.has(key)) continue;
      this.busy.add(key);
      this.notes.save(month, scope as NoteScope, draft.html, draft.base).subscribe({
        next: () => {
          this.busy.delete(key);
          if (readNoteDraft(key)?.html === draft.html) removeNoteDraft(key); // unless it changed meanwhile
        },
        error: () => this.busy.delete(key), // kept → next visit / next sync
      });
    }
  }
}
