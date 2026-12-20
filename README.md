# Still Air — Soar the Ridge

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/zetinhere/best-flight-game-20261220-1200-v2/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/zetinhere/best-flight-game-20261220-1200-v2/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

A thermal-and-ridge soaring game with no engine at all, built for the
[make.fun best flight game bounty](https://make.fun/c/best-flight-game-20261220-1200).

You fly the 18 m sailplane *D-AUREL* over the Aurel Valley: a meadow
strip beside the village of Brunn, a lake in the south-west, pine
slopes, rock and snow. There is no throttle to hide behind. Height is
earned by circling in thermals under the cumulus (birds mark the
strong cores, the variometer sings as the climb builds) and by running
the ridge-lift band where the west wind pours up the sunlit slope —
then spent on distance, turnpoints, and a landing in the target rings,
airbrakes out, judging the last of your energy height.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. No build step, no network requests, no assets:
the valley, the sailplane and every sound are procedural.

- **A / D or arrows** — bank and turn (hold the mouse to steer too)
- **W / S** — pull to climb and slow, push to dive and run
- **SPACE (hold)** — airbrakes, for spending height on final approach
- **P** pause · **R** restart · **1–3** pick task · **M** mute

Three tasks: *First Thermal* (midday, climb to 4,700 ft and land in
the rings), *Ridge Runner* (afternoon west wind, north turnpoint and
home), *Evening Glass* (dying lift at dusk, lake turnpoint, top up,
slip home). The HUD keeps heading, knots and altitude tapes, a big
variometer dial, energy height, a task card and a valley minimap with
cumulus, turnpoint and rings lit at all times. Land short on the
meadow with the task unfinished and the winch crew relaunches you;
land in a field, the lake or the mountainside and the flight is over.

## Layout

- `game/` — the static game (`index.html`, `style.css`, `src/` modules:
  `world.js` valley, tasks and lift, `flight.js` energy flight model,
  `render.js` chase-view alpine renderer, `hud.js` instruments and
  overlays, `audio.js` procedural variometer and wind, `main.js`
  director and screenshot staging)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
  (kit copy, unchanged)
- `serve.ts` — local static server for `game/`
- `screenshots/` — four real renders of the game at 1280×720

MIT licensed. Original code, art, names and sounds.
