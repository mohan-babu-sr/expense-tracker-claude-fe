/** Month notes (R44, design §22.2). `shared` = the group's note; `private` = only the signed-in member's. */
export type NoteScope = 'shared' | 'private';

/** GET / PUT /api/plan/notes/:month?scope= — `version: 0` + empty `html` = no note yet. */
export interface MonthNote {
  month: string;
  scope: NoteScope;
  /** Sanitized HTML from the server. Only ever loaded into the editor (Tiptap), never into innerHTML. */
  html: string;
  version: number;
  updatedBy: { id: string; name: string } | null;
  updatedAt: string | null;
  /** GET only: last month's note of the same kind has text (R44 AC7, "Copy from …"). */
  previousHasText?: boolean;
}

/** 409 body of a refused save (R44 AC6). */
export interface NoteConflict {
  code: 'NOTE_CONFLICT';
  message: string;
  note: MonthNote;
}
