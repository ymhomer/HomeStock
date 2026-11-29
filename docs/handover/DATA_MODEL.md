# Domain model and persistence

Use Dexie versioned IndexedDB schema. Per household scoping, stable UUID, timestamps in UTC, date-only calendar values as YYYY-MM-DD (household timezone for dates). For sync-capable entities use revision, created/updated/deleted timestamps, householdId; server-assigned canonical revisions later, not wall-clock conflict resolution. Separate local profile ID, authenticated user ID and device ID. Use strict types and validation.

| Entity | Key fields / rules |
|---|---|
| Household | id, name, timezone, prefs, schemaVersion; storage mode local by default |
| LocalProfile | id, householdId, displayName, archived; attribution only |
| Location | id, householdId, parentId nullable for root children, type, name, segmentCode, alias, note, photoId, movable, lastConfirmedAt; acyclic, derived full path/code; distinct unassigned |
| Category / Template | stable id/key, label, default track/policy/unit/expiry/min; localization independent |
| Item | id, householdId, name, aliases, categoryId, unit, trackingMode, locationPolicy, homeLocationId, minStock, defaultShelfRule, brand/model/notes; optional attachment links |
| Lot | id, itemId, householdId, locationId nullable, quantity or level/presence (typed), acquiredDate, packageDate+label, shelfRuleSnapshot, estimatedDate, openedDate, openingRuleSnapshot, lastConfirmedAt |
| Asset | id, itemId, unique asset reference, serial, condition/status, location, ownership, purchase details; warranty and maintenance deadlines |
| StockEvent | id/operationId, householdId, actorProfileId or authenticated actorId, deviceId, type, item/lot/asset references, quantity delta, from/to location, reason, occurredAt, recordedAt, reversalOf; immutable and idempotent |
| Deadline | id, scoped entity, kind, dueDate, recurrence optional; reminders derived from dates and settings |
| Loan | id, item/asset/lot ref, borrower, dueDate, returnedAt, status |
| Stocktake | id, householdId, locationId, snapshot revision, draft observations, status; confirm posts adjustment events |
| Attachment | id, householdId, ownerEntity, Blob/hash, mime, size, createdAt; no embedded giant data URLs in new schema |
| Membership / Invitation / Device | future cloud only; see COLLABORATION.md |
| Outbox / SyncCursor | future opt-in sync; operationId unique, baseRevision, payload, status, server cursor |

Stock transitions and their audit events/projections must commit in one IndexedDB transaction. Transfer is atomic debit/credit, splitting lots as necessary and preserving expiry/asset identity. Prevent invalid numbers, invalid parents, negative exact quantity, duplicated serial asset identity where policy demands. For presence/level use explicit states instead of pretending quantitative precision. Calendar months clamp end-of-month; opening deadline never overrides earlier package date; never invent a missing expiry. Preserve historical rule snapshots.

## Legacy migration (inspected v0.5 source)
Reference has localStorage key `homestock-prototype-v1`, schema `version:1`, arrays `locations`, `items` with nested `lots`, `logs`, `categories`, `prefs`, home string; search history separate `homestock-search-history`. Item fields include `cat`, `track`, `policy`, `home`, `min`, `exp`, `days`, `shelfDuration`, `shelfUnit`, `photo`, `serial`, `warranty`, `maintenance`; lots include `loc`, `qty`, `expiry`, `opened`, `level`, `added`, `confirmed`, optional `openDays`. Inspect actual exported format, validate all links, map codes/types and old expiry enum, convert data URL attachments to Blob, preserve original IDs or stable ID mapping, preserve recorded dates and distinguish legacy missing rule snapshots. Logs have id/type/name/detail/time; mark legacy descriptive logs as imported, do not invent machine-readable quantities or actors. Establish opening-balance events from imported current state, not inferred historical deltas. Preserve source backup untouched and display validation report. Never rely on reading file:// localStorage from the deployed app; import JSON explicitly.
