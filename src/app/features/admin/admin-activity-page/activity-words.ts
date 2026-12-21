import { ActivityItem, ActivityJob, ActivityStatus } from '../../../shared/models';

/*
 * Admin › Activity words (v17.8 R83 AC8, design §43.9; approved design `V18 Design/I2 - Admin activity.html`).
 * Shared by the page and the details popup. Every status is a word + an icon, never colour alone (NFR5):
 * ok = green (fine), warn = amber (look at it), over = red (failed), off = grey.
 */

export type Tone = 'ok' | 'warn' | 'over' | 'off';

export interface StatusLook {
  label: string;
  icon: string;
  tone: Tone;
}

const STATUS: Record<ActivityStatus, StatusLook> = {
  saved: { label: 'Saved', icon: 'check_circle', tone: 'ok' },
  sent: { label: 'Sent', icon: 'schedule', tone: 'off' }, // within the hour the script has to confirm it
  notConfirmed: { label: 'Not confirmed', icon: 'warning', tone: 'warn' },
  unreachable: { label: "Couldn't reach", icon: 'warning', tone: 'warn' },
  failed: { label: 'Failed', icon: 'error', tone: 'over' },
  missed: { label: 'Missed', icon: 'error', tone: 'over' },
  off: { label: 'Off', icon: 'block', tone: 'off' },
  running: { label: 'Running', icon: 'schedule', tone: 'off' },
  done: { label: 'Done', icon: 'check_circle', tone: 'ok' },
  problems: { label: 'Done with problems', icon: 'warning', tone: 'warn' },
  refused: { label: 'Refused', icon: 'block', tone: 'warn' },
  emailed: { label: 'Emailed', icon: 'mail', tone: 'over' },
  notEmailed: { label: 'Not emailed', icon: 'error', tone: 'over' },
};

export const statusLook = (s: ActivityStatus): StatusLook => STATUS[s];

/** Row titles (a server error row is "Server error"; the tile says "Server errors"). */
export const JOB_TITLE: Record<ActivityJob, string> = {
  backup: 'Weekly backup',
  daily: 'Daily reminders',
  export: 'Export my data',
  error: 'Server error',
};

const JOB_ICON: Record<ActivityJob, string> = {
  backup: 'backup',
  daily: 'notifications_active',
  export: 'download',
  error: 'bug_report',
};

/** The squircle's icon: a missed daily run shows an empty calendar day. */
export function jobIcon(item: Pick<ActivityItem, 'job' | 'status'>): string {
  return item.job === 'daily' && item.status === 'missed' ? 'event_busy' : JOB_ICON[item.job];
}

export const jobIconOf = (job: ActivityJob): string => JOB_ICON[job];

// ------------------------------------------------------------------------------------------------ numbers + times

const IST = 'Asia/Kolkata';
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' });

/** "11:52 am" (India time, as every time in the app). */
export const timeOf = (iso: string): string => timeFmt.format(new Date(iso)).replace(/\s/g, ' ');

/** "2026-12-21" in India time — the day a row belongs to. */
export const dayKey = (d: Date | string): string => keyFmt.format(new Date(d));

/** "Today" / "Yesterday" / "Tomorrow" / "Sun 20 Dec" (no comma: "Sun, 20 Dec" in some engines). */
export function dayLabel(iso: string, now = new Date()): string {
  const key = dayKey(iso);
  const day = 864e5;
  if (key === dayKey(now)) return 'Today';
  if (key === dayKey(new Date(now.getTime() - day))) return 'Yesterday';
  if (key === dayKey(new Date(now.getTime() + day))) return 'Tomorrow';
  return dayFmt.format(new Date(iso)).replace(',', '');
}

/** "Sun 20 Dec, 6:02 am" / "Today, 9:00 am". */
export const whenOf = (iso: string, now = new Date()): string => `${dayLabel(iso, now)}, ${timeOf(iso)}`;

