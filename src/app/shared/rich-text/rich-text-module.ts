import { NgModule } from '@angular/core';
import { SharedModule } from '../shared-module';
import { FormatSheet } from './format-sheet/format-sheet';
import { LinkDialog } from './link-dialog/link-dialog';
import { RichTextEditor } from './rich-text-editor/rich-text-editor';

/**
 * The notepad editor (R44, design §22.4) — kept OUT of SharedModule on purpose. SharedModule is imported by every
 * feature, so Tiptap (~100 kB) would be downloaded with every page. Import this module only where a notepad is
 * shown (today: PlanModule), and the editor stays in that lazy chunk. It lives in shared/ because it is reusable.
 */
@NgModule({
  declarations: [RichTextEditor, LinkDialog, FormatSheet], // FormatSheet: v13.1 phone More panel
  imports: [SharedModule],
  exports: [RichTextEditor],
})
export class RichTextModule {}
