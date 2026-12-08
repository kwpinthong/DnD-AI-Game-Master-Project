# Testing

| Kind | Command | Notes |
|---|---|---|
| unit | `pnpm test` | vitest only. Never runs Playwright (`e2e/*.e2e.ts` are not `*.test.ts`). |
| e2e | `pnpm e2e -- <spec>` | e.g. `pnpm e2e -- create-game.e2e.ts`. |
| ดูภาพ | `pnpm shots -- --screen <ScreenId> --scenario <id>` | e.g. `pnpm shots -- --screen play-feed --scenario normal`. |

Both run headless in Playwright's own chromium (no Chrome extension, no user Chrome), from PowerShell or Git Bash.
First time on a machine: `pnpm install` then `pnpm e2e:install` (downloads chromium).

## `pnpm e2e -- <spec>`

`playwright.config.ts` boots the real server on port 3100 (`AI_PROVIDER=mock`, create code `e2e-create-code`, a throw-away
SQLite file in the OS temp dir) and vite on port 5174 (proxy to 3100), runs `e2e/<spec>`, then stops both.
Ports must be free (`reuseExistingServer` is off). Specs live in `e2e/*.e2e.ts`; import `E2E_CREATE_CODE` from
`playwright.config.ts` for the create code. `e2e/create-game.e2e.ts`: home, สร้างเกม, ห้องรอ.
Failure output (traces, `error-context.md`) goes to `test-results/` (gitignored).

## `pnpm shots -- --screen <ScreenId> --scenario <id>`

Starts vite with `VITE_MOCK=1` on port 5175 (no server needed), opens `/dev/gallery?screen=&scenario=` and writes
`docs/evidence/shots/<screen>-<scenario>-mobile.png` (390x844) and `-desktop.png` (1366x768); the image size equals the viewport.
`<ScreenId>` is an id from `packages/protocol/src/contract/registry.ts` (play screens are `play-feed`, `play-place`, ...;
there is no bare `play`), scenarios are in `apps/web/src/mock/scenarios.ts`. An unknown id exits 1 with no file.
