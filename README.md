# daily-report

Study Time Tracker, served at `https://study.ironydarc.me/`. It times study sessions and breaks, keeps a printable daily report, and shows a month calendar and recent days.

## Login-free on purpose

The tracker has no sign-in. It talks to the shared Supabase project with the publishable key only, and its tables (`profiles`, `subjects`, `entries`, `day_notes`, `timers`) stay public. Profiles separate people, not accounts. Changes save automatically, sync live between devices, and work offline from the browser copy.

## Working with Second Brain

Second Brain (`ironydarc.me`) reads the tracker's time and notes for its Dashboard, Calendar, and weekly review, so time is logged only here.

- **Tags.** Each subject can carry a plan-track tag (Applications, Degree, Freelance, Learning, Chinese, Review). Set it here by clicking a subject in the sidebar, or on Second Brain's Review page. Both apps edit the same field.
- **Task links.** Second Brain can link a subject to one of its tasks. The tracker shows the task ID only (for example `SA-07`), never the task itself.
- **This week by tag** (History) compares this week's time per tag with the weekly plan that Second Brain publishes to `study_tags`.
- **Theme** follows the light or dark choice made in Second Brain or the Learning Portal, through the shared `ironydarc-prefs` cookie.

Tags appear once the portal hub migration has run (`Second-Brain/supabase/migrations/20261204000000_portal_hub.sql`). Before that, the tracker works exactly as before.

## Files

- `index.html` is the whole app: template, styles, and logic.
- `support.js` is the generated runtime that renders `index.html`. Do not edit it by hand.
- No build step. Deploy the folder as static files.
