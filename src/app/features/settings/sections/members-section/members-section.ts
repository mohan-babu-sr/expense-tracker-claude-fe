import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { filter, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { GroupService } from '../../../../core/services/group.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { GroupMember } from '../../../../shared/models';
import { NotCountedSheet, notCountedValue } from '../../not-counted-sheet/not-counted-sheet';

/**
 * Settings › Members & invites (R74 AC7–AC8; design §34.8; board "NewMembers") — active members only (the shell hides
 * it otherwise). The invite card once; Waiting to join (Approve / Reject, R13 AC2 — any active member); members in
 * their colours with "(you)" and an Owner / Member pill. Numbers: the server sends other people's masked to a member.
 * Group settings: the name (read-only for now) and the Not-counted category (sheet / dialog, owner changes it).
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
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  private readonly groupService = inject(GroupService);
  private readonly notification = inject(NotificationService);

  protected readonly userMe = this.auth.userMe;
  protected readonly group = this.groupService.group;
  protected readonly isOwner = this.auth.isOwner;
  /** Join request being approved / rejected (disables its buttons). */
  protected readonly busyId = signal<string | null>(null);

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
      message: `${member.name}'s account (+91 ${member.mobile}) will be removed. They can register again later.`,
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

  // ---- Not-counted category (R74 AC8; R42 / R43 AC1) ----
  private readonly categories = toSignal(inject(CategoryService).getAll(), { initialValue: [] });
  protected readonly notCountedValue = computed(() =>
    notCountedValue(this.groupService.excludeNotCounted(), this.groupService.notCountedCategoryId(), this.categories()),
  );

  protected openNotCounted(): void {
    NotCountedSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }
}
