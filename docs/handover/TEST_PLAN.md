# Acceptance tests

Document actual results and environment. No untested claims. Automated: Vitest domain tests, IndexedDB integration, Playwright UI, build and typecheck. Real Android Chrome/browser and installed PWA smoke tests remain necessary; test iOS/desktop if available.

| Area | Acceptance |
|---|---|
| Layout | 320/360/390/414/768/1280px, portrait/landscape, zoom/large text, long English and Chinese names; no horizontal overflow, no crushed Save button, reachable action bar |
| Search | 0/1/many results and empty input, header unchanged relative to visible viewport, IME text composition, keyboard open/close, clear, back, return to previous search/scroll |
| Add | name-only, default qty, unassigned, context add, existing item restock, bulk validation, cancel/draft, photo and missing photo |
| Spaces | deep browse, select any eligible node, search alias/code, recents/favorites, create sibling unique codes, move container retains children/contents, reject cycle, prevent unsafe deletion |
| Stock | multi-location quantities, exact/level/presence/assets, transfer atomic, FEFO suggested not forced, remove/return/lend/adjust, reversal, nonnegative stock, stocktake draft/resume, transaction rollback |
| Dates | 3 weeks=21 calendar days, Jan 31 + month clamp, leap years, timezone/date-only; fixed labels, unknown vs none, restock rule inheritance, older lots unchanged, open partial lot split, earlier effective date, warranty independent |
| Storage | reload persists, offline after install, quota failure explicit, v0.5 JSON migration with mapping/validation, backup/restore incl photos, malformed input rejection and rollback, empty inventory and locations on first launch; test fixtures excluded from production, multiple households isolation |
| Accessibility | focus visible, semantic labels, keyboard navigation, focus return, contrast, reduced motion, touch targets, accessible zoom |
| PWA | correct repo base/manifest scope/start_url/asset paths, reload deep link, offline shell, update prompt, no cache collision, no cloud calls in local mode |
| Future collaboration | deny unauthorized every route incl R2, cross-household object ID tampering, invite reuse/expiry/bruteforce, role escalation, last owner, revoked member queued changes, idempotent retries, concurrent overdraw/conflicts, offline status, member attribution, local data disclosure limits |

## Release gates
Local build must pass core tests and show real feature parity with reference or documented deferrals. Cloud tests are future gates, not claims of implementation. Do not deploy until repository target is known and approval applies. Keep a changelog and outstanding issue register. No production private data in fixtures/screenshots.
