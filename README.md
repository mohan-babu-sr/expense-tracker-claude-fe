# Expense Tracker — Client

A family expense tracker for phone and laptop browsers. It can be installed on a phone as an app (PWA).
Built with **Angular 22** (NgModules, signals, strict TypeScript), **Angular Material 22**, SCSS, Chart.js and Tiptap (notes).

- Live: <https://expense-tracker-claude-fe.vercel.app>
- API: the Express server in the `expense-tracker-be` repo. The client only calls `/api/...` on its own address.
- Version: `src/app/core/app-version.ts`, shown in **Settings → Help & about**.

## Features

A family shares one **group**. A **member** adds expenses and plans, the **owner** also sets budgets and manages the group,
and the **admin** manages accounts but never sees a group's money.

| Area | What it does |
| --- | --- |
| **Sign-in** | Mobile number + PIN, Face ID / fingerprint (passkeys) or an email code. Forgot PIN by email. Separate admin sign-in. |
| **Home** | Spending of the month, Safe to spend, own balance, tips, categories, trends, recent expenses. Cards can be moved or hidden; the eye hides all amounts. |
| **Expenses** | Add one or several, search and filter, select many or all, export to Excel, Undo, duplicate warning. Only the person who spent it can change an expense. |
| **Upcoming** | Payments to come, with repeat, reminder and Mark done. |
| **Budgets** | Limits per person and amounts per category, kept for each month, with warnings. |
| **Plan** | Salaries (hidden until PIN or Face ID), regular payments with due day and reminder, savings and goal, month notes. |
| **Categories** | Name, icon, colour, and one category that is left out of the totals. |
| **Changes** | Who changed or deleted what in the group, with the values before and after. |
| **Notifications** | The bell lists the last 90 days; phone notifications through Web Push. |
| **Settings** | Profile and sign-in, members and invites, alerts, appearance (light / dark, three colours), export, delete my account, help. |
| **Admin** | Users, groups, feedback, activity (backups, daily runs, errors). |
| **Legal** | Terms of use, Privacy policy, Questions and answers. |

## Getting started

Requires Node 24.15 or newer (`nvm use 24.24.0`). Vercel reads the same version from `engines` in `package.json`.

```bash
npm install
npm start                       # http://localhost:4200
npm start -- --host 0.0.0.0     # to open it from a phone on the same Wi-Fi
```

`/api/*` is passed on to `http://localhost:3000` (`proxy.conf.json`), so start the server too: `npm run dev` in the server folder.

- On Windows PowerShell, write `npm.cmd start -- --host 0.0.0.0`; plain `npm` can drop what follows `--`.
- Passkeys and notifications need HTTPS or `localhost`. They don't work on a phone that opens `http://<LAN address>`.
- The service worker runs only in a production build, not with `npm start`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` | Development server with live reload |
| `npm run build` | Production build into `dist/client/browser`, with the service worker |
| `npm run watch` | Development build that rebuilds on every change |
| `npm run lint` | ESLint over `src` |
| `npm run icons` | Rebuilds the icon font with only the icons in use. **Run it after using a new icon name**, otherwise the icon shows as text. Needs internet. |
| `npm run text-font` | Downloads the text font (Plus Jakarta Sans) again. Only for updating the font. |

There are no unit tests here on purpose. The browser tests (Playwright + axe) are kept in the main project folder, `tools/qa`,
which is not part of this repo.

## Project structure

```
src/app/
  core/        Loaded once: services, HTTP interceptors, route guards, app shell (menus, bottom bar),
               app-version.ts, release-notes.ts, legal.ts (legal texts' version, support email)
  shared/      Reused: components, directives, pipes, models, utils, styles/ (variables, mixins, theme colours);
               SharedModule exports Angular Material; rich-text/ is a module of its own (only Plan loads it)
  features/    One lazy-loaded module per area: dashboard, expenses, upcoming, budgets, plan, categories,
               notifications, changes, settings, admin, auth, legal
public/        Web app manifest, icons, self-hosted fonts, theme-init.js
scripts/       Builds the two fonts
ngsw-config.json   Service worker: which files stay on the device
vercel.json        Security headers, /api rewrite to Render, all other addresses to index.html
```

## Rules

- Feature modules import only `SharedModule` for screens and Material. Anything used twice goes to `shared/`.
- Use `shared/utils/storage.ts` for the device's storage, and `ResponsiveDialogService` for popups that are a sheet on the phone.
- Generate code with `npx ng g component <name> --standalone=false --skip-tests`.
- Styles are mobile-first. Colours come from the theme and `shared/styles/`; no inline styles.
- **Nothing is loaded from other sites** while the app runs: the Content Security Policy in `vercel.json` blocks it. Fonts are in `public/fonts/`.
- **Money data is never kept on the device.** The service worker stores only the app's files. Local storage holds preferences, unsent
  note drafts and the shapes of the loading placeholders; drafts and shapes are removed at sign-out.
- Text fields are at least 16px on touch screens, otherwise iPhones zoom in.

## Deployment (Vercel)

This folder is the root of the `expense-tracker-claude-fe` repo. Vercel builds and publishes every push. No environment variables are needed.

1. Raise `APP_VERSION` in `src/app/core/app-version.ts` (and `SERVER_VERSION` in the server's `src/config/version.ts`).
2. Add 2–4 lines for the version to `src/app/core/release-notes.ts` (What's new).
3. Run `npm run lint` and `npm run build`.
4. Deploy the **server first**, then push the client. Installed apps offer a reload when the new version is out.

If the server's address changes, change it in `vercel.json`. If the site's own address changes, change `WEBAUTHN_RP_ID` and
`WEBAUTHN_ORIGINS` on the server; existing passkeys must then be added again.
