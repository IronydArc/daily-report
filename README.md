# daily-report

Study Time Tracker, served at `https://study.ironydarc.me/`. It times study sessions and breaks, keeps a printable daily report, and shows a month calendar and recent days.

## Sign-in and your data

The tracker uses the same sign-in as the Learning Portal (`learn.ironydarc.me`). If you are not signed in, it sends you to the Learning Portal's sign-in page, which brings you back afterwards. The session lives in a cookie on `ironydarc.me`, written by `session.js`, so signing in or out in one portal does the same in the others.

Each account sees and edits only its own profiles, subjects, entries, day notes, and timer; the database enforces this with row-level security. Changes save automatically, sync live between your devices, and work offline from a browser copy kept per account. **Sign out** is in the sidebar under "Your portals". The portal list there comes from the database for your account.

Setup (roles, migrations, redirect URLs) is documented with the other portals, not here.

## Owner-only features

For the owner account, subjects can carry a plan-track tag and a task ID, and History shows **This week by tag** against the weekly plan. These stay hidden for every other account.

## Files

- `index.html` is the whole app: template, styles, and logic.
- `support.js` is the generated runtime that renders `index.html`. Do not edit it by hand.
- `session.js` is the shared sign-in and preferences script. Keep it identical to the copies in the other portals.
- No build step. Deploy the folder as static files.
