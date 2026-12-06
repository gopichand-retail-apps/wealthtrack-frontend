# WealthTrack Frontend

Read [README.md](README.md) and [docs/architecture.md](docs/architecture.md) for stack, workflows, session limits, and E2E setup.

- **Stack & model**: React + TypeScript + Vite SPA validated against `public/wealthtrack-model.json` (with bundled fallback recovery in `src/components/WealthTrackApp.tsx`). Keep UI copy and error schemas in `public/wealthtrack-model.json` synchronized with `wealthtrack-backend`.
- **Money & state**: Format money from server integer cents without floating-point math. Keep bearer tokens and CSV `Idempotency-Key` values strictly in memory (`localStorage` stores theme preference only). Keep `VITE_IS_MOCK` default `true` in `src/config.ts`.
- **Checks**: Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:cov`, `npm run build`, and both `VITE_IS_MOCK=true` and `VITE_IS_MOCK=false` `npm run test:e2e` with `WEALTHTRACK_DEMO_PASSPHRASE` set in the test env (use `npm.cmd` in PowerShell).
