import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs';
import { AdminService } from '../../../core/services/admin.service';
import { AdminBadgeService } from '../../../core/services/admin-badge.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { AdminFeedback } from '../../../shared/models';

/** Same page size as the server (§42.4): a full page means there may be more. */
const PAGE = 50;
/** POST /feedback/read takes at most 50 ids a call. */
const READ_CHUNK = 50;

/** The kind chip: icon + word (NFR5 — never colour alone). */
const KIND: Record<AdminFeedback['kind'], { label: string; icon: string }> = {
  idea: { label: 'Idea', icon: 'lightbulb' },
  bug: { label: 'Bug', icon: 'bug_report' },
  other: { label: 'Other', icon: 'chat' },
};

/**
 * v17.7 (R82 AC8, design §42.9): Admin › Feedback — what people sent with Send feedback, newest first.
 *
 * Cards, not a table: the messages are long. v17.9 (R84 AC8, design §44.6): a card stays unread (accent edge + "New")
 * until it is tapped, its Mark read is pressed, or Mark all read — leaving the page marks nothing. The tab's badge
 * follows every answer (AdminService → AdminBadgeService).
 */
@Component({
  selector: 'app-admin-feedback-page',
  standalone: false,
  templateUrl: './admin-feedback-page.html',
  styleUrl: './admin-feedback-page.scss',
})
export class AdminFeedbackPage {
  private readonly admin = inject(AdminService);
  private readonly badge = inject(AdminBadgeService);
  private readonly dialog = inject(MatDialog);
  private readonly notify = inject(NotificationService);

  protected readonly kinds = KIND;
  protected readonly items = signal<AdminFeedback[]>([]);
  protected readonly loaded = signal(false);
  protected readonly more = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly unreadShown = computed(() => this.items().filter((f) => !f.readAt).length);

  constructor() {
    this.load();
  }

  protected loadMore(): void {
    const last = this.items().at(-1);
    if (!last || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.load(last.id);
  }

  /** Tapped, or its Mark read button. */
  protected markRead(item: AdminFeedback): void {
    if (!item.readAt) this.send([item.id]);
  }

  /** Every unread card on screen. */
  protected markAllRead(): void {
    this.send(this.items().filter((f) => !f.readAt).map((f) => f.id));
  }

  protected remove(item: AdminFeedback): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this feedback?',
      message: `${KIND[item.kind].label} from ${item.userName}. It can't be brought back.`,
    })
      .pipe(filter(Boolean))
      .subscribe(() =>
        this.admin.deleteFeedback(item.id).subscribe(() => {
          this.items.update((list) => list.filter((f) => f.id !== item.id));
          if (!item.readAt) this.badge.setFeedback(Math.max(0, this.badge.feedbackUnread() - 1));
          this.notify.success('Feedback deleted');
        }),
      );
  }

  private load(before?: string): void {
    this.admin.listFeedback(before).subscribe({
      next: (page) => {
        this.items.update((list) => (before ? [...list, ...page.items] : page.items));
        this.more.set(page.items.length === PAGE);
        this.loaded.set(true);
        this.loadingMore.set(false);
      },
      error: () => {
        this.loaded.set(true); // snackbar shown by the interceptor
        this.loadingMore.set(false);
      },
    });
  }

  /** The edges go at once, the badge takes the server's count (chunks of 50, the server's limit). */
  private send(ids: string[]): void {
    const now = new Date().toISOString();
    this.items.update((list) => list.map((f) => (ids.includes(f.id) ? { ...f, readAt: now } : f)));
    for (let i = 0; i < ids.length; i += READ_CHUNK) {
      this.admin.markFeedbackRead(ids.slice(i, i + READ_CHUNK)).subscribe();
    }
  }
}
