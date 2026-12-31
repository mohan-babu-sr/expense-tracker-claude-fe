import { CommonModule } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatBadgeModule } from '@angular/material/badge';
import { MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatCardModule } from '@angular/material/card';
import { OverlayModule } from '@angular/cdk/overlay';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterModule } from '@angular/router';

import { InrCurrencyPipe } from './pipes/inr-currency.pipe';
import { PaymentMethodLabelPipe } from './pipes/payment-method-label.pipe';
import { BalancePipe, LeftAmountPipe } from './pipes/balance.pipe';
import { DaysLeftPipe } from './pipes/days-left.pipe';
import { PageHeader } from './components/page-header/page-header';
import { NotificationBell } from './components/notification-bell/notification-bell';
import { LegalLinks } from './components/legal-links/legal-links';
import { EmptyState } from './components/empty-state/empty-state';
import { LoadError } from './components/load-error/load-error';
import { ConfirmDialog } from './components/confirm-dialog/confirm-dialog';
import { ConfirmIdentity } from './components/confirm-identity/confirm-identity';
import { DeleteAccountSheet } from './components/delete-account-sheet/delete-account-sheet';
import { CategoryChip } from './components/category-chip/category-chip';
import { MonthPicker } from './components/month-picker/month-picker';
import { BudgetProgress } from './components/budget-progress/budget-progress';
import { ExpenseListItem } from './components/expense-list-item/expense-list-item';
import { ExpenseFormComponent } from './components/expense-form/expense-form';
import { CategoryGrid } from './components/category-picker/category-grid';
import { CategoryPickerSheet } from './components/category-picker/category-picker.service';
import { LabelField } from './components/label-picker/label-field';
import { LabelForm } from './components/label-form/label-form';
import { LabelPicker } from './components/label-picker/label-picker';
import { AmountPad } from './components/amount-pad/amount-pad';
import { ChoiceTiles } from './components/choice-tiles/choice-tiles';
import { DatePanel } from './components/date-panel/date-panel';
import { FormRow } from './components/form/form-row';
import { FormSwitch } from './components/form/form-switch';
import { FormTextRow } from './components/form/form-text-row';
import { FormAmount } from './components/form/form-amount';
import { FormPage } from './components/form/form-page';
import { FormSheet } from './components/form/form-sheet';
import { FormChip } from './components/form/form-chip';
import { FormNote } from './components/form/form-note';
import { CategoryTiles } from './components/form/form-tiles';
import { FormInline } from './components/form/form-inline';
import { MonthTiles } from './components/form/month-tiles';
import { DayTiles } from './components/form/day-tiles';
import { SaveButton } from './components/form/save-button';
import { CardPicture } from './components/card-picture/card-picture';
import { CardPaymentSheet } from './components/card-payment-sheet/card-payment-sheet';
import { PaymentChoices } from './components/payment-choices/payment-choices';
import { RefundSheet } from './components/refund-sheet/refund-sheet';
import { RefundTag } from './components/refund-tag/refund-tag';
import { UnpaidCards } from './components/unpaid-cards/unpaid-cards';
import { ShopRow } from './components/expense-form/shop-row';
import { AboveKeyboardDirective } from './directives/above-keyboard.directive';
import { ExpenseFormDialog } from './components/expense-form-dialog/expense-form-dialog';
import { AddExpenseButton } from './components/add-expense-button/add-expense-button';
import { UpcomingItem } from './components/upcoming-item/upcoming-item';
import { SavingsPipe } from './pipes/savings.pipe';
import { SwipeActionsDirective } from './directives/swipe-actions.directive';
import { CountUpDirective } from './directives/count-up.directive';
import { LongPressDirective } from './directives/long-press.directive';
import { FormRedrawDirective } from './directives/form-redraw.directive';
import { BulkActionsBar } from './components/bulk-actions-bar/bulk-actions-bar';
import { PlanSummary } from './components/plan-summary/plan-summary';
import { SalaryDialog } from './components/salary-dialog/salary-dialog';
import { FirstRunSheet } from './components/first-run-sheet/first-run-sheet';
import { PinPromptDialog } from './components/pin-prompt-dialog/pin-prompt-dialog';
import { PasskeySetupDialog } from './components/passkey-setup-dialog/passkey-setup-dialog';
import { Skeleton } from './components/skeleton/skeleton';
import { Celebrate } from './components/celebrate/celebrate';
import { LimitChange } from './components/limit-change/limit-change';
import { MemberAvatar } from './components/member-avatar/member-avatar';
import { NotCountedChip } from './components/not-counted-chip/not-counted-chip';
import { SlideInDirective } from './directives/slide-in.directive';
import { SlidingPillDirective } from './directives/sliding-pill.directive';
import { SlimTitleDirective } from './directives/slim-title.directive';
import { TabBar } from './components/tab-bar/tab-bar';
import { CodeStep } from './components/code-step/code-step';
import { EmailDialog } from './components/email-dialog/email-dialog';
import { installSheetPullDown } from './utils/sheet-pull-down';
import { AppLogoModule } from './components/app-logo/app-logo-module';
import { PrivacyToggleModule } from '../core/layout/privacy-toggle/privacy-toggle-module';

