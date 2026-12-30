# ECHO AR - The World Beyond Reality

An original, single-player, open-world 3D RPG for the mobile browser first, desktop second.
You explore the island of **Verdant Wilds**, scan creatures with the **ECHO Watch**, and carry
a whole world inside your wrist device.

This repository is being built in milestones. **Milestone 1 is complete.**

---

## Current status: Milestone 1

### What works now

- **Project setup**: Vite + TypeScript + Three.js. One command to run, one command to build.
- **Title screen**: animated ECHO AR logo, working **PLAY** button, short loading screen.
- **3D world (Verdant Wilds)**:
  - A procedural island: rolling hills, mountains, meadow, sandy shoreline, and sea.
  - Forests (low-poly conifers and broadleaf trees), bushes, and rocks. All placed with
    GPU instancing, so 500+ props need only a few draw calls.
  - Animated water with waves, glints, and distance fog.
  - Gradient sky shader with a sun disc, plus a star field at night.
  - Day/night cycle (one full day takes 5 minutes): sun, moonlight, sky, fog, water color,
    and ambient light follow the clock. The HUD shows the world time.
  - **Echo Gate**: a glowing ancient ruin in the meadow. It is a visual landmark for now.
  - Drifting light motes (fireflies) that glow brighter at night.
- **Play flow**: press **PLAY** and the camera fades into a slow cinematic orbit over the
  meadow. Press **MENU** (or **Esc**) to return to the title screen.
- **Responsive UI**: title screen and HUD work on phone and desktop sizes, with safe-area
  padding. The HUD has a small note that explains this is an environment preview.
- **Quality presets**: mobile and low-power devices get fewer props, lower pixel ratio, and
  no shadow maps. Desktop gets shadows and the full scene. Add `?quality=high` or
  `?quality=low` to the URL to force a preset.
- **Error handling**: if WebGL is not available, the app shows a clear message instead of
  a blank page.
- **No camera permission is needed.** The game never asks for the camera or microphone.

### What is not built yet

These belong to later milestones and do **not** exist in the game yet:

- Player character, movement, collision, stamina, health (Milestone 2).
- Orbit camera, first-person camera, V-key / button camera switch (Milestone 2).
- Mobile joystick and touch camera controls (Milestone 3).
- Creatures, spawns, and AI behaviors (Milestone 4).
- ECHO Watch, scanner, capture rules, and coin states (Milestone 5).
- Summoning animation, portal, and recall (Milestone 6).
- Inventory, quick slots, and Creature Book (Milestone 7).
- Master Tool Bench and Soul Repairer (Milestone 8).
- Level, XP, scriptures, market, quests, and IndexedDB saves (Milestone 9).
- Extra biomes, weather, LOD systems, and final polish (Milestone 10).
- Optional hand tracking and WebXR AR modes (Milestone 11).
- Rapier physics is planned for the player milestone and is not installed yet.

The only button on the title screen is **PLAY**, and it works. Nothing in the UI is a mock
button. The "MENU" button, the note close button, and Esc all work.

---

## Requirements

- **Node.js 18 or newer** (Node 20+ recommended) and npm.
- A modern browser with WebGL 2 (Chrome, Edge, Firefox, Safari, or a phone browser).

## Install and run (beginner friendly)

1. Open a terminal in this project folder.
2. Install the packages (only needed once, and again after an update):

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the address it prints, normally <http://localhost:3000>.
   On a phone in the same network, open the "Network" address that Vite prints.
5. Click **PLAY**. Click **MENU** or press **Esc** to go back to the title screen.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the live dev server on port 3000 (all network interfaces). |
| `npm run build` | Type-check with TypeScript and make the production files in `dist/`. |
| `npm run preview` | Serve the built `dist/` folder on port 4173 to test the real build. |
| `npm run typecheck` | Run TypeScript checks only. |

### Test it

1. Run `npm run build`. It must finish with no errors.
2. Run `npm run dev` and open the page.
3. The loading ring says "Calibrating ECHO Watch..." and then the title screen appears over a
   slowly turning 3D island.
