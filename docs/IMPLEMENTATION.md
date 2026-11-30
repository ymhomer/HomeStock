# Local release scope

- Home Hub, Items, Spaces, Activity and Settings move from the prototype into the Ionic shell.
- The first usable release covers exact stock, separate lots, nested spaces, use, restock, transfer, date and low-stock reminders, and versioned JSON backup.
- Legacy migration, bulk add, approximate stock, assets, photos, stocktake, opening rules, editable templates, local profiles and ZIP backups remain parity work. Keep the original prototype and its exports for migration. Accounts and cloud sharing remain separate milestones.

## Reference and acceptance

The v0.5 HTML is the primary design and interaction baseline. Read the final handlers and rendering overrides in the file to identify actual behavior. Use the supplied mobile screenshots to check screen structure, visual hierarchy and control order. Use the written handover for persistence, architecture and future scope. An omission in the handover does not remove an existing prototype behavior.

Before revising a screen, compare the prototype and current app at the same viewport width. Check entry points, order, empty and populated states, field defaults, picker and back behavior, and the result after saving. Capture changes in the parity matrix, including any intentional differences. The production app starts empty. Use isolated test fixtures to compare populated states.

## v0.5 interaction parity

| Workflow | Current behavior | Remaining reference behavior |
| --- | --- | --- |
| Home Hub | Search, Add item, Use / remove, Move item, reminders and root-space shortcuts | Out-of-place reminders and richer room presentation |
| Search | Dedicated mobile dialog, Items and Spaces filters, location code and location alias search, return from item detail to the query, filter and result scroll | Search history and item aliases |
| Stock actions | Select item then batch when needed. Single-batch items go directly to quantity or destination | Level and asset-specific actions |
| Add and restock | Contextual location, recent locations, same-name restock or save as new, categories, units, quantity stepper, date modes, per-lot shelf-life snapshots and atomic bulk add | Editable templates, opening rules and photos |
| Items | Search by name, alias and category; stock and category filters, result count, metadata and exact stock by batch | Location filter, photos and editing metadata |
| Spaces | Root cards with descendant item counts, Unassigned entry, parent path, add subspaces and see directly stored stock | Edit or move containers, full hierarchical codes, recent and favorite locations |
| Add location | Name, parent picker, type shortcuts, automatic sibling code, movable flag, optional alias and notes, and persistent action footer | Location photo |
| Activity | Record count, action filter, date, location and quantity for supported transactions | Remaining action types, attribution and legacy log import |
| Needs attention | Dedicated page, expiry and low-stock filters, location and quantity | Date unknown, out of place, warranty, maintenance and loan reminders |
| Settings | Household, Inventory management and Data & storage groups; local preferences and JSON backup | Category and template management, language switching and portable ZIP backups |

The reference layout now includes grouped Settings, action-filtered Activity, a dedicated Attention view, and a location form with a selectable parent and generated sibling codes. Existing location records can omit type and code. Household name, reminder window, and code visibility are stored as browser display preferences.

The Items view restores the prototype’s stock state filters and result count. The location picker can search by name, full path or code and open a matching location before selection.

## Release boundaries

Local-first remains the default. Household Workspace, invitations, pairing, roles and live sync belong to the opt-in cloud milestones. Pages and offline shell have been implemented. Installed PWA behavior still requires real-device acceptance.

Container changes retain stable IDs and only update the location record. The new parent cannot be the same location or any of its descendants. Stock and history keep their references, and the display path follows the current location tree.

When restocking, the item’s default expiry rule is reused with a new acquisition date. Calendar month estimates clamp to the last day of the destination month. Each batch retains its own rule and date. Restore validates the optional new fields and still accepts older backups.

## Handover v2 remediation

| Requirement / acceptance | Gap at review | Validation |
| --- | --- | --- |
| ADD-04 / A08 | No bulk-add entry, shared-location form, duplicate decisions or transaction | Implemented and tested. Invalid rows and unresolved duplicates reject the batch. A second-row write-path failure rolls back the first row. Explicit new items and restocks get individual events. |
| UX-05 / A03–A04 | Search retained query and filter, but remount reset result scroll | Implemented and tested in 320px Chromium. The search input stays anchored when results change, and return restores query, filter and results scroll. Android keyboard, system Back, IME and real-device acceptance are pending. |
| LOC-07 / A10 | Container reparent retains all IDs and contents; historical path audit remains incomplete | Covered by the existing reparent tests; old/new path activity remains pending |
| DATA-02 | v0.5 JSON is not imported by the current backup reader | Pending; requires explicit mapping for mixed stock modes, attachments and imported descriptive logs |
