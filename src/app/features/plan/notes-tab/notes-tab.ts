import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, filter } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { NoteDraftSync } from '../../../core/services/note-draft-sync.service';
import { NoteService } from '../../../core/services/note.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { MonthNote, NoteConflict, NoteScope } from '../../../shared/models';
import { RichTextEditor } from '../../../shared/rich-text/rich-text-editor/rich-text-editor';
import { addMonths, currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { noteDraftKey, readNoteDraft, removeNoteDraft, writeNoteDraft } from '../../../shared/utils/note-drafts';
import { NoteConflictDialog } from '../note-conflict-dialog/note-conflict-dialog';

type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'offline' | 'error' | 'conflict' | 'loadError';

/** R44 AC5: autosave this long after the last keystroke. */
const AUTOSAVE_MS = 1500;
const shortMonth = (m: string) => monthLabel(m, 'short');

/**
 * Plan → Notes (R44, design §22.5): one long sheet per month, shared with the group or private to me.
 *
 * Saving, in short:
 *  - an edit marks the sheet dirty; 1.5 s after the last one it saves (one request at a time — edits made during a
 *    save trigger one more save when it returns);
 *  - every save first writes a draft to this device and removes it on success (shared/utils/note-drafts.ts), so
 *    offline / leaving / closing never loses text: the next visit restores it;
 *  - the server only saves when its version still matches ours; otherwise 409 → the conflict dialog (R44 AC6);
 *  - switching month or Shared/Private, leaving the tab and hiding the page all flush a pending save first; if a
 *    save is still on its way, the newer text goes straight to that note's draft (v13.2 — it used to be dropped)
 *    and NoteDraftSync sends it once the running save is back;
 * `gen` counts loads: a save that returns after the user moved on only updates that note's draft, never the
 * sheet now on screen.
 */
@Component({
  selector: 'app-notes-tab',
  standalone: false,
  templateUrl: './notes-tab.html',
  styleUrl: './notes-tab.scss',
})
export class NotesTab {
  private readonly notes = inject(NoteService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly drafts = inject(NoteDraftSync);
  private readonly editor = viewChild.required(RichTextEditor);

  protected readonly maxMonth = addMonths(currentMonth(), 12);
  /** R44 AC1 v13.2: notes start at the group's plan start month (the server refuses earlier saves). */
  protected readonly minMonth = computed(() => this.auth.userMe()?.group?.planStartMonth ?? null);
  /** What the picker / toggle show; `month` / `scope` = the note actually loaded. */
  protected readonly pickerMonth = signal(currentMonth());
  protected readonly month = signal(currentMonth());
  protected readonly scope = signal<NoteScope>('shared');

  protected readonly note = signal<MonthNote | null>(null);
  protected readonly loading = signal(true);
  protected readonly status = signal<SaveStatus>('idle');
  protected readonly errorText = signal('');
  protected readonly empty = signal(true);

  protected readonly previousLabel = computed(() => shortMonth(addMonths(this.month(), -1)));
  protected readonly canCopy = computed(() => !this.loading() && this.empty() && !!this.note()?.previousHasText);
  protected readonly isPrivate = computed(() => this.scope() === 'private');

  /** Server version our edits are based on. */
  private version = 0;
  private dirty = false;
  private saving = false;
  private gen = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private loadSub?: Subscription;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.load();

    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.reloadIfClean(false));

    // Browser events: page hidden → save now; visible again → pick up others' changes; back online → retry.
    const onVisibility = () => (document.visibilityState === 'hidden' ? this.flush() : this.reloadIfClean(true));
    const onOnline = () => {
      if (this.status() === 'offline') this.save();
    };
    const onPageHide = () => this.flush();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (this.dirty || this.saving) e.preventDefault(); // the browser asks "Leave site?"
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    destroyRef.onDestroy(() => {
      this.flush(); // leaving the tab / page: the request still completes after this component is gone
      this.drafts.active = null;
      clearTimeout(this.timer);
      this.loadSub?.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    });
  }

  // ---- switching -------------------------------------------------------------------------------------------

  protected changeMonth(month: string): void {
    this.pickerMonth.set(month);
    if (month === this.month()) return;
    this.flush();
    this.month.set(month);
    this.load();
  }

  protected changeScope(scope: NoteScope): void {
    if (scope === this.scope()) return;
    this.flush();
    this.scope.set(scope);
    this.load();
  }

  // ---- loading ---------------------------------------------------------------------------------------------

  private load(): void {
    const gen = ++this.gen;
    this.drafts.active = this.draftKey(); // the background sync leaves this note to us
    clearTimeout(this.timer);
    this.dirty = false;
    this.loading.set(true);
    this.status.set('idle');
    this.loadSub?.unsubscribe();
    this.loadSub = this.notes.get(this.month(), this.scope()).subscribe({
      next: (n) => {
        if (gen !== this.gen) return;
        this.loading.set(false);
        this.show(n);
        this.restoreDraft(n);
      },
      error: () => {
        if (gen !== this.gen) return;
        this.loading.set(false);
        this.note.set(null);
        // v13.3 (UX-PLAN-002): never leave the previous note (maybe the private one) on the sheet — empty it and keep
        // it locked until Try again loads this one.
        this.editor().setContent('');
        this.empty.set(true);
        this.status.set('loadError');
      },
    });
  }

  /** Put the server's note on the sheet. */
  private show(n: MonthNote): void {
    this.note.set(n);
    this.version = n.version;
    this.dirty = false;
    this.editor().setContent(n.html);
    this.empty.set(this.editor().isEmpty());
  }

  /** A draft left from an unfinished save (offline, page closed…) — R44 AC5. */
  private restoreDraft(n: MonthNote): void {
    const key = this.draftKey();
    const draft = key ? readNoteDraft(key) : null;
    if (!key || !draft) return;
    if (draft.html === n.html) {
      removeNoteDraft(key); // it did reach the server
      return;
    }
    this.editor().setContent(draft.html);
    this.empty.set(this.editor().isEmpty());
    this.dirty = true;
    if (draft.base === n.version) {
      this.status.set('dirty');
      this.save(); // nobody changed it meanwhile → just send it
    } else {
      this.resolveConflict(n); // it changed on the server meanwhile → let the user choose
    }
  }

  /** Visible again / pull to refresh: reload — only when nothing local would be overwritten. */
  private reloadIfClean(quiet: boolean): void {
    if (this.loading() || this.dirty || this.saving || this.status() === 'conflict') return;
    const gen = this.gen;
    this.notes.get(this.month(), this.scope(), quiet).subscribe({
      next: (n) => {
        if (gen !== this.gen || this.dirty || this.saving) return;
        if (n.version !== this.version) this.show(n);
        else this.note.set(n); // same text; previousHasText etc. may have changed
      },
      error: () => undefined, // quiet: keep what is on screen
    });
  }

  // ---- saving ----------------------------------------------------------------------------------------------

  protected onEdit(): void {
    if (this.loading() || this.status() === 'loadError') return;
    this.dirty = true;
    this.empty.set(this.editor().isEmpty());
    if (this.status() !== 'conflict') this.status.set('dirty');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), AUTOSAVE_MS);
  }

  /** Save now if there is anything unsaved (switching, leaving, page hidden). */
  private flush(): void {
    clearTimeout(this.timer);
    if (!this.dirty || this.status() === 'conflict') return;
    if (this.saving) this.keepAsDraft();
    else this.save();
  }

  /**
   * A save is still on its way and the user moves on (or the page goes away): the text typed since then would be
   * lost — keep it as this note's draft, based on the same version as the running save (design §22.5 v13.2).
   */
  private keepAsDraft(): void {
    const key = this.draftKey();
    if (key) writeNoteDraft(key, { html: this.editor().getHTML(), base: this.version });
  }

  protected save(): void {
    clearTimeout(this.timer);
    if (!this.dirty || this.saving || this.loading()) return;
    const key = this.draftKey();
    const html = this.editor().getHTML();
    const base = this.version;
    const { month, scope, gen } = { month: this.month(), scope: this.scope(), gen: this.gen };
    if (key) {
      writeNoteDraft(key, { html, base });
      this.drafts.markBusy(key);
    }

    this.saving = true;
    this.dirty = false;
    this.status.set('saving');
    this.notes.save(month, scope, html, base).subscribe({
      next: (n) => {
        this.saving = false;
        if (key) {
          this.drafts.markIdle(key);
          const draft = readNoteDraft(key);
          if (draft?.html === html) removeNoteDraft(key);
          // Newer text kept while this save was on its way: it builds on the version we just saved, not a conflict.
          else if (draft && draft.base === base) writeNoteDraft(key, { html: draft.html, base: n.version });
        }
        if (gen !== this.gen) {
          this.drafts.sync(); // user moved on → send that newer text in the background
          return;
        }
        this.version = n.version;
        this.note.set({ ...n, previousHasText: this.note()?.previousHasText });
        if (this.dirty) this.save(); // typed while saving → send the newer text
        else this.status.set('saved');
      },
      error: (err: HttpErrorResponse) => {
        this.saving = false;
        if (key) this.drafts.markIdle(key);
        if (gen !== this.gen) return; // the draft stays → restored / resolved on the next visit
        this.dirty = true;
        if (err.status === 409 && (err.error as NoteConflict)?.note) {
          this.resolveConflict((err.error as NoteConflict).note);
        } else if (err.status === 0 || !navigator.onLine) {
          // Offline: 0 from the browser — or 504 from the installed app's service worker, hence navigator.onLine.
          this.status.set('offline');
        } else {
          this.status.set('error');
          this.errorText.set(errorMessage(err));
          // 502–504: the free server is waking up (design §8.5) → try once more by itself.
          if (err.status >= 502 && err.status <= 504) this.timer = setTimeout(() => this.save(), 5000);
        }
      },
    });
  }

  /** R44 AC6: someone else saved first. Theirs → show it; mine → save again on top of their version. */
  private resolveConflict(theirs: MonthNote): void {
    this.status.set('conflict');
    const gen = this.gen;
    NoteConflictDialog.open(this.dialog, theirs).subscribe((choice) => {
      if (gen !== this.gen) return;
      if (choice === 'theirs') {
        const key = this.draftKey();
        if (key) removeNoteDraft(key);
        this.show({ ...theirs, previousHasText: this.note()?.previousHasText });
        this.status.set('idle');
      } else {
        this.version = theirs.version;
        this.note.set({ ...theirs, previousHasText: this.note()?.previousHasText });
        this.dirty = true;
        this.status.set('dirty');
        this.save();
      }
    });
  }

  // ---- actions ---------------------------------------------------------------------------------------------

  /** R44 AC7: fill the empty sheet with last month's note of the same kind. */
  protected copyPrevious(): void {
    const gen = this.gen;
    this.notes.get(addMonths(this.month(), -1), this.scope()).subscribe((prev) => {
      if (gen !== this.gen || !this.editor().isEmpty()) return;
      this.editor().setContent(prev.html);
      this.onEdit();
      this.editor().focus();
    });
  }

  /** R44 AC8. */
  protected clear(): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Clear this note?',
      message: this.isPrivate()
        ? 'Everything on your private note for this month will be removed.'
        : 'Everything on the shared note for this month will be removed — for everyone in the group.',
      confirmText: 'Clear',
    })
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.editor().setContent('');
        this.onEdit();
        this.save();
      });
  }

  protected retry(): void {
    if (this.note() === null && !this.loading()) this.load();
    else this.save();
  }

  private draftKey(): string | null {
    const me = this.auth.userMe()?.user;
    return me?.groupId ? noteDraftKey(me.id, me.groupId, this.month(), this.scope()) : null;
  }
}
