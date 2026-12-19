/**
 * v17.7 (R82 AC7, design §42.6): the kind of device a feedback message came from — "iPhone · installed app",
 * "Laptop · browser", "Android phone · browser"… Only the kind, never a model or a browser version: enough to
 * reproduce a bug, nothing that identifies a person (Privacy "What we collect": "the kind of device").
 * `installed` comes from InstallService (standalone display mode, or just installed).
 */
export function deviceLabel(installed: boolean, nav: Navigator = navigator): string {
  const ua = nav.userAgent;
  // iPadOS 13+ says "Macintosh"; only a touch screen tells it apart (same check as InstallService.isIos).
  const kind = /iPhone|iPod/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)
      ? 'iPad'
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? 'Android phone'
          : 'Android tablet'
        : 'Laptop'; // Windows, Mac, Linux, ChromeOS: the owner's word for a computer (board page 2)
  return `${kind} · ${installed ? 'installed app' : 'browser'}`;
}
