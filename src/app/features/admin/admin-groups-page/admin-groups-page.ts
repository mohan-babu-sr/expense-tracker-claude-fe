import { Component, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, switchMap, tap } from 'rxjs';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { AdminGroup } from '../../../shared/models';
import { AdminGroupDialog } from '../admin-group-dialog/admin-group-dialog';

/**
 * Admin → Groups (R13 AC6): name, code, member + pending counts; create a group.
 * "Users" opens the users page filtered to that group. v18.4 (R91 AC3): a group without active members can be deleted.
 */
@Component({
  selector: 'app-admin-groups-page',
  standalone: false,
  templateUrl: './admin-groups-page.html',
  styleUrl: './admin-groups-page.scss',
})
export class AdminGroupsPage {
  private readonly admin = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);

  protected readonly groups = signal<AdminGroup[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected openDialog(): void {
    this.dialog
      .open<AdminGroupDialog, void, AdminGroup>(AdminGroupDialog, {
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
  }

  protected deleteGroup(group: AdminGroup): void {
    const count = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
    const also = [
      ...count(group.disabledCount ?? 0, 'disabled account', 'disabled accounts'),
      ...count(group.pendingCount, 'waiting request', 'waiting requests'),
    ].join(' and ');
    ConfirmDialog.open(this.dialog, {
      title: `Delete ${group.name}?`,
      message: `Nobody uses this group any more. Everything in it is deleted for good: expenses, plan, budgets, categories, notes${also ? `, and ${also}` : ''}.`,
      confirmText: 'Delete',
    })
      .pipe(
        filter(Boolean),
        tap(() => this.busyId.set(group.id)),
        switchMap(() => this.admin.deleteGroup(group.id)),
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.notification.success(`${group.name} deleted`);
          this.load();
        },
        error: () => {
          this.busyId.set(null); // the interceptor said why, e.g. someone joined meanwhile
          this.load();
        },
      });
  }

  private load(): void {
    this.admin.listGroups().subscribe({
      next: (list) => {
        this.groups.set(list);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true), // snackbar shown by the interceptor
    });
  }
}
