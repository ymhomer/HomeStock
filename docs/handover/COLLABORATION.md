# Household sharing — proposed design, pending final policy approval

## Two independent concepts
Local profile = convenient attribution on a shared device, not security. No login, optionally choose current profile and record on changes; local device owner can edit database. Cloud member = authenticated person with explicit household membership, authorization enforced server side. Device pairing = enroll another device for the SAME authenticated identity, not grant family membership. Never conflate these three. Offline local-only installations cannot maintain live shared inventory across phones without a transport/backend. Manual export is not sync.

## Membership and invite
Household is private by default; users can belong to multiple households and choose active one. Owner creates invite from Settings > Household > Members. Choose role (Editor default, Viewer optional); choose email-bound link or one-time random link. Optional short pairing code for in-person join with short expiry, rate limits and owner approval. QR encodes invite URL only as optional convenience; not necessary. Invite recipient signs in (email one-time link or passkey/OIDC to be selected during cloud design); preview household name and intended role, accept, then server atomically validates invite and creates membership. Use secure random >=128-bit URL tokens, hashed at rest, single-use, limited expiry (proposed 24h link, 10 min code), revoke/resend; email-bound invites require verified matching identity. For unbound links require owner/admin approval before data access. No inventory info in public preview. Never put tokens into analytics; exchange promptly and remove URL token; rate-limit and use generic errors. Pair new device through authenticated session and explicit approval if desired; show devices, revoke sessions. No invitation through GitHub/Cloudflare account permissions.

## Initial roles (proposed)
| Operation | Owner | Admin | Editor | Viewer |
|---|---|---|---|---|
| Read items, spaces, ordinary activity | yes | yes | yes | yes |
| Add/edit items; stock actions, stocktake | yes | yes | yes | no |
| Manage locations/categories/templates | yes | yes | no | no |
| Invite/remove Editor/Viewer | yes | yes | no | no |
| Promote/demote Admin | yes | no | no | no |
| Household export/backup management | yes | yes | no | no |
| Ownership transfer/delete household | yes | no | no | no |

No last-owner removal. Explicit acceptance of ownership transfer and recent authentication for destructive actions. Member removal revokes server access and sessions where appropriate; cached data already delivered cannot reliably be erased remotely. Viewer can still copy visible data; export restriction is UX and API restriction, not DRM. Sensitive documents or private spaces need separate household or future granular ACL; avoid storing sensitive scans in shared spaces until designed. No fake role security in local mode.

## Cloud optional architecture
GitHub Pages static PWA -> authenticated Workers API -> D1 relational metadata / R2 private blobs. Cloudflare provider account roles are NOT HOMESTOCK member roles. Choose authentication provider/session design before cloud implementation, no home-grown password auth. Validate session and household membership/role on EVERY read/write, including blob access and exports; default deny, cross-household tests, scoped queries, no cloud keys in client. CORS explicit origin, CSRF protections as applicable, request validation and rate limits. Use separate origin for sensitive production deployments where practical (GitHub Pages repo paths share origin). Cloud backup first; backup encryption/key recovery and retention explicitly designed. Cloud sync later.

## Sync integrity
Local writes first with durable transactional outbox, globally unique op IDs, authenticated actor set by server; retry idempotently. Server canonical order/revision and cursor, tombstones, base revision checks. Quantity deltas merge when valid; concurrent overdraw, location reparent/cycle, edit/delete and conflicting asset moves require resolution, never silent last-write-wins. Server validates permissions again on upload, rejects revoked actors' queued ops and exposes review/export/recovery UX. Offline cache access policy and stale authorization explained; do not promise remote wipe. No automatic overwrite of local household when joining; explicit choose new shared household or preview/import existing data with conflict mapping. Sync status: local only / pending / synced / conflict / offline / access revoked. Maintain per-member audit attribution with actor/device/time; show historic actor even after member removal. Avoid claiming audit tamper-proof in local mode.

## Suggested UX
Settings > Household > Members: count, member names/roles, pending invites, invite button, revoke/edit role. Home title switcher for multiple households only when relevant. Local mode may show 'Local profiles' with a clear label that it is not shared across devices; cloud controls show not available until implemented. Normal daily operations do not need member confirmation each time; selected actor displayed unobtrusively. No account requirement for local mode.

Reference security guidance: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html ; https://developers.cloudflare.com/workers/configuration/cloudflare-access/ (one possible restricted-access option, not a selected consumer authentication solution).
