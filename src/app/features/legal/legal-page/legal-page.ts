import { Location } from '@angular/common';
import { Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
import { InstallService } from '../../../core/services/install.service';
import { onScroll } from '../../../shared/public/on-scroll';
import { prefersReducedMotion } from '../../../shared/utils/motion';
import { LEGAL_TEXT, type LegalDoc } from '../legal-text';

/**
 * A piece of text: plain, the mailto link (`email`), or a link inside the app (`path` + `query`, v17.7 — the
 * questions link to Privacy policy parts).
 */
interface Segment {
  text: string;
  email: boolean;
  path?: string;
  query?: Record<string, string>;
}

interface ShownPart {
  id: string;
  icon?: string;
  heading?: string;
  title: string;
  summary: Segment[];
  full: Segment[][];
}

const WORDS_PER_MINUTE = 200;

/** `{email}`, or `[words](/path?a=b)` — an app link (only paths starting with "/", so never another site). */
const TOKEN = /(\{email\}|\[[^\]]+\]\(\/[^)\s]*\))/;

/** `{operator}` / `{region}` filled in; split around `{email}` and `[words](/path)` so the template makes them links. */
function segments(text: string): Segment[] {
  const filled = text.replaceAll('{operator}', LEGAL.operator).replaceAll('{region}', LEGAL.region);
  return filled
    .split(TOKEN)
    .filter(Boolean)
    .map((piece) => {
      if (piece === '{email}') return { text: LEGAL.email, email: true };
      const link = /^\[([^\]]+)\]\((\/[^?)]*)(?:\?([^)]*))?\)$/.exec(piece);
      if (!link) return { text: piece, email: false };
      return { text: link[1], email: false, path: link[2], query: Object.fromEntries(new URLSearchParams(link[3] ?? '')) };
    });
}

const wordCount = (segs: Segment[]): number =>
  segs.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);

/**
 * v17.3 (R78 AC1, design §38.2): the Terms of use or the Privacy policy (route data `doc`). Each part: plain-words
 * summary, then **Read more** opens the full text under it. Plain strings only — no innerHTML.
 * v17.7 (R82 AC4, design §42.5): `?part=<id>` (e.g. `how-long` from Settings › What we keep) opens that part's full
 * text and scrolls it to the top (no smooth scroll when the device asks for reduced motion).
 * v26.1 (R125, design §82.7): green top, a list of the parts that follows the reading, Open all parts, Terms ⇄ Privacy.
 * v17.7 (R82 AC5, design §42.7): a third doc, Questions and answers (`/questions`) — parts grouped under headings
 * (h2, each question an h3), Read more only where an answer has more, answers may link to Privacy policy parts.
 */
