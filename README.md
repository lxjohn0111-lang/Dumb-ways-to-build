# Hard Hat Havoc

A goofy first‑person construction‑crew physics game for the browser, built for **CrazyGames** with the **CrazyGames HTML5 SDK v3** integrated.

You and your little crew of hard‑hat workers take on ridiculous skyscraper construction jobs. Cross rooftops by nailing plank bridges, smashing boarded doors, blasting brick walls, floating up on balloons, grappling across huge gaps, riding lifts and crane platforms, yanking drawbridge levers and weighing down pressure plates — or die trying (gravity usually wins). Every job pays cash and adds floors to **Havoc Tower**, your crew's own 100‑floor skyscraper.

The game drops you straight into a job the moment it loads; menus only appear when you leave gameplay.

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move / look | WASD + mouse | left stick + drag |
| Jump (let go of balloons) | Space | JUMP |
| Sprint | Shift | push stick to the edge |
| Use tool | Left mouse | big action button (shows NAIL, SMASH, YANK...) |
| Grab / drop | E or right mouse | GRAB |
| Throw held object | Q | THROW |
| Rotate held object | R (T flips) | ROT |
| Hold distance | Mouse wheel | |
| Select tool | 1–7 | TOOL button, or tap a hotbar slot |
| Photo | C | camera button |
| Pause / menu | Esc or P | pause button |

The HUD, touch controls and menus scale to the screen, so the game fits landscape and portrait phones, tablets and small embeds. On touch screens, hints name the on-screen buttons instead of keys.

## Tools

Nail Gun (nail planks to the roof or to each other: hold a piece against something and fire), Sledgehammer (smash boards, pry nails loose), Plunger Gun (yank levers and objects), Grapple Gun (zip to HOOK HERE signs), Balloon Pump (float yourself or tie balloons to stuff), Dynamite (throw it, it sticks to walls, then boom) and the Spring Pad.

## Progression

- **Short term:** objectives in each job, 3 stars per job (finish, beat par time, no accidents), 3 hidden golden bolts per job, cash and XP rank‑ups.
- **Long term:** build **Havoc Tower** to 100 floors. Every star, bolt, overtime shift and daily contract adds floors; milestones unlock hats, outfits, crew members and perks along the way, and a golden spire tops it off.
- **Meta:** 4 districts of handcrafted jobs, endless Overtime shifts with random modifiers, a Daily Contract (double pay), the Locker (customise your worker), Crew hiring, the Tool Shop (upgrades) and random funny events mid‑job (pigeon hat thieves, falling pianos, UFOs, disco breaks, surprise inspections, bolt rain and more).

## Running locally

```bash
npm install
npm run dev      # http://localhost:5173  (add ?debug to expose window.ctx and skip pointer lock)
npm run build    # production build into dist/
npm run preview  # serve the production build
```

## Uploading to CrazyGames

The ready-to-upload package is in [`crazygames-upload/`](crazygames-upload/):

| File | What it is |
| --- | --- |
| `hard-hat-havoc-crazygames.zip` | the game: a zip with **one file**, `index.html`, which holds all code, physics WASM, fonts and styles inline |
| `hard-hat-havoc-landscape-1920x1080.mp4` | landscape preview video (16:9, 1920×1080) |
| `hard-hat-havoc-portrait-1080x1620.mp4` | portrait preview video (2:3, 1080×1620) |
| `store-text.md` | short description and controls text for the portal |

To rebuild the zip after changing the game:

```bash
npm run build:crazygames   # vite build + scripts/build-crazygames.mjs
```

`scripts/build-crazygames.mjs` inlines the built JS and CSS (fonts become data URIs) into a single `index.html` and writes the zip. Pass `--html` to also write `crazygames-upload/index.html` for local testing.

The CrazyGames SDK v3 is the only outside file: it is loaded from `https://sdk.crazygames.com/crazygames-sdk-v3.js`, the official SDK address (see `src/engine/sdk.js`). The game uses:

- `game.loadingStart / loadingStop` around boot,
- `game.gameplayStart / gameplayStop` whenever play starts, pauses, or a menu opens,
- `game.happytime` on job completion and milestones,
- `ad.requestAd('midgame')` between jobs (throttled to one per 90 s) and `ad.requestAd('rewarded')` for “2× paycheck” and “rehire after getting fired”, with all audio muted during ads,
- the **Data module** (`data.getItem / setItem`) for all saving, for guests and logged-in players alike. An old `localStorage` save is moved into the Data module once and then removed. Pending saves are flushed when the tab is hidden or closed, and the save is reloaded when the player logs in or out (`user.addAuthListener`),
- the `muteAudio` setting listener.

If the SDK can't load (for example when running locally), the game keeps working with `localStorage` saves and skips ads.

## Tech

Three.js rendering, Rapier physics (WASM), a custom signed‑distance‑field sculpting + surface‑nets mesher for seamless smooth characters and props (`src/engine/sdf.js`), procedural skinned animation, a fully synthesized WebAudio sound bank and music, and Vite for bundling. No external art or audio files are needed; fonts (Lilita One, Fredoka) are bundled.
