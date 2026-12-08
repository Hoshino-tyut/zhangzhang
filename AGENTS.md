# AGENTS.md

## Scope
- This checkout is the source of 「账账」, a customized ezBookkeeping. Keep project rules here; keep progress notes in Obsidian.
- Keep the mobile receipt interface scoped to the default overview layout. Preserve the alternative layouts, standalone routes, and desktop behavior unless asked to change them.
- Overview, transaction calendar, statistics, and accounts share one mobile shell. Keep the dock steady and allow tab switching while statistics load. Put global Settings only at the top right.
- Preserve the paper receipt drag: preview as the pointer moves, stop on release, and keep a tap opening the receipt.

## Checks
- Run `npm test` and `npm run build` for frontend changes. Run `vue-tsc --noEmit` for TypeScript or Vue changes.
- Verify mobile interactions in the isolated demo at narrow and normal phone widths. Do not deploy to the formal service or touch real ledger data, credentials, or storage/cache identifiers for UI-only work.
- Keep commits scoped to the task. Do not include preview builds, demo credentials, or Obsidian notes. Do not push to the upstream repository without explicit approval.
