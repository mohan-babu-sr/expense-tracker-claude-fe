# Expense Tracker — Client

A responsive family expense tracker for phone and laptop browsers. You can install it on a phone as an app (PWA).
Built with **Angular 21** (NgModule-based, strict TypeScript), **Angular Material**, SCSS and Chart.js.

- Live: <https://expense-tracker-claude-fe.vercel.app>
- API: the Express server in `../server` (repo `expense-tracker-be`). The client only ever calls `/api/...`.
- Current version: see `src/app/core/app-version.ts` (shown in **Settings → Check for update**).

## Features

| Area | What it does |
| --- | --- |
| **Sign-in** | Mobile number + PIN, or fingerprint / Face ID (passkeys). Admins sign in separately. |
| **Groups** | Every family is one group, and everything is shared inside the group. The admin approves members and can reset PINs. |
| **Dashboard** | My balance, month summary, spend calendar, category and trend charts, what's coming up, month recap. |
| **Expenses** | Add, edit and delete expenses (only the person who spent it can change them). Filters, search, active filter chips, card list on phone and table on laptop, CSV export, possible-duplicate warning, closed-month confirmation. |
| **Upcoming** | Planned big expenses with reminders. |
| **Budgets** | Category budgets and per-person monthly limits, with warnings. |
| **Plan** | Monthly salary (hidden behind your PIN or passkey), regular must-have expenses, extra income, savings goal and withdrawals. |
| **Categories** | Default and custom categories with icons and colours. |
| **Settings** | Theme, name, PIN, passkeys, phone notifications (Web Push), check for update. |
| **Admin** | Users, groups, admin password change. |

The full requirements (R1–R41) are in `../specs/requirements.md`.

## Getting started

Requires Node 20+ and the Angular CLI (`npm i -g @angular/cli`), or use `npx ng`.

```bash
npm install
ng serve                   # http://localhost:4200
ng serve --host 0.0.0.0    # open it from a phone on the same Wi-Fi
```

`ng serve` sends `/api/*` to `http://localhost:3000` through `proxy.conf.json`, so start the server too
(`cd ../server && npm run dev`).

> Passkeys and push notifications need a secure context. They work on `localhost`, but not on a phone using a plain `http://<LAN-IP>` address.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` / `ng serve` | Dev server with live reload |
| `npm run build` / `ng build` | Production build into `dist/client/browser` (includes the service worker) |
| `npm run watch` | Development build in watch mode |
| `npm run icons` | Rebuilds the subset Material Symbols font link in `src/index.html`. Run it after you use a new icon name (needs internet). |

The project has no unit or e2e tests on purpose (see `../CLAUDE.md`). Generate new code with `--skip-tests`.

## Project structure

```
src/app/
  core/        CoreModule — singleton services, HTTP interceptors, guards, app shell/layout, app-version.ts
  shared/      SharedModule — re-exports CommonModule, Forms and ALL Material modules; reusable
               components, pipes, directives, models, constants, utils, styles/ (_variables, _mixins)
  features/    Lazy-loaded feature modules: auth, dashboard, expenses, upcoming, budgets, plan,
               categories, settings, admin
public/        manifest.webmanifest, icons, favicon
ngsw-config.json   Angular service worker (PWA caching)
vercel.json        Security headers + /api rewrite to the Render backend + SPA fallback
```

Conventions:

- Feature modules import **only `SharedModule`** for UI and Material, never single Material modules.
- If a component, pipe or directive could be reused, put it in `shared/`.
- Generate code with `ng g <type> <name> --standalone=false --skip-tests`.
- Styles are mobile-first. Colours come only from the custom Material theme and `shared/styles/_variables.scss`, with no inline styles.
- Layout: side nav on laptop and bottom nav on phone, switched by `BreakpointObserver`.

## Deployment (Vercel)

The contents of this folder are the root of the `expense-tracker-claude-fe` repo. Vercel builds it with `ng build`.
In production, `vercel.json` rewrites `/api/*` to the Render backend. The app and the API then share one origin, so the cookies are first-party and passkeys use the Vercel domain.

Release checklist:

1. Bump `APP_VERSION` in `src/app/core/app-version.ts`.
2. Run `ng build` and check that it succeeds.
3. Copy the changed files to the FE repo and push. Vercel deploys on its own.
