import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';
import { RichTextModule } from '../../shared/rich-text/rich-text-module';

import { PlanRoutingModule } from './plan-routing-module';
import { PlanPage } from './plan-page/plan-page';
import { MonthTab } from './month-tab/month-tab';
import { RegularItemsTab } from './regular-items-tab/regular-items-tab';
import { SavingsTab } from './savings-tab/savings-tab';
import { RegularEntryDialog } from './regular-entry-dialog/regular-entry-dialog';
import { RegularItemDialog } from './regular-item-dialog/regular-item-dialog';
import { WithdrawalDialog } from './withdrawal-dialog/withdrawal-dialog';
import { ExtraIncomeDialog } from './extra-income-dialog/extra-income-dialog';
import { GoalCard } from './goal-card/goal-card';
import { GoalDialog } from './goal-dialog/goal-dialog';
import { NotesTab } from './notes-tab/notes-tab';
import { NoteConflictDialog } from './note-conflict-dialog/note-conflict-dialog';

/** Lazy-loaded Plan feature (R17–R19, design §12.5). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [
    PlanPage,
    MonthTab,
    RegularItemsTab,
    SavingsTab,
    RegularEntryDialog,
    RegularItemDialog,
    WithdrawalDialog,
    ExtraIncomeDialog,
    GoalCard,
    GoalDialog,
    NotesTab, // v13 (R44)
    NoteConflictDialog,
  ],
  // RichTextModule: the Notes tab's editor (R44) — its own module so Tiptap stays in this lazy chunk (design §22.4).
  imports: [SharedModule, RichTextModule, PlanRoutingModule],
})
export class PlanModule {}
