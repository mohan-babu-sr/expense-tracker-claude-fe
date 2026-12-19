import { Location } from '@angular/common';
import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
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

  /** Indexes of the parts whose full text is open. */
  protected readonly open = signal<ReadonlySet<number>>(new Set());

  constructor() {
    const asked = this.route.snapshot.queryParamMap.get('part');
    const index = this.parts.findIndex((p) => p.id === asked);
    if (index < 0) return; // none / unknown → the page as usual
    this.open.set(new Set([index]));
    afterNextRender(() => {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      this.host.nativeElement
        .querySelector(`#part-${this.parts[index].id}`)
        ?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    });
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
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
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
