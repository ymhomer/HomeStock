# HOMESTOCK — Developer handover

Prepared from the product discussion through v0.5 (2026-11-29). This is a planning and reference package, not an implemented Ionic application. English UI, local-first, Cloudflare optional. Collaboration policy is a proposal for review.

## Start with Codex
1. Extract this package into the intended repository (or provide it as project context).
2. Ask Codex to read AGENTS.md and the specifications, inspect reference HTML, produce a feature parity audit and phased implementation plan, then implement the local-first phase with tests. Do not connect cloud services yet.
3. Review build and real Android behavior before GitHub Pages release. Confirm repository name, Pages base path and publishing settings before deployment.

Files: AGENTS.md (rules); PRODUCT_SPEC.md (functional scope); DESIGN_SYSTEM.md (UI/UX); DATA_MODEL.md (schema and migration); COLLABORATION.md (proposed invitation, membership and sync); TEST_PLAN.md (acceptance); reference/ (actual v0.5 HTML and prior rendered screenshots).

Known limits: reference uses Vanilla JS and localStorage, not Ionic, Dexie, or full i18n. Previous conversation reported Chromium tests; this handover does not independently rerun them. Real device keyboard/back and persistence still need verification. Cloudflare accounts, authentication, sync, family sharing and Pages deployment are not configured. No personal inventory data intentionally included; reference demo is fictional. No license selected yet; decide before public release.