/** Every Angular Material module the app uses (design §4). Features never import these directly. */
const MATERIAL_MODULES = [
  MatToolbarModule,
  MatSidenavModule,
  MatListModule,
  MatIconModule,
  MatButtonModule,
  MatCardModule,
  MatTableModule,
  MatPaginatorModule,
  MatSortModule,
  MatFormFieldModule,
  MatInputModule,
  MatSelectModule,
  MatAutocompleteModule,
  MatDatepickerModule,
  MatDialogModule,
  MatBottomSheetModule,
  MatSnackBarModule,
  MatCheckboxModule, // v14.3 (R58 AC1): select rows in the expense table
  OverlayModule, // v14.3 (R59 AC3): the table edit's confirm under the cell (cdkConnectedOverlay)
  A11yModule, // v18.0 (R85 AC5): cdkTrapFocus in the Expenses filter panel
  MatChipsModule,
  MatProgressBarModule,
  MatProgressSpinnerModule,
  MatMenuModule,
  DragDropModule, // v14.1: dashboard Customise rows (R51); lazy like the rest of SharedModule
  MatTooltipModule,
  MatDividerModule,
  MatBadgeModule,
  MatButtonToggleModule,
  MatSlideToggleModule, // Settings → Notifications (R28)
  MatRadioModule, // Settings → Safe to spend choices (R43 AC2, v12)
];

const ANGULAR_MODULES = [
  CommonModule,
  FormsModule,
  ReactiveFormsModule,
  RouterModule,
  AppLogoModule, // v16.0 (R65 AC4): <app-logo> — its own module so CoreModule can use it too
  PrivacyToggleModule, // v16.7 (R72 AC5): the eye on the phone's page-header title row
];

/** Reusable components + pipes (NFR6). Declared and exported here, used by every feature. */
const DECLARATIONS = [
  PageHeader,
  NotificationBell, // v17.9 (R84 AC2)
  EmptyState,
  LoadError,
  ConfirmDialog,
  ConfirmIdentity, // v17.7 (design §42.5): Face ID / PIN block of Delete, Export, Leave
  DeleteAccountSheet,
  CategoryChip,
  MonthPicker,
  BudgetProgress,
  ExpenseListItem,
  ExpenseFormComponent, // v14.2 (T192): the form itself, in ExpenseFormDialog
  ExpenseFormDialog,
  AddExpenseButton,
  InrCurrencyPipe,
  PaymentMethodLabelPipe,
  BalancePipe,
  LeftAmountPipe,
  DaysLeftPipe,
  UpcomingItem,
  SavingsPipe, // v4 (R19)
  PlanSummary, // v4 (R19 AC1–AC2): Plan page + dashboard card
  SalaryDialog, // v4 (R17): Plan page, dashboard banner, salary-first expense flow
  PinPromptDialog, // v6 (R22): re-enter the sign-in PIN (Plan salary privacy); v7 (R27): or fingerprint / Face ID
  PasskeySetupDialog, // v7 (R26 AC3, AC6): Settings and the offer after a PIN sign-in
  SwipeActionsDirective, // v10.1 (R35 AC2): swipe a phone row to edit / delete
  CountUpDirective, // v10.3 (R38 AC1): dashboard numbers count up
  LongPressDirective, // v14.3 (R58 AC1): long-press a phone row to select
  FormRedrawDirective, // v20.3 (R111 AC3): a form's change redraws its component (OnPush)
  BulkActionsBar, // v14.3 (R58 AC3)
  Skeleton, // v10.2 (R36 AC1): loading placeholders
  Celebrate, // v10.3 (R38 AC3): a short confetti burst
  LimitChange, // v19.0 (R98 AC6): "₹15,000 + ₹3,000 from Asha"
  MemberAvatar, // v11 (R41 AC1): initials in the member's colour
  SlimTitleDirective, // v24.1 (R120): the slim bar, the sliding tabs
  SlidingPillDirective,
  SlideInDirective,
  TabBar, // v14.4 (R60): Settings tabs
  CodeStep, // v15.0 (R61): 6-digit email code step
  EmailDialog, // v15.0 (R61 AC7–AC8): add / change the email for PIN reset
  NotCountedChip, // v12 (R42 AC5): "Not counted" marker on rows, categories and the picker
  CategoryGrid, // v14.2 (R54): category tiles — sheet / panel
  CategoryPickerSheet,
  LabelField, // v22.0 (R114)
  LabelPicker,
  LabelForm,
  AmountPad, // v14.2 (R53): the phone's number pad
  ChoiceTiles, // v23.0 (R115): the parts of the expense form
  DatePanel,
  FormRow, // v24.0 (R119): the parts of every form
  FormTextRow,
  FormSwitch, // v26.2
  FormAmount,
  FormPage,
  FormSheet,
  FormInline,
  CategoryTiles,
  FormChip,
  FormNote,
  MonthTiles,
  DayTiles,
  SaveButton,
  CardPicture, // v26.0 (R122)
  CardPaymentSheet,
  PaymentChoices,
  RefundSheet, // v26.0 (R123)
  RefundTag,
  UnpaidCards,
  ShopRow,
  AboveKeyboardDirective,
  FirstRunSheet, // v16.2 (R67 AC1): Home once after creating a group; v16.9 (R74 AC12): Settings › Help & about
  LegalLinks, // v17.3 (R78 AC2–AC3): Terms · Privacy · Contact — guest pages + Settings
];

/**
 * SharedModule — the ONLY module feature modules import for UI (CLAUDE.md, design §4, NFR6).
 * Re-exports Angular + Material modules so a feature needs a single import, and declares the
 * reusable components / pipes. No providers here: services live in core/ (providedIn: 'root'),
 * otherwise every lazy module importing SharedModule would get its own service instance.
 */
@NgModule({
  declarations: DECLARATIONS,
  imports: [...ANGULAR_MODULES, ...MATERIAL_MODULES],
  exports: [...ANGULAR_MODULES, ...MATERIAL_MODULES, ...DECLARATIONS],
})
export class SharedModule {
  constructor() {
    installSheetPullDown();
  }
}