/** "46 kB" / "1.2 MB" (1000s, as the phone's Files app). */
export function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1e6) return `${Math.round(bytes / 1000)} kB`;
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/** "2.4 s" / "1 min 5 s". */
export function durationOf(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

export const countOf = (n: number): string => n.toLocaleString('en-IN');

// ------------------------------------------------------------------------------------------------ reasons

const REFUSED: Record<string, string> = {
  wrongProof: 'wrong PIN or Face ID',
  locked: 'PIN locked after wrong tries',
  limit: '5 downloads in an hour',
};

const NOT_EMAILED: Record<string, string> = {
  noAddress: 'no alert address is set',
  alertsUsed: "the day's 5 alerts were used",
  mailNotSent: 'the email limit was reached or sending failed',
  sameErrorThisHour: 'already emailed this hour',
};

export const refusedWhy = (reason?: string): string => REFUSED[reason ?? ''] ?? 'refused';
export const notEmailedWhy = (reason?: string): string => NOT_EMAILED[reason ?? ''] ?? 'not sent';

// ------------------------------------------------------------------------------------------------ the one line

/** The row's details line. `long` (laptop table) adds the error message and the month recap. */
export function detailsLine(item: ActivityItem, long = false): string {
  const d = item.details;
  const parts: string[] = [];
  switch (item.job) {
    case 'backup':
      if (item.status === 'missed') return 'No backup for 8 days';
      if (item.status === 'unreachable') return "The Google script couldn't reach the server";
      if (item.status === 'failed') return 'The server failed while making the file';
      if (item.status === 'saved') parts.push('Saved in Drive');
      else if (item.status === 'notConfirmed') parts.push("File sent · the Google script didn't confirm it saved it");
      else parts.push(d.reason ? `File sent · ${d.reason}` : 'File sent · waiting for the Google script');
      if (d.bytes !== undefined) parts.push(sizeOf(d.bytes));
      if (d.records !== undefined) parts.push(`${countOf(d.records)} records`);
      if (d.sheet) parts.push(d.sheet === 'updated' ? 'family sheet updated' : 'family sheet not updated');
      return parts.join(' · ');
    case 'daily':
      if (item.status === 'missed') return long ? 'No run by 10:00 am — check the daily job on cron-job.org' : 'No run by 10:00 am';
      if (item.status === 'running') return 'Sending now…';
      if (item.status === 'failed') return d.errorName ? `The run stopped · ${d.errorName}` : 'The run stopped';
      parts.push(`${countOf(d.sent ?? 0)} sent`, `${countOf(d.failed ?? 0)} failed`);
      if (long && d.recap !== undefined) parts.push(`month recap ${countOf(d.recap)}`);
      if (d.ms !== undefined) parts.push(durationOf(d.ms));
      return parts.join(' · ');
    case 'export':
      parts.push(`User · ${item.groupName ?? 'A deleted group'}`);
      if (item.status === 'done' && d.bytes !== undefined) parts.push(sizeOf(d.bytes));
      if (item.status === 'failed') parts.push('stopped while making the file');
      if (item.status === 'refused') parts.push(refusedWhy(d.reason));
      return parts.join(' · ');
    case 'error':
      if (d.where) parts.push(d.where);
      if (d.errorName) parts.push(long && d.message ? `${d.errorName}: ${d.message}` : d.errorName);
      if (item.count > 1) parts.push(`${countOf(item.count)} times`);
      return parts.join(' · ') || 'Server error';
  }
}

/** For a problem: what the admin can do about it (the amber note in the details). Null = nothing to do. */
export function whatToDo(item: ActivityItem): string | null {
  const at = timeOf(item.at);
  const log = `See the alert email and the Render log at ${at}.`;
  switch (item.job) {
    case 'backup':
      if (item.status === 'notConfirmed')
        return "The server sent the file, but the Google script didn't say it saved it. Open the script in Google Apps Script › Executions to see why. Google also emailed you if it failed.";
      if (item.status === 'unreachable')
        return "The Google script couldn't reach the server (it may have been asleep or down). Open the script in Google Apps Script › Executions to see why. Next Sunday's backup tries again.";
      if (item.status === 'missed')
        return 'No backup for 8 days. Open the script in Google Apps Script › Executions and check its weekly trigger is still there.';
      if (item.status === 'failed') return log;
      return null;
    case 'daily':
      if (item.status === 'missed') return 'Check the daily job on cron-job.org — it should call the server at 9:00 am.';
      if (item.status === 'failed') return log;
      if (item.status === 'problems')
        return `Some phones didn't take the notification — usually old devices, which are removed by themselves. If many fail, see the Render log at ${at}.`;
      return null;
    case 'export':
      if (item.status === 'failed') return 'Ask the group to try again; if it repeats, see Server errors.';
      if (item.status === 'refused') return 'Wrong PIN or Face ID, or 5 downloads in an hour — nothing to do.';
      return null;
    case 'error':
      return item.status === 'emailed' ? log : `Not emailed: ${notEmailedWhy(item.details.reason)}. See the Render log at ${at}.`;
  }
}
