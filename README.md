# daily-report

Study Time Tracker, served at `https://study.ironydarc.me/`. It times study sessions and breaks, keeps a printable daily report, and shows a month calendar, recent days, and a dashboard.

## Sign-in and your data

The tracker uses the same sign-in as the Learning Portal (`learn.ironydarc.me`). If you are not signed in, it sends you to the Learning Portal's sign-in page, which brings you back afterwards. The session lives in a cookie on `ironydarc.me`, written by `session.js`, so signing in or out in one portal does the same in the others.

Each account sees and edits only its own profiles, subjects, entries, day notes, and timer; the database enforces this with row-level security. Changes save automatically, sync live between your devices, and work offline from a browser copy kept per account. **Sign out** is in the sidebar under "Your portals". The portal list there comes from the database for your account.

Setup (roles, migrations, redirect URLs) is documented with the other portals, not here.

## Charts

- **Track** and the **Report** sheet show the day on one timeline (a running timer grows live). The report also has a subject-mix donut beside the subject list; both print.
- **Dashboard** shows this week, the daily average, streak and focus; the last 12 weeks by subject; every day of the last 26 weeks (13 on phones); study time by hour and weekday; and the subject mix of the last 4 weeks.
- Charts read the same entries as the rest of the app; nothing new is saved to the database. Motion stops when the system asks for reduced motion.

## Owner-only features

For the owner account, subjects can carry a plan-track tag and a task ID. History and the Dashboard show **This week by tag** against the weekly plan, and the Dashboard can also group the 12 weeks by tag with the plan as a reference line. These stay hidden for every other account.

## Files

- `index.html` is the app: template, styles, and logic. It leaves empty `[data-st-viz]` hosts in the views and passes a plain copy of the data to `js/st-viz.js` whenever it changes.
- `js/` holds the charts and motion (plain ES modules): `st-viz.js` draws the hosts, `st-fx.js` adds reveals, ripples and the logging burst, and `charts.js` with `viz/` is the chart system shared with the other portals. `viz.css` styles them.
- `vendor/` holds ECharts and Motion, bundled once with `npm run vendor` (`scripts/vendor.mjs`). Rerun it only to upgrade them; the site itself has no build step.
- `support.js` is the generated runtime that renders `index.html`. Do not edit it by hand.
- `session.js` is the shared sign-in and preferences script. Keep it identical to the copies in the other portals.
- No build step. Deploy the folder as static files.
