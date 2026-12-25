import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, catchError, filter, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { GroupService } from '../../../../core/services/group.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { RefreshService } from '../../../../core/services/refresh.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DeletePreview, GroupMember } from '../../../../shared/models';
import { GroupCodeSheet } from '../../group-code-sheet/group-code-sheet';
import { GroupNameSheet } from '../../group-name-sheet/group-name-sheet';
import { LeaveGroupSheet } from '../../leave-group-sheet/leave-group-sheet';
import { MemberSheet } from '../../member-sheet/member-sheet';
import { NotCountedSheet, notCountedValue } from '../../not-counted-sheet/not-counted-sheet';
import { ResponsiveDialogService } from '../../../../core/services/responsive-dialog.service';

/**
 * Settings › Members & invites (R74 AC7–AC8; design §34.8; board "NewMembers") — active members only (the shell hides
 * it otherwise). The invite card once; Waiting to join (Approve / Reject, R13 AC2 — any active member); members in
 * their colours with "(you)" and an Owner / Member pill. Numbers: the server sends other people's masked to a member.
 * Group settings: the name and the Not-counted category (sheet / dialog, owner changes them).
 * v17.6 (R81 AC1–AC5, AC9, design §41.6): the owner's New code, member sheet (Make owner / Remove, each confirmed) and
 * Group name; Leave group last for everyone, its subtitle from the leave preview.
 */
@Component({
  selector: 'app-members-section',
  standalone: false,
  templateUrl: './members-section.html',
  styleUrls: ['../../settings-list.scss', './members-section.scss'],
})
export class MembersSection {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly groupService = inject(GroupService);
  private readonly notification = inject(NotificationService);

  protected readonly userMe = this.auth.userMe;
  protected readonly group = this.groupService.group;
  protected readonly isOwner = this.auth.isOwner;
  /** Join request being approved / rejected (disables its buttons). */
  protected readonly busyId = signal<string | null>(null);

  constructor() {
    // v19.2 (R100 AC5): "wants to join" tapped while this page is open.
    inject(RefreshService)
      .refresh$.pipe(
        takeUntilDestroyed(),
        switchMap(() => this.groupService.refresh().pipe(catchError(() => EMPTY))),
      )
      .subscribe();
  }

  // ---- Invite (R13 AC7; v16.7 R72 AC4) ----
  protected copyCode(code: string): void {
    // Clipboard API needs https or localhost; on plain-http LAN testing it is missing → say so.
    if (!navigator.clipboard) {
      this.notification.error(`Copy not available here — the code is ${code}`);
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => this.notification.success('Group code copied'),
      () => this.notification.error(`Couldn't copy — the code is ${code}`),
    );
  }

  /** The phone's share sheet (WhatsApp, Messages…); where there is none, copy the code instead. */
  protected shareInvite(code: string, groupName: string): void {
    if (typeof navigator.share !== 'function') {
      this.copyCode(code);
      return;
    }
    navigator
      .share({ title: 'Join ' + groupName, text: `Join "${groupName}" on ExpenseTracker — use the group code ${code} when you create your account.` })
      .catch(() => undefined); // closing the share sheet is not an error
  }

  // ---- Join requests (R13 AC2) ----
  protected approve(member: GroupMember): void {
    this.busyId.set(member.id);
    this.groupService.approve(member.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.notification.success(`${member.name} can now see the group's expenses`);
      },
      error: () => this.busyId.set(null),
    });
  }

  protected reject(member: GroupMember): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Reject join request?',
      message: `${member.name} (+91 ${member.mobile}): the request is removed. They can ask again.`,
      confirmText: 'Reject',
      destructive: true,
    })
      .pipe(filter(Boolean), tap(() => this.busyId.set(member.id)), switchMap(() => this.groupService.reject(member.id)))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.notification.success('Request rejected');
        },
        error: () => this.busyId.set(null),
      });
  }

  // ---- v17.6 owner tools (R81 AC1–AC4) ----

  protected openNewCode(): void {
    GroupCodeSheet.open(this.popups);
  }

  protected openGroupName(): void {
    GroupNameSheet.open(this.popups);
  }

  protected openMember(member: GroupMember): void {
    MemberSheet.open(this.popups, member).subscribe((action) => {
      if (action === 'make-owner') this.makeOwner(member);
      else if (action === 'remove') this.remove(member);
    });
  }

  private makeOwner(member: GroupMember): void {
    ConfirmDialog.open(this.dialog, {
      title: `Make ${member.name} the owner?`,
      message: `You become a member. ${member.name} can then change the group's settings and members.`,
      confirmText: 'Make owner',
      destructive: false,
      icon: 'admin_panel_settings',
    })
      .pipe(filter(Boolean), switchMap(() => this.groupService.makeOwner(member.id)))
      .subscribe(() => this.notification.success(`${member.name} is now the owner`));
  }

  private remove(member: GroupMember): void {
    const groupName = this.group()?.name ?? 'the group';
    ConfirmDialog.open(this.dialog, {
      title: `Remove ${member.name} from ${groupName}?`,
      message:
        `Their expenses and salaries stay in the group under their name; their private notes are deleted. ` +
        `${member.name} can join another group or create one.`,
      confirmText: 'Remove',
      icon: 'person_remove',
    })
      .pipe(filter(Boolean), switchMap(() => this.groupService.removeMember(member.id)))
      .subscribe(() => this.notification.success(`${member.name} is no longer in ${groupName}`));
  }

  // ---- Leave group (R81 AC5): the row's subtitle says what will happen, from the same plan as the sheet ----
  private readonly leavePreview = signal<DeletePreview | null>(null);
  protected readonly leaveLine = computed(() => {
    const p = this.leavePreview();
    if (!p) return null;
    if (p.lastMember) return 'Deletes the group and everything in it';
    if (p.nextOwner) return `${p.nextOwner.name} becomes the owner`;
    return 'What you entered stays in the group';
  });
  /** Re-read when the members or my role change (someone left, a hand-over…). */
  private readonly previewKey = computed(() => `${this.isOwner()}|${this.group()?.members.map((m) => m.id).join(',') ?? ''}`);
  private readonly loadLeavePreview = effect(() => {
    this.previewKey();
    if (!untracked(this.group)) return; // no group (just left): nothing to preview
    untracked(() => this.auth.leavePreview().subscribe({ next: (p) => this.leavePreview.set(p), error: () => undefined }));
  });

  protected openLeave(): void {
    LeaveGroupSheet.open(this.popups);
  }

  // ---- Not-counted category (R74 AC8; R42 / R43 AC1) ----
  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  protected readonly notCountedValue = computed(() =>
    notCountedValue(this.groupService.excludeNotCounted(), this.groupService.notCountedCategoryId(), this.categories()),
  );

  protected openNotCounted(): void {
    NotCountedSheet.open(this.popups);
  }
}
