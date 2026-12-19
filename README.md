# yearlin

**yearlin** turns a year of personal logs (calendar meetings, journals, expenses, activity, project logs, and retros) into evidence-backed insights, visual patterns, a Stop/Start/Continue plan, and a leak-guarded shareable story.

## Features

- **Overview**: KPI cards (rows visible, average mood, average sleep, meetings, food-delivery spend, hardest month) and a **Meetings vs Mood** dual-axis chart by month with clickable month drill-down.
- **Insights**: 6 evidence-backed insight cards, each with a confidence badge, quantified stat, explicit limits, and an expandable evidence list displaying **CSV row numbers**.
- **Patterns**: Sleep vs mood scatter plot, food-delivery spend by month, sleep & energy through the year, and spend by category alongside project hours.
- **Data Ledger**: All **318 rows**, searchable by text/ID/row number/tags and filterable by source, category, month, and privacy, with safe CSV export and file upload (`.csv`, `.txt`, `.md`, `.ics`).
- **Plan & Story**: Stop / Start / Continue plan tied directly to the insights plus a leak-guarded year story with shareable link, HTML/Markdown export, and print support.
- **Ask & Challenge**: Question-answering with evidence citations, user corrections, and before/after comparison.
- **Privacy toggle (sidebar)**: Switches between **Private view** (all 318 rows visible) and **Shareable** mode (hides the 8 private rows from the ledger, evidence lists, patterns, overview drill-downs, and Ask & Challenge).
- **OTP Sign Up & Sign In**: Passwordless 6-digit OTP authentication using CSPRNG generation (rejection sampling), per-OTP salted SHA-256 hashing, constant-time comparison, 5-minute expiry, 5-attempt lockout, 60s resend cooldown, and sliding-window rate limiting. Includes a demo OTP banner when EmailJS is not configured.

## Development

```bash
npm install
npm run dev
```

## Verification

```bash
npm run typecheck
npm test
npm run build
```

## How to run tests

The test suite uses [Vitest](https://vitest.dev/) (with `jsdom` and Testing Library for React component tests):

```bash
npm test              # run all unit & component tests once
npm run test:watch    # run Vitest in watch mode
npm run test:coverage # run tests with v8 text + HTML coverage report
```

## Security Notes

- Authentication is client-side demo auth (OTP is generated and checked in the browser). It is not a substitute for server-side auth.
- Optional Google Gemini API keys are stored in `sessionStorage` only (cleared when the browser tab closes), or handled server-side via `/api/gemini` when `VITE_USE_PROXY=true`.
- CSV exports neutralize formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
- HTML story exports escape all HTML metacharacters and include a strict Content Security Policy.
- Shared story links validate JSON shape and enforce compressed/decompressed size limits.
- Regex mapping rules reject nested-quantifier ReDoS patterns and pre-compile once per import.

## License

Licensed under the [Apache License 2.0](LICENSE).
