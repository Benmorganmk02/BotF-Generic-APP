# BotV App (Blades of the Valorous) — project rules

## Identity
- **BotV** ("Blades of the Valorous") is set in the owner's **own original fantasy world** (e.g. Malconia, with
  Krönur / Algeir / Skøl currency).
- The repo is named `BotF-Generic-APP` for historical reasons, but **this is BotV**.
- Stack: Vite + React + TypeScript + Tailwind, with Supabase (`supabase/` holds the SQL).

## No Star Wars content (very important, for copyright reasons)
- This app must **never** contain Star Wars names, terms, lore or assets: no Force, Jedi, Sith, lightsabers,
  Star Wars species, factions, planets, ships or characters, and no "Star Wars" text.
- **BotF** (the `Balance-of-the-Force` repo; `BotF-App` is its old Zite copy) is a **separate** Star Wars app. Keep the two apart.
- BotF and BotV share **one Supabase project** (shared logins). BotV's tables are in the `public` schema; BotF's are in
  `botf`. Never touch the `botf` schema from here.
- Only work on this repo when the user says **BotV**. If it's not clear which app they mean, ask.
- Never edit, sync or merge the two repos automatically.
- **Moving something from BotF to BotV** (only when the user asks): carry over only the mechanics and code structure.
  Rename or remove anything Star Wars-specific, and before finishing, search the changes for Star Wars terms.
  List anything uncertain for the user to check.

## Working across phone and computer
See `SYNCING.md`. GitHub is the master copy. Cloud sessions work on a `claude/...` branch, never directly on `main`.

## Version numbers
- The app shows "BotV x.y.z" in the bottom-left corner of every page. The number lives in **one place**: `"version"` in
  `package.json` (read at build time in `vite.config.ts`, shown by `src/components/AppVersion.tsx`).
- **x = public release.** 0 means not fully public yet. Only the user decides when this goes up.
- **y = major update:** new or changed tabs, the battle map, a whole new system or page. Reset z to 0.
- **z = smaller update:** weapon components, small additions, fixes, background work.
- Started at 0.1.0 on 2026-12-02. Bump the number in the same branch as the change, before asking to merge, and tell
  the user the new number. BotV and BotF keep separate version numbers.
