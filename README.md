# ECHO AR - The World Beyond Reality

An original, single-player, open-world 3D RPG for the mobile browser first, desktop second.
You explore the island of **Verdant Wilds**, scan creatures with the **ECHO Watch**, and carry
a whole world inside your wrist device.

This repository is built in milestones. **Milestone 1 (foundation) and Milestone 11
(optional AR and hand tracking modes) are complete. Milestones 2-10 are not built yet.**

---

## Current status: Milestones 1 + 11 (preview build)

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
  - **Echo Gate**: a glowing ancient ruin in the meadow.
  - Drifting light motes (fireflies) that glow brighter at night.
- **Play flow (standard 3D mode)**: press **PLAY** and the camera fades into a slow cinematic
  orbit over the meadow. Press **MENU** (or **Esc**) to return to the title screen.
  - **No camera permission is needed in this mode.** The game never asks for the camera
    or microphone unless you pick one of the optional modes below.
- **AR MODE (optional, Milestone 11)**:
  - The title screen checks for WebXR AR support. If the device does not support it, the
    button is disabled and says why. Nothing is requested without your action.
  - On a supported phone (Android Chrome with ARCore, HTTPS page), pressing **AR MODE**
    opens the browser's AR permission prompt. If you deny it or the session fails, the
    reason is shown and the game stays in standard 3D mode.
  - In AR, move the phone slowly to find a real surface. A reticle marks the spot. Tap the
    screen to place a small Echo Gate diorama there. Tap again to move it. **EXIT AR**
    ends the session and returns to the title screen.
  - The placed gate is fixed to the local AR space. It does not follow the surface with
    anchors, and objects are not hidden behind real furniture.
- **HAND TRACKING (optional, Milestone 11)**:
  - Pressing **HAND TRACKING** opens the camera prompt, then starts the front camera as a
    background with a hologram Echo Gate floating over it.
  - Hand tracking runs on the device with MediaPipe (the model files ship with this repo,
    nothing is uploaded). The tracked hand is drawn as a skeleton, and the current gesture
    is shown at the top:
    - **POINT**: aim your index finger at the Echo Gate to highlight it.
    - **PINCH**: touch thumb and index finger and move your hand to turn the gate.
    - **PALM**: hold an open palm to charge and send an echo pulse.
    - **HOLD**: any gesture kept steady for about 1 second fills the hold bar.
  - **EXIT** stops the camera and model, and returns to the title screen. If the camera
    is denied or no camera exists, the reason is shown and the game stays in 3D.
  - Touch always works: the only control this mode needs is the **EXIT** button.
- **Responsive UI**: title screen, HUD, AR overlay, and hand tracking overlay work on phone
  and desktop sizes, with safe-area padding.
- **Quality presets**: mobile and low-power devices get fewer props, lower pixel ratio, and
  no shadow maps. Desktop gets shadows and the full scene. Add `?quality=high` or
  `?quality=low` to the URL to force a preset.
- **Error handling**: if WebGL is not available, the app shows a clear message instead of
  a blank page. Permission denials show a short notice.

### What is not built yet

These belong to Milestones 2-10 and do **not** exist in the game yet:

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
- Rapier physics is planned for the player milestone and is not installed yet.

Because those systems do not exist yet, **AR MODE and HAND TRACKING work with the Echo Gate
and the environment preview, not with the full game.** The title screen has three working
buttons: **PLAY**, **AR MODE**, and **HAND TRACKING**. AR MODE is disabled (with the reason
shown) on devices that do not support WebXR AR. Nothing in the UI is a mock button.

---

## Requirements

- **Node.js 18 or newer** (Node 20+ recommended) and npm.
- A modern browser with WebGL 2 (Chrome, Edge, Firefox, Safari, or a phone browser).
- Optional, for AR MODE: an Android phone with ARCore, Chrome, and the page served over
  HTTPS (or `localhost`).
- Optional, for HAND TRACKING: a camera, WebGL 2, and the page served over HTTPS (or
  `localhost`).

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
   Browsers only allow camera and AR on secure pages, so a phone on a plain network
   address will still show the disabled AR button and may refuse the camera. Use HTTPS
   or a tunnel for phone testing of the optional modes.
5. Click **PLAY**. Click **MENU** or press **Esc** to go back to the title screen.
6. Optional: click **HAND TRACKING** on desktop or phone. Allow the camera. Show one hand.
   Press **EXIT** (or **Esc** on desktop) to leave.

### Other commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Copy the MediaPipe Wasm runtime, then start the live dev server on port 3000. |
| `npm run build` | Copy the Wasm runtime, type-check with TypeScript, and make the production files in `dist/`. |
| `npm run preview` | Serve the built `dist/` folder on port 4173 to test the real build. |
| `npm run typecheck` | Run TypeScript checks only. |
| `npm run copy:wasm` | Copy the MediaPipe vision Wasm files into `public/mediapipe/wasm` by hand. |

`dev` and `build` run the copy step automatically. `public/mediapipe/` is ignored by git;
it is rebuilt from `node_modules` each time.

### Test it

1. Run `npm run build`. It must finish with no errors.
2. Run `npm run dev` and open the page.
3. The loading ring says "Calibrating ECHO Watch..." and then the title screen appears over a
   slowly turning 3D island.
4. Check the two optional mode buttons:
   - On a desktop browser the AR button should be disabled with a short reason.
   - The hand tracking button should be enabled when a camera is available.
5. Click **PLAY**. A fade covers the screen and the view moves to a low camera over the
   meadow with the Echo Gate. The HUD shows "VERDANT WILDS", the world time, a MENU button,
   and a note that says Milestones 2-10 are not built yet.
