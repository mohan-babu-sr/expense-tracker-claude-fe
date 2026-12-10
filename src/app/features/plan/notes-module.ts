import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';
import { RichTextModule } from '../../shared/rich-text/rich-text-module';
import { NoteConflictDialog } from './note-conflict-dialog/note-conflict-dialog';
import { NotesTab } from './notes-tab/notes-tab';

/**
 * Plan → Notes (R44), in its OWN lazy chunk (v13.5, ARCH-PLAN-002, design §24.3): PlanPage loads this file with a
 * dynamic import() only when the Notes view opens, so the Tiptap editor (most of the old Plan chunk) no longer
 * slows down Month / Regular / Savings. UI from SharedModule only (CLAUDE.md); RichTextModule is the editor.
 */
@NgModule({
  declarations: [NotesTab, NoteConflictDialog],
  imports: [SharedModule, RichTextModule],
})
export class NotesModule {
  /** The component PlanPage renders (ngComponentOutlet). */
  static readonly entry = NotesTab;
}
