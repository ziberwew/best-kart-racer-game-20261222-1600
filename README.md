# Slipstream GP — best-kart-racer-game-20261222-1600

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/ziberwew/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/ziberwew/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Slipstream GP** is an original 8-kart arcade racer in a single canvas page:
two hand-laid circuits (Sunset Bay and Neon Harbor), each with a signed
shortcut chord, kerbs, boost pads and item-crate rows; seven AI rivals that
follow a smoothed racing line, drift corners, dodge slicks and spend items
with intent; five comeback-weighted items (Turbo Canister, Seeker Orb,
Gum Slick, Aegis Bubble, Magnet Coil); two-tier drift boosts; a 3-lap race
with countdown, live standings, minimap, lap counter and a finish podium.
All art, names and sounds are original and generated in code — no assets,
no library, no network request.

## Play

Serve `game/` with any static server and open `index.html`:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

- **WASD / arrows** drive · **Shift/Space** drift (release for boost)
- **E or click** use item · holding the mouse accelerates and steers
- **P** pause · **R** restart · **1/2** switch track · **M** mute

The race auto-starts after a 3-2-1 countdown; until your first keypress a
demo driver holds the wheel, so the grid is alive the moment it loads.

## Source layout

| File | Job |
| --- | --- |
| `game/src/config.js` | race format, roster, item catalogue, track layouts, tuning |
| `game/src/track.js` | centreline spline, racing line, shortcut, surface/lap queries |
| `game/src/karts.js` | kart state and the drift/grip/boost driving model |
| `game/src/items.js` | item boxes, comeback roll, projectiles and slicks |
| `game/src/ai.js` | rival drivers: racing line, corner speed, item intent |
| `game/src/race.js` | lap/finish detection, classification, slipstream draft |
| `game/src/input.js` | keyboard + mouse driving and one-shot actions |
| `game/src/render.js` | pre-rendered circuit, karts, items, particles |
| `game/src/hud.js` | position/lap, standings, minimap, item slot, podium |
| `game/src/audio.js` | synthesised engine, beeps and item sounds |
| `game/src/main.js` | race director: simulation loop, camera, banners |

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with
`buildDossier` from `vendor/makefun-game.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ecrey62w&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
