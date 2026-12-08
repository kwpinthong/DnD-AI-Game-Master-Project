#!/bin/sh
# ISK-166: one-off batch of the review-fix screenshots (C4, C5, C7), full page. Run from the repo root.
shot() { pnpm shots -- "$@" --full 2>&1 | tail -n 3; }
O=docs/evidence/shots/ISK-148
for s in admin-login admin-login-error admin-usage admin-usage-mobile; do shot --screen ai-usage --scenario $s --out $O; done
O=docs/evidence/shots/ISK-150
shot --screen game-data --scenario game-data-ability --out $O --click Ability
shot --screen game-data --scenario game-data-status --out $O --click Status
shot --screen game-data --scenario game-data-npc --out $O --click NPC
O=docs/evidence/shots/ISK-151
shot --screen learning-library --scenario normal --out $O
shot --screen learning-library --scenario npc-library --out $O
shot --screen vote-review --scenario normal --out $O
shot --screen vote-review --scenario style-review --out $O
shot --screen admin-feedback --scenario normal --out $O
O=docs/evidence/shots/ISK-149
shot --screen admin-games --scenario admin-games --out $O
shot --screen admin-games --scenario admin-games-closing --out $O
shot --screen admin-games --scenario admin-games-members --out $O
