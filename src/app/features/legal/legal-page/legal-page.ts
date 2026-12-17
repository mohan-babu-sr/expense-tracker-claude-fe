import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
import { LEGAL_TEXT, type LegalDoc } from '../legal-text';

/** A piece of text; `email` pieces render as the mailto link. */
interface Segment {
  text: string;
  email: boolean;
}

interface ShownPart {
  icon: string;
  title: string;
  summary: Segment[];
  full: Segment[][];
}

const WORDS_PER_MINUTE = 200;

/** `{operator}` / `{region}` filled in; split around `{email}` so the template can make it a link. */
function segments(text: string): Segment[] {
  const filled = text.replaceAll('{operator}', LEGAL.operator).replaceAll('{region}', LEGAL.region);
  const out: Segment[] = [];
  filled.split('{email}').forEach((piece, i) => {
    if (i > 0) out.push({ text: LEGAL.email, email: true });
    if (piece) out.push({ text: piece, email: false });
  });
  return out;
}

const wordCount = (segs: Segment[]): number =>
  segs.reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0);

/**
 * v17.3 (R78 AC1, design §38.2): the Terms of use or the Privacy policy (route data `doc`). Each part: plain-words
 * summary, then **Read more** opens the full text under it. Plain strings only — no innerHTML.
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

  protected readonly doc: LegalDoc = inject(ActivatedRoute).snapshot.data['doc'] === 'terms' ? 'terms' : 'privacy';
  protected readonly title = LEGAL_TEXT[this.doc].title;
  protected readonly updated = LEGAL.updated;
  protected readonly email = LEGAL.email;
  protected readonly parts: ShownPart[] = LEGAL_TEXT[this.doc].parts.map((p) => ({
    icon: p.icon,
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

  protected toggle(i: number): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  }

  /**
   * Back where you came from inside the app; opened directly (a new tab from the sign-up tick, a shared link) there
   * is nothing to go back to, so: Privacy & data when signed in, Welcome when signed out (design §38.2).
   */
  protected back(): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
    } else if (this.auth.userMe()) {
      void this.router.navigateByUrl('/settings?tab=privacy');
    } else if (this.auth.me()) {
      void this.router.navigateByUrl('/admin'); // the site admin has no Settings › Privacy & data
    } else {
      void this.router.navigateByUrl('/welcome');
    }
  }
}
