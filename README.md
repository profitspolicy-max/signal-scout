# Signal Scout

Lead tool that VERIFIES each business's problem live before listing it as a lead, scores it against operator-defined offers, and generates the first-draft deliverable. Not a static list: verify-before-list + deliverable-in-hand.

Demonstrates: Claude API integration for draft generation, third-party API integration (Apify reviews, Google PageSpeed), a scoring/verification pipeline with rule-level provenance, Zod-validated inputs, parameterized SQL, and an engine test suite (vitest).

## Stack
Next.js 15 (App Router, server actions) / TypeScript strict / Tailwind v4 / Zod / `node:sqlite` (built-in, Node >= 22.5) / vitest. No native deps, no ORM.

## Run
```
npm install
npm run dev      # http://localhost:3000
npm test         # engine tests (scoring, classifier, pitch, csv, pipeline)
npm run build    # production build
```
Requires Node 22.5+ (node:sqlite). Copy `.env.example` to `.env.local` for optional providers.

## Core loop
1. **Import** businesses (manual form or CSV paste -- handles the HQ dentist lead-list format).
2. **Verify** (button): live-fetches the website (dead DNS / SSL fail / 404 / hosting placeholder / viewport / stale copyright), PageSpeed if key set, Apify reviews if token set. CSV signal hints import as UNVERIFIED and never score until verified.
3. **Gates**: `business_alive` always required; `name_cross_search` required when the domain is dead. Auto-set to pending with instructions; operator confirms with written evidence. Failed alive = disqualified. Failed cross-search = website_dead flipped false.
4. **Score**: every active offer template, rule-by-rule breakdown stored and shown (provenance always visible).
5. **Pitch**: deterministic template from the strongest verified data point. Never invented.
6. **Deliverable**: Claude-generated first draft (review replies / site outline / ad brief / custom prompt). Ready to paste. Never auto-posted.

## Multi-operator note
Schema is operator-scoped from day one; the UI currently pins operator #1. Real auth + Postgres are required before a public multi-tenant deploy.

## Security
- `SCOUT_ACCESS_TOKEN` env gates all pages via middleware when set. Unset = open localhost tool. NEVER deploy without setting it.
- Secrets only via env; settings page shows configured/not-set, never values.
- All inputs Zod-validated; all SQL parameterized.
