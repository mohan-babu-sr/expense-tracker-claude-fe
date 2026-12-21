import { Component, DestroyRef, inject, signal } from '@angular/core';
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
 * Cards, not a table: the messages are long. Unread cards keep their accent edge while the admin is on the page, so
 * they can see what is new; the shown unread ids are marked read when the page is left (or with Mark all read). The
 * tab's badge follows every answer (AdminService → AdminBadgeService).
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
  /** Unread ids already sent to /read — the cards still show their edge until the page is left. */
  private readonly sentRead = new Set<string>();
  protected readonly unreadShown = signal(0);

  constructor() {
    this.load();
    // Leaving the page = "I've seen them" (R82 AC8). HttpClient calls are not cancelled by the page going away.
    inject(DestroyRef).onDestroy(() => this.markShownRead());
  }

  protected loadMore(): void {
    const last = this.items().at(-1);
    if (!last || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.load(last.id);
  }

  /** Marks what is on screen read now; the edges go, the badge follows. */
  protected markAllRead(): void {
    const ids = this.markShownRead();
    if (!ids.length) return;
    const now = new Date().toISOString();
    this.items.update((list) => list.map((f) => (ids.includes(f.id) ? { ...f, readAt: now } : f)));
    this.countUnread();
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
          if (!item.readAt && !this.sentRead.has(item.id)) this.badge.setFeedback(Math.max(0, this.badge.feedbackUnread() - 1));
          this.sentRead.delete(item.id);
          this.countUnread();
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
        this.countUnread();
      },
      error: () => {
        this.loaded.set(true); // snackbar shown by the interceptor
        this.loadingMore.set(false);
      },
    });
  }

  /** Sends the shown unread ids not sent yet (in chunks of 50); answers them. */
  private markShownRead(): string[] {
    const ids = this.items()
      .filter((f) => !f.readAt && !this.sentRead.has(f.id))
      .map((f) => f.id);
    ids.forEach((id) => this.sentRead.add(id));
    for (let i = 0; i < ids.length; i += READ_CHUNK) {
      this.admin.markFeedbackRead(ids.slice(i, i + READ_CHUNK)).subscribe();
    }
    return ids;
  }

  private countUnread(): void {
    this.unreadShown.set(this.items().filter((f) => !f.readAt).length);
  }
}
