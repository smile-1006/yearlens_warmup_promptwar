# Project memory

## Product intent & audience

- Personal data/self-reflection app ("energy tracking" style): users log life events, view analytics, generate insights, challenge AI answers, and build a plan + shareable story.
- Core flow: signup/login → dashboard → load data → insights → ask & challenge → plan → story (shareable).
- Data source: 318-row sample CSV pulled from user's GitHub (loaded via "Load sample data" in Data & Privacy).

## Brand personality & voice

- Personal, reflective, evidence-driven: insights come with clickable evidence chips linking to underlying records.
- Friendly onboarding: "Get started" checklist, guided empty states.

## Visual design & UX direction

- Vite + React SPA with client-side auth gating (login → dashboard routing).
- Demo-mode auth: email-based 6-digit code shown in a yellow banner (no email service connected).
- Dashboard: stat cards + four charts; clicking a month drills into its records.
- Insights: generated narrative (drain months, energy months, turning points, "food-delivery blind spot") with evidence chips.
- Ask & Challenge: Q&A with ability to add corrections (e.g., "cousin's wedding in Jaipur"), re-run last question, show before/after with excluded records.
- Story generation excludes private rows, is "leak-guarded", and produces a copyable share URL that works logged-out.
- Re-running loading skips duplicates ("Added 318, skipped 0 duplicates").

## Decisions, constraints & rationale

- Auth uses session persistence in browser storage + live in-app session state; both must update on login/verify or route guards bounce users back to login (this exact bug was fixed: storage was saved but state not updated).
- Email verification via demo code is required; do not store actual codes in memory — generate fresh per session.
- Data persistence: logging out and back in with the same email restores all user data.
- Story share links must render for logged-out visitors.

## Open questions & assumptions

- No real email service connected — verification codes are demo-only; production integration TBD.
- Single-user-per-email assumption; no password auth (code-based only).
- Sample data fixed to the 318-row GitHub CSV; user-supplied data ingestion path not yet defined.
- Global operating instructions may exist in `.bolt/prompt` (none present currently).