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

Nail Gun (nail planks to the roof or to each other: hold a piece against something and fire), Sledgehammer (smash boards, pry nails loose), Plunger Gun (yank levers and objects), Grapple Gun (zip to HOOK HERE signs), Balloon Gun (float yourself or tie balloons to stuff), Sticky Dynamite (sticks to walls, then boom) and the Spring Pad.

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

1. `npm run build` (a fresh build is already committed in `dist/`).
2. Zip the **contents** of `dist/` (so `index.html` is at the root of the zip) and upload it as an HTML5 game in the CrazyGames developer portal.
3. The CrazyGames SDK v3 is loaded at runtime from `https://sdk.crazygames.com/crazygames-sdk-v3.js` (see `src/engine/sdk.js`). It hooks up:
   - `game.loadingStart / loadingStop` around boot,
   - `game.gameplayStart / gameplayStop` whenever play starts, pauses, or a menu opens,
   - `game.happytime` on job completion and milestones,
   - `ad.requestAd('midgame')` between jobs (throttled to one per 90 s) and `ad.requestAd('rewarded')` for “2× paycheck” and “rehire after getting fired”, with all audio muted during ads,
   - `data.getItem / setItem` for cloud saves (falls back to `localStorage`),
   - the `muteAudio` setting listener.
   If the SDK can't load (for example when running locally), the game keeps working with local saves and skips ads.

## Tech

Three.js rendering, Rapier physics (WASM), a custom signed‑distance‑field sculpting + surface‑nets mesher for seamless smooth characters and props (`src/engine/sdf.js`), procedural skinned animation, a fully synthesized WebAudio sound bank and music, and Vite for bundling. No external art or audio files are needed; fonts (Lilita One, Fredoka) are bundled.