4. Click **PLAY**. A fade covers the screen and the view moves to a low camera over the
   meadow with the Echo Gate. The HUD shows "VERDANT WILDS", the world time, and a MENU button.
5. Close the note with its **x** button.
6. Press **MENU** or **Esc**. The title screen returns.
7. Optional: wait a few minutes and watch the sun set and stars appear. The clock in the HUD
   follows the cycle.
8. Optional: use your browser's device toolbar to open a phone viewport. The layout must fit
   and the scene must still render (lower quality is selected automatically).

---

## Project structure

```
index.html                  Page shell (viewport meta for mobile, loads src/main.ts)
package.json                Scripts and dependencies
tsconfig.json               TypeScript settings (strict mode)
vite.config.ts              Dev server and build settings
src/
  main.ts                   Entry point: creates the Game
  core/
    Game.ts                 Renderer, main loop, menu <-> game state, cameras, fader
    quality.ts              Low/high quality presets and device detection
  world/
    noise.ts                Deterministic noise and random helpers
    Terrain.ts              Island height field, colors, terrain mesh
    Sky.ts                  Sky shader with sun disc and star field
    Water.ts                Animated sea shader
    TimeOfDay.ts            Day/night clock, sun direction, sky and light colors
    VerdantWilds.ts         Biome 01: combines terrain, sky, sea, light, forests, ruin
  interface/
    MainMenu.ts             Title screen and PLAY button
    Hud.ts                  In-game overlay: area, clock, menu button, milestone note
    ScreenFader.ts          Loading and transition fade
  styles/
    main.css                All UI styling and responsive rules
```

Folders for the next milestones (`player`, `camera`, `creatures`, `watch`, `inventory`,
`crafting`, `progression`, `controls`, `ar`) will be added when their systems are built.

## World architecture (for the next biomes)

- The world is described by a height function in `src/world/Terrain.ts`. Props are placed by
  reading that same function, so nothing floats and nothing sinks.
- `VerdantWilds` is one self-contained biome class: it owns its scene, sky, water, lights,
  and props. Future biomes (Emberlands, Frostveil, Crystal Depths, Skyreach, Ancient
  Expanse) can follow the same pattern and be loaded or streamed next to this one.
- `TimeOfDay` is shared logic. Every visual system reads its `state`, so sky, fog, water,
  and lights stay consistent when more biomes are added.

## Performance notes (Milestone 1)

- Trees, rocks, and bushes use `InstancedMesh` (one draw call per shape, not per object).
- Low quality turns off shadows, uses fewer props, and limits the pixel ratio to 1.25.
- Particle count for light motes is capped by the quality preset.
- The scene renders only when the tab is visible (standard requestAnimationFrame behavior).
- Target is 30 FPS on mobile. Measure on your own device; real phone FPS has not been
  measured yet.

## Roadmap

1. **Milestone 1 - Foundation** (done): project, title screen, 3D environment, Play flow.
2. Milestone 2 - Player character, movement, physics, both cameras and camera switch.
3. Milestone 3 - Mobile touch controls and the first biome gameplay loop.
4. Milestone 4 - Creatures, data registry, health and sanity, behaviors.
5. Milestone 5 - ECHO Watch, scanner, capture rules, coin states.
6. Milestone 6 - Summoning sequence, portal, recall.
7. Milestone 7 - Inventory (36 slots with 4 quick slots) and Creature Book.
8. Milestone 8 - Master Tool Bench and Soul Repairer.
9. Milestone 9 - Progression, scriptures, market, quests, IndexedDB saves.
10. Milestone 10 - More biomes, weather, LOD, polish.
11. Milestone 11 - Optional hand tracking and WebXR AR.

## Licenses and originality

All names, creatures, lore, UI, and art are original to ECHO AR. The project uses the
open-source Three.js library (MIT) and Vite (MIT). No protected characters or assets are used.
