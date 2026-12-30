/** Pulled this far, or let go this fast (px per ms), a sheet closes; less and it goes back. */
const FAR = 120;
const FAST = 0.45;
const SHEET = '.mat-bottom-sheet-container';

let installed = false;

/**
 * Every bottom sheet closes when it is pulled down (v24.0, R119 AC8, design §78.8): at its grabber or title, or at the content when that
 * is scrolled to its top. One listener for all of them, now and later. Closing is a click on the page behind the sheet, so each sheet
 * decides as it always does: a form asks "Discard changes?", a saving one stays.
 */
export function installSheetPullDown(): void {
  if (installed) return;
  installed = true;
  document.addEventListener('touchstart', start, { passive: true });
}

function start(event: TouchEvent): void {
  const target = event.target as Element | null;
  const sheet = target?.closest?.<HTMLElement>(SHEET);
  if (!sheet || event.touches.length !== 1 || !atTop(target!, sheet)) return;
  const { clientX: x0, clientY: y0 } = event.touches[0];
  const follow = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let down = 0;
  let pulling = false;
  /** The last moves, for the speed at the end. */
  let last: { y: number; t: number }[] = [];

  const move = (e: TouchEvent) => {
    const { clientX: x, clientY: y } = e.touches[0];
    if (!pulling) {
      if (y === y0 && x === x0) return;
      // The first direction decides: up is scrolling, sideways belongs to the content.
      if (e.touches.length > 1 || y - y0 <= Math.abs(x - x0)) return end();
      pulling = true;
      sheet.style.transition = 'none';
    }
    if (e.cancelable) e.preventDefault(); // the page behind and iOS's own pull stay still
    down = Math.max(0, y - y0);
    last = [...last.slice(-4), { y, t: e.timeStamp }];
    if (follow) sheet.style.translate = `0 ${down}px`;
  };
  const finish = (e: TouchEvent) => {
    if (!pulling) return end();
    const recent = last.filter((p) => e.timeStamp - p.t < 120);
    const speed = recent.length > 1 ? (recent.at(-1)!.y - recent[0].y) / Math.max(1, recent.at(-1)!.t - recent[0].t) : 0;
    const close = e.type === 'touchend' && (down > FAR || (down > 24 && speed > FAST));
    if (close) backdropOf(sheet)?.click();
    // Leaving: it goes on from where the finger left it. Staying (also while a question is on top): back up.
    if (!close || !sheet.hasAttribute('mat-exit')) back(sheet, follow);
    end();
  };
  const end = () => {
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', finish);
    document.removeEventListener('touchcancel', finish);
  };
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', finish);
  document.addEventListener('touchcancel', finish);
}

function backdropOf(sheet: HTMLElement): HTMLElement | null {
  const wrapper = sheet.closest('.cdk-global-overlay-wrapper');
  const before = wrapper?.previousElementSibling;
  return before?.matches('.cdk-overlay-backdrop') ? (before as HTMLElement) : (wrapper?.querySelector<HTMLElement>(':scope > .cdk-overlay-backdrop') ?? null);
}

function back(sheet: HTMLElement, animate: boolean): void {
  sheet.style.transition = animate ? 'translate 220ms cubic-bezier(0.2, 0, 0, 1)' : '';
  sheet.style.translate = '';
}

/** Nothing between the finger and the sheet is scrolled down. */
function atTop(from: Element, sheet: HTMLElement): boolean {
  for (let e: Element | null = from; e; e = e.parentElement) {
    if (e.scrollTop > 0) return false;
    if (e === sheet) return true;
  }
  return false;
}