6. Press **MENU** or **Esc**. The title screen returns.
7. Optional hand tracking test: click **HAND TRACKING**, allow the camera, and hold an open
   palm toward the camera for about one second. The gesture label should read **PALM** and
   the gate should flare with an echo pulse. Point with your index finger at the gate, or
   pinch and move your hand to rotate it. Press **EXIT** to stop the camera.
8. Optional AR test on an AR phone: open the page over HTTPS, click **AR MODE**, allow AR,
   move the phone slowly over a table or the floor, and tap to place the Echo Gate.
9. Optional: use your browser's device toolbar to open a phone viewport. The layout must fit
   and the scene must still render (lower quality is selected automatically).

---

## Project structure

```
index.html                  Page shell (viewport meta for mobile, loads src/main.ts)
package.json                Scripts and dependencies
tsconfig.json               TypeScript settings (strict mode)
vite.config.ts              Dev server and build settings
public/
  models/hand_landmarker.task   MediaPipe hand landmark model (Apache-2.0)
scripts/
  copy-mediapipe.mjs        Copies the MediaPipe vision Wasm files into public/ before dev/build
src/
  main.ts                   Entry point: creates the Game
  core/
    Game.ts                 Renderer, main loop, menu/play/AR/hand state, cameras, fader, notices
    quality.ts              Low/high quality presets and device detection
  world/
    noise.ts                Deterministic noise and random helpers
    Terrain.ts              Island height field, colors, terrain mesh
    Sky.ts                  Sky shader with sun disc and star field
    Water.ts                Animated sea shader
    TimeOfDay.ts            Day/night clock, sun direction, sky and light colors
    VerdantWilds.ts         Biome 01: combines terrain, sky, sea, light, forests, ruin
  ar/
    support.ts              WebXR AR and camera feature checks
    gateModel.ts            Small Echo Gate model used by the AR and hand scenes
    ArMode.ts               WebXR immersive-ar session, hit-test reticle, gate placement, overlay
    handGestures.ts         Hand landmark connections and the pinch/palm/point classifier
    HandMode.ts             Camera feed, MediaPipe hand tracking, gesture routing, holo scene
  interface/
    MainMenu.ts             Title screen, PLAY and optional mode buttons with support text
    Hud.ts                  In-game overlay: area, clock, menu button, preview note
    Notice.ts               Dismissible message banner for denials and fallbacks
    ScreenFader.ts          Loading and transition fade
  styles/
    main.css                All UI styling and responsive rules
```

Folders for the other milestones (`player`, `camera`, `creatures`, `watch`, `inventory`,
`crafting`, `progression`, `controls`) will be added when their systems are built.

## World architecture (for the next biomes)

- The world is described by a height function in `src/world/Terrain.ts`. Props are placed by
  reading that same function, so nothing floats and nothing sinks.
- `VerdantWilds` is one self-contained biome class: it owns its scene, sky, water, lights,
  and props. Future biomes (Emberlands, Frostveil, Crystal Depths, Skyreach, Ancient
  Expanse) can follow the same pattern and be loaded or streamed next to this one.
- `TimeOfDay` is shared logic. Every visual system reads its `state`, so sky, fog, water,
  and lights stay consistent when more biomes are added.

## How the optional modes work

- **Separate modes**: `Game` has four modes: `menu`, `playing` (standard 3D), `ar`, and
  `hand`. AR and hand tracking each build their own small Three.js scene. The Verdant Wilds
  scene is paused and hidden while they run, and resumes when they end. Standard 3D play
  never touches the camera or WebXR.
- **Permissions on demand**: support is checked at the title screen without asking for
  anything. The AR session or camera stream is requested only inside the button click, so
  the browser sees a real user action.
- **AR loop**: `ArMode` requests an `immersive-ar` session with `hit-test` and an optional
  `dom-overlay` (for the EXIT AR button and hints). Every XR frame it reads the hit-test
  result for the viewer and moves a reticle. A tap (`select`) copies the reticle pose to
  the gate group and plays a pop-in. If the session ends, fails, or is denied, `Game`
  returns to the 3D title screen and shows a notice.
- **Hand loop**: `HandMode` opens the front camera, loads
  `public/models/hand_landmarker.task` with the MediaPipe tasks-vision runtime (code-split
  so standard play does not download it), and runs detection on each new camera frame.
  `handGestures.ts` turns the 21 landmarks into `pinch`, `palm`, `point`, or `none` with
  simple distance rules, so no handedness or camera calibration is needed. `HandMode` maps
  those to the gate (raycast highlight, yaw/tilt, pulse energy) and tracks the hold timer.
- **Transparent canvas**: the renderer is created with `alpha: true`. In hand mode the
  clear color alpha is set to 0 so the camera video behind the canvas shows through.

## Performance notes

- Trees, rocks, and bushes use `InstancedMesh` (one draw call per shape, not per object).
- Low quality turns off shadows, uses fewer props, and limits the pixel ratio to 1.25.
- Particle count for light motes is capped by the quality preset.
- The scene renders only when the tab is visible (standard requestAnimationFrame behavior).
- MediaPipe and its Wasm runtime load only when HAND TRACKING is selected, and the model
  uses the CPU delegate for wide device support. Hand tracking runs on each new camera frame
  and draws a simple scene, which keeps it light.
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
11. **Milestone 11 - Optional hand tracking and WebXR AR** (done, as separate modes on the
    preview build).

## Licenses and originality

All names, creatures, lore, UI, and art are original to ECHO AR. The project uses the
open-source Three.js library (MIT) and Vite (MIT). Hand tracking uses
`@mediapipe/tasks-vision` and the MediaPipe hand landmark model (Apache-2.0). No protected
characters or assets are used.