@Component({
  selector: 'app-legal-page',
  standalone: false,
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly auth = inject(AuthService);

  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly doc: LegalDoc = (['terms', 'questions'] as const).find((d) => d === this.route.snapshot.data['doc']) ?? 'privacy';
  /** v17.7 (design §42.7): Questions and answers — grouped under headings, no date / reading-time line. */
  protected readonly isQuestions = this.doc === 'questions';
  protected readonly title = LEGAL_TEXT[this.doc].title;
  protected readonly updated = LEGAL.updated;
  protected readonly email = LEGAL.email;
  protected readonly parts: ShownPart[] = LEGAL_TEXT[this.doc].parts.map((p) => ({
    id: p.id,
    icon: p.icon,
    heading: p.heading,
    title: p.title,
    summary: segments(p.summary),
    full: p.full.map(segments),
  }));
  protected readonly minutes = Math.max(
    1,
    Math.round(this.parts.reduce((n, p) => n + wordCount(p.summary) + p.full.reduce((m, f) => m + wordCount(f), 0), 0) / WORDS_PER_MINUTE),
  );

  /** v26.1 (R125 AC21): the list of parts; for the many questions their group headings. */
  protected readonly list = this.parts.filter((p) => !this.isQuestions || p.heading).map((p) => ({ id: p.id, text: p.heading ?? p.title }));
  protected readonly reading = signal(this.list[0].id);
  protected readonly solid = signal(false);
  protected readonly stuck = signal(false);
  protected readonly docs = [
    { id: 'terms', text: 'Terms' },
    { id: 'privacy', text: 'Privacy' },
  ];
  /** Opened directly, so nothing to go back to. Terms ⇄ Privacy replaces the page and carries the answer along (AC22). */
  private readonly direct: boolean;
  protected readonly carried: { direct: boolean };
  private readonly install = inject(InstallService);
  protected readonly showSignIn = computed(() => !this.auth.me() && !this.install.isStandalone());

  /** Indexes of the parts whose full text is open. */
  protected readonly open = signal<ReadonlySet<number>>(new Set());

  constructor() {
    const now = this.router.currentNavigation();
    this.direct = (now?.extras.state?.['direct'] as boolean | undefined) ?? !now?.previousNavigation;
    this.carried = { direct: this.direct };
    onScroll((scroller) => this.look(scroller));

    const asked = this.route.snapshot.queryParamMap.get('part');
    const index = this.parts.findIndex((p) => p.id === asked);
    if (index < 0) return; // none / unknown → the page as usual
    this.open.set(new Set([index]));
    afterNextRender(() => this.show(this.parts[index].id));
  }

  private show(id: string): HTMLElement | null {
    const part = this.host.nativeElement.querySelector<HTMLElement>(`#part-${id}`);
    part?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return part;
  }

  /** A press in the list: scroll there and move the keyboard along, without a new step in the browser's history. */
  protected jump(event: MouseEvent, id: string): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return; // a new tab, as for every link
    event.preventDefault();
    this.show(id)?.focus({ preventScroll: true });
  }

  /** Which part is being read: the last one whose top has passed the middle; at the very end the last. */
  private look(scroller: HTMLElement): void {
    const { scrollTop, clientHeight, scrollHeight } = scroller;
    this.solid.set(scrollTop > 40);
    const chips = this.host.nativeElement.querySelector<HTMLElement>('.legal__list')!;
    this.stuck.set(chips.getBoundingClientRect().top <= parseFloat(getComputedStyle(chips).top) + 1);
    const at = (id: string) => this.host.nativeElement.querySelector(`#part-${id}`)!.getBoundingClientRect().top;
    const passed = this.list.filter((l) => at(l.id) < clientHeight * 0.45);
    const id = (scrollTop > 0 && scrollTop + clientHeight > scrollHeight - 60 ? this.list : passed).at(-1)?.id ?? this.list[0].id;
    if (id === this.reading()) return;
    this.reading.set(id);
    // The chips on a phone follow. Not scrollIntoView: it would move the page as well.
    const chip = chips.children[this.list.findIndex((l) => l.id === id)] as HTMLElement;
    chips.scrollTo({ left: chip.offsetLeft - 20, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  private readonly withMore = this.parts.flatMap((p, i) => (p.full.length ? [i] : []));
  protected readonly allOpen = computed(() => this.withMore.every((i) => this.open().has(i)));

  protected toggleAll(): void {
    this.open.set(new Set(this.allOpen() ? [] : this.withMore));
  }

  protected toggle(i: number): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  }

  /**
   * Back where you came from inside the app; opened directly (a new tab from the sign-up tick, a shared link) there
   * is nothing to go back to, so: Privacy & data (Help & about for the questions) when signed in, Welcome when signed out (design §38.2).
   */
  protected back(): void {
    if (!this.direct) {
      this.location.back();
    } else if (this.auth.userMe()) {
      // The questions are linked from Help & about; the legal texts from Privacy & data.
      void this.router.navigateByUrl(this.isQuestions ? '/settings?tab=help' : '/settings?tab=privacy');
    } else if (this.auth.me()) {
      void this.router.navigateByUrl('/admin'); // the site admin has no Settings › Privacy & data
    } else {
      void this.router.navigateByUrl('/welcome');
    }
  }
}
