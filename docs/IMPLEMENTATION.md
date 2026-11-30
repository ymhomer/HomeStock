# Local release scope

- Home Hub, Items, Spaces, Activity and Settings move from the prototype into the Ionic shell.
- The first usable release covers exact stock, separate lots, nested spaces, use, restock, transfer, date and low-stock reminders, and versioned JSON backup.
- Legacy migration, bulk add, approximate stock, assets, photos, stocktake, opening rules, templates, local profiles and ZIP backups remain parity work. Keep the original prototype and its exports for migration. Accounts and cloud sharing remain separate milestones.

## v0.5 interaction parity

| Workflow | Current behavior | Remaining reference behavior |
| --- | --- | --- |
| Home Hub | Search, Add item, Use / remove, Move item, reminders and root-space shortcuts | Out-of-place reminders and richer room presentation |
| Search | Dedicated mobile dialog, Items and Spaces filters, return from item detail to the search term | Search history, codes and aliases |
| Stock actions | Select item then batch when needed. Single-batch items go directly to quantity or destination | Level and asset-specific actions |
| Add and restock | Contextual location, hierarchical picker, same-name restock or save as new | Bulk add and templates |
| Spaces | Browse by parent path, add subspaces and see directly stored stock | Move containers, full hierarchical codes and editing existing location types |

The reference layout now includes grouped Settings, action-filtered Activity, a dedicated Attention view, and a location form with a selectable parent and generated sibling codes. Existing location records can omit type and code. Household name, reminder window, and code visibility are stored as browser display preferences.
