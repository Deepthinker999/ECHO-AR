# ECHO AR - The World Beyond Reality

An original, single-player, open-world 3D RPG for the mobile browser first, desktop second.
You are a Wayfinder on the island of echoes. Explore six biomes, scan and capture wild
creatures with the **ECHO Watch**, summon companions through portals, craft at the camp,
mend broken coins, and uncover the lore of the keepers.

**All eleven milestones are built (Milestones 1–11).** The game runs in the browser with
Three.js, Rapier physics (WebAssembly) and IndexedDB saves. AR mode and hand tracking are
optional extra modes and never ask for a camera unless you pick them.

---

## What is in the game

### Milestone 1 - Foundation
- Vite + TypeScript + Three.js project, one command to run and one to build.
- Animated ECHO AR title screen with a slow orbit over Verdant Wilds.
- Procedural island, forests, rocks, sea, sky, day/night cycle (one day = 5 minutes),
  Echo Gate ruin, light motes, and quality presets for phone and desktop.

### Milestone 2 - Player, movement, physics, cameras
- Low-poly Wayfinder character with walk, sprint, jump and idle animation.
- **Rapier** character controller: a capsule that walks on the terrain mesh and collides
  with trees, rocks, crystals, pillars, the Echo Gate and the camp stones. Deep water and
  the island edge block movement.
- Third-person follow camera and first-person camera. Switch with **V** or the **CAM**
  button. Drag to look, mouse wheel to zoom.
- Health, stamina, sprint drain, jump, fall-safe ground snaps, and gear effects
  (Trail Boots make you faster and use less stamina; Echo Lantern lights the dark).

### Milestone 3 - Touch controls and the core loop
- On touch devices: a real on-screen joystick, drag-to-look on the 3D view, RUN and JUMP
  buttons, and on-screen buttons for every action. **Touch is always the fallback.**
- Core loop: explore > gather resources > scan creatures > calm them with a pulse >
  capture them with an Echo Prism > craft gear > summon a companion > mend coins at the
  Soul Repairer > sell at the market > travel to new biomes > complete quests.

### Milestone 4 - Creatures, registry, health and behaviors
- **18 original species**, three for each of six biomes, each with its own procedural
  model, colors, lore, rarity, temperament, health, speed, attack and capture ease.
- Wild creatures wander, shy creatures flee, guardians and fierce creatures chase and
  attack when their calm is high, and calm creatures approach gently.
- Every wild creature has **health** and **calm** (sanity). Calm recovers when you give
  the creature space. A creature calmed below 26 stops fighting. Shaded creatures appear
  with a dark echo aura and are harder to capture; their coins start **Fractured**.
- Health 0 sends you back to the biome camp with some echoes lost. Wild creatures respawn.

### Milestone 5 - ECHO Watch, scanner, capture, coin states
- The watch picks the creature nearest the centre of view (up to 18 m).
- **Hold SCAN (Q)** for about 1.2 s to identify a creature. Scanning adds it to the
  Creature Book and shows its health, calm and live capture chance.
- **PULSE (R)** sends a calming ring (7 m) that lowers calm by 22 and costs stamina.
- **CAPTURE (C)** uses one Echo Prism. It only works on a scanned creature.
  Capture chance = base 32% + calm up to 42% + weak health up to 22% + species ease +
  gear bonus (Echo Resonator +15%), clamped to 8–95%. Failing raises the creature's calm.
- Coins have states: **Dormant** (new) > **Awake** (summoned) > **Fractured** (hurt or
  shaded) > **Radiant** (mended at the Soul Repairer).

### Milestone 6 - Summoning, portal, companion, recall
- **SUMMON (F)** opens a portal in front of you: spinning rings, a light pillar and
  rising sparks. When it finishes, the creature appears as your companion.
- The companion follows you, fights hostile wild creatures on its own, and heals slowly
  beside you. **RECALL (F)** returns it to its coin. If it is knocked out, it becomes
  Fractured and needs the Soul Repairer.
- When you own several creatures, the quick SUMMON button picks your strongest coin;
  open the **Creature Book (N)** to summon a specific one.

### Milestone 7 - Inventory and Creature Book
- **36-slot bag** plus a **4-slot quick belt**. Stacks merge up to each item's limit.
  Select a bag slot, then another to swap stacks. Select a quick slot, then assign a bag
  item to it. Use the selected quick item with **G** or **USE**.
- **Creature Book**: all 18 species, discovered entries with lore and stats, your coins
  for each species with coin state, level and health, and a **Scriptures** tab with eight
  lore tablets.

### Milestone 8 - Master Tool Bench and Soul Repairer
- **Master Tool Bench** (camp): seven recipes — Echo Prism, Warm Loaf, Frost Tonic,
  Echo Charm, Trail Boots, Echo Lantern and Echo Resonator. Gear works while carried.
- **Soul Repairer** (camp): mends one coin to Radiant for 2 Echo Crystals and 1 Prism
  Shard, fully heals it and raises its health by 20%. Shaded and downed creatures need it.

### Milestone 9 - Progression, scriptures, market, quests, saves
- XP and levels. Each level raises maximum health and stamina. Captures, scans,
  quests, crafting, repairs and defeats grant XP.
- **Market stall** (camp): buy prisms, food, tonics and berries; sell resources for
  echoes.
- **Eight quests**: First Contact, A Coin in Hand, Answer the Call, Tools of the Trade,
  Mend the Echo, Words of the Ancients, Beyond the Wilds, Keeper of the Wilds. Rewards are
  granted as soon as a goal is reached. **J** or the quest tracker opens the quest log.
- **Eight lore scriptures** hidden in the biomes; collect them for XP and read them in
  the Book.
- **IndexedDB saves** (one slot): the game autosaves every 12 seconds and at key moments,
  and saves on pause or when you return to the title screen. When a save exists, the
  title screen offers **CONTINUE** and **NEW GAME**. The save holds player position,
  biome, clock, health, inventory, quick belt, coins, companion, counters, claimed quests,
  scriptures, visited biomes, XP, level and echoes.

### Milestone 10 - More biomes, weather, LOD, polish
- **Six biomes**, each a separate Three.js scene with its own terrain, palette, sky and
  water colors, props, resources, creatures, scriptures and weather:
  1. Verdant Wilds - camp, Echo Gate, Master Tool Bench, Soul Repairer, market, Waygate.
  2. Emberlands - hot rock, glowing water, cinder trees and ember crystals.
  3. Frostveil - snowfields, blue pines, ice spikes and frost blooms.
  4. Crystal Depths - violet cavern rock and giant glowing crystals.
  5. Skyreach - pale highlands with stone pillars and golden trees.
  6. Ancient Expanse - ochre ruins, obelisks and waking guardians.
- Travel between biomes through the **Waygate** in camp. The world clock keeps running
  and your companion returns to its coin.
- **Weather**: each biome cycles through its own weather every 70–120 seconds (rain, mist,
  snow, blizzard, ash, ember wind, shard drift, high wind, dust storm) with particles,
  fog and light changes. HUD shows the current weather.
- **LOD and performance**: low quality halves prop counts and weather particles, removes
  shadows and limits pixel ratio; creatures beyond 55 m hide small detail parts and run
  their AI at 5 Hz; biomes are built only when first visited; the hand tracking model is
  code-split and loads only when selected.

### Milestone 11 - Optional hand tracking and WebXR AR
- **AR MODE**: checks `navigator.xr` support, asks for AR only after you press the
  button, handles denial, and falls back to standard 3D. Placing the Echo Gate diorama
  uses WebXR hit-test. Needs an ARCore Android phone with Chrome and HTTPS.
- **HAND TRACKING**: front camera, MediaPipe hand landmarks on the device, and gesture
  controls for a hologram Echo Gate (POINT highlight, PINCH rotate, PALM hold = pulse).
  Camera denial falls back to 3D.
- Both modes work as separate preview modes around the Echo Gate model; they are **not
  yet connected to the full gameplay** (creatures, inventory and quests).

---

## Requirements

- **Node.js 18 or newer** (Node 20+ recommended) and npm.
- A modern browser with WebGL 2 (Chrome, Edge, Firefox, Safari, or a phone browser).
- Optional, for AR MODE: an Android phone with ARCore, Chrome, and the page served over
  HTTPS (or `localhost`).
- Optional, for HAND TRACKING: a camera, WebGL 2, and the page served over HTTPS (or
  `localhost`).

## Install and run

1. Open a terminal in this project folder.
2. Install packages (needed once, and again after an update):

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the address it prints, normally <http://localhost:3000>.
   On a phone in the same network, use the "Network" address Vite prints. Browsers only
   allow camera and AR on secure pages, so the optional modes need HTTPS or localhost.
5. Press **PLAY**. When a save exists, **PLAY** becomes **CONTINUE**.
6. Press **Esc** or **MENU** for the pause panel (Resume, Save Now, Save & Title).

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Copy the MediaPipe Wasm runtime, then start the live dev server on port 3000. |
| `npm run build` | Copy the Wasm runtime, type-check, and make the production files in `dist/`. |
| `npm run preview` | Serve the built `dist/` folder on port 4173. |
| `npm run typecheck` | Run TypeScript checks only. |
| `npm run copy:wasm` | Copy the MediaPipe vision Wasm files into `public/mediapipe/wasm` by hand. |

`dev` and `build` run the copy step automatically. `public/mediapipe/` is ignored by git.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys | Left joystick |
| Look | Drag on the 3D view | Drag on the 3D view |
| Zoom (third person) | Mouse wheel | - |
| Sprint | Hold Shift | Hold RUN |
| Jump | Space | JUMP |
| Switch camera | V or CAM button | CAM button |
| Interact (stations, nodes, scriptures, Waygate) | E | Tap the prompt or action |
| Scan (hold) | Hold Q | Hold SCAN |
| Pulse (calm creatures) | R | PULSE |
| Capture | C | CAPTURE |
| Summon / recall | F | SUMMON / RECALL |
| Use quick item | 1–4 select, G use | Tap quick slot, USE |
| Bag / Book / Quests | B / N / J | BAG / BOOK / quest tracker |
| Pause | Esc | MENU |

On desktop the ECHO Watch targets the creature nearest the centre of the screen. On
touch the same rule applies: point the camera at the creature, then hold SCAN.

## Quick start guide

1. In camp, open the **Master Tool Bench** and craft an Echo Prism (2 Echo Crystals + 1
   Meadow Fiber). Gather crystals and fiber from glowing resource nodes in the wilds.
2. Find a creature (the watch card shows a target when one is in view). Hold **SCAN** to
   identify it. Use **PULSE** near it to lower its calm, then press **CAPTURE**.
3. Press **SUMMON** to open a portal and meet your companion.
4. Use the **Soul Repairer** to mend a coin to Radiant. Visit the **market** to buy and
   sell. Open the **Waygate** to travel to another biome.
5. Complete quests, collect the eight scriptures, and build your collection in the Book.

## Test it

1. `npm run build` must finish with no errors.
2. `npm run dev`, open the page, and press **PLAY**.
3. Walk with WASD, jump with Space, sprint with Shift, and press V to swap cameras.
4. Open **B** (bag): 36 slots and 4 quick slots. Assign an item to a quick slot and use
   Glowberry with 1 then G after taking damage.
5. Walk to the Master Tool Bench (glowing table in camp), press E, and craft an Echo Prism.
6. Find a creature, hold Q on it, press R near it, then C to capture it. Summon it with F,
   then recall it with F.
7. Press Esc and use **SAVE & TITLE SCREEN**. Reload the page: **CONTINUE** must restore
   your biome, bag, coins, quests and position.
8. Mobile check: open the page in a phone viewport or on a phone. The joystick, RUN/JUMP,
   quick belt and action buttons must fit on screen. Drag the view to look around.
9. Optional hand tracking test: on the title screen press **HAND TRACKING**, allow the
   camera, and show one hand. Hold an open palm for about one second to fire a pulse.
10. Optional AR test on an AR phone: open the page over HTTPS, press **AR MODE**, allow
    AR, move the phone over a floor or table, and tap to place the Echo Gate.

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
    Game.ts                 Renderer, main loop, modes, gameplay actions, save flow, travel
    quality.ts              Low/high quality presets and device detection
    SaveSystem.ts           IndexedDB save slot (load, save, clear)
  player/
    Player.ts               Player model, animation, Rapier character controller, stats
  camera/
    CameraRig.ts            Third-person orbit and first-person camera
  controls/
    Input.ts                Keyboard, mouse drag, wheel, touch joystick and touch buttons
  world/
    noise.ts                Deterministic noise and random helpers
    Terrain.ts              Verdant Wilds height field, colors, terrain mesh
    Sky.ts                  Sky shader with sun disc and star field
    Water.ts                Animated sea shader (palette per biome)
    TimeOfDay.ts            Day/night clock, sun direction, sky and light colors
    Weather.ts              Weather particles, fog and light effects
    biomes.ts               Six biome definitions: height, palette, props, spawns, weather
    BiomeWorld.ts           Generic biome: terrain, props, resource nodes, scriptures, LOD
    VerdantWilds.ts         Biome 01 plus Echo Gate and keeper camp stations
  creatures/
    creatureData.ts         18 species: look, temperament, habitat, stats and lore
    CreatureMesh.ts         Procedural low-poly creature models
    Creature.ts             Creature state, movement, animation, markers, LOD
    CreatureBook.ts         Captured coins, coin states, discovery
    CreatureManager.ts      Wild spawns, creature AI, summoning portal, companion AI
    Effects.ts              Pulse rings, capture bursts, summoning portals
  watch/
    Watch.ts                Target selection, scan timer, capture chance
  inventory/
    items.ts                Item registry
    Inventory.ts            36-slot bag plus 4-slot quick belt
  crafting/
    recipes.ts              Bench recipes, market stock, repair cost
  progression/
    Progress.ts             XP, levels, quest counters, echoes, claimed rewards
    scriptures.ts           Eight original lore scriptures and positions
  ar/
    support.ts              WebXR AR and camera feature checks
    gateModel.ts            Echo Gate model used by the AR and hand scenes
    ArMode.ts               WebXR immersive-ar session, hit-test, gate placement, overlay
    handGestures.ts         Hand landmark connections and pinch/palm/point classifier
    HandMode.ts             Camera feed, MediaPipe hand tracking, gesture routing, holo scene
  interface/
    MainMenu.ts             Title screen, PLAY/CONTINUE/NEW GAME and optional mode buttons
    Hud.ts                  Vitals, watch card, quest tracker, quick belt, actions, touch UI
    Panels.ts               Bag, Book, Bench, Repairer, Market, Waygate, Quests, Pause
    Notice.ts               Dismissible message banner for denials and fallbacks
    ScreenFader.ts          Loading and transition fade
  styles/
    main.css                Base, title screen, old HUD, AR/hand overlays, fader
    hud.css                 Full-game HUD, touch controls, phone layout
    panels.css              Panel styling and phone layout
```

## How the systems work

- **Physics**: `Player.setBiome()` builds a fresh Rapier world per biome with a terrain
  trimesh sampled from the same height function as the visual mesh, plus static cylinders
  for trunks, big rocks, crystal spires, obelisks, Echo Gate pillars and camp stones. A
  capsule character uses Rapier's kinematic character controller with autostep, snap to
  ground and slope limits.
- **Creatures**: `CreatureManager` spawns the active biome's species away from the camp,
  runs wild AI each frame, and respawns one creature at a time. A single companion is
  supported; its health is stored on its coin.
- **Capture math** lives in `Watch.chanceFor()`. Capture and pulse both read and change
  live creature state, and the HUD watch card always shows the current chance.
- **Saving** uses one IndexedDB object store (`echo-ar` > `saves` > `slot-1`). Save
  version is checked on load. If IndexedDB is unavailable the game still plays and says
  it could not save.
- **Optional AR and hand tracking** stay separate from the standard 3D game: they build
  their own Three.js scene, pause the world, and resume on exit. No permission is asked
  until you select one of those buttons.
- **Weather** particles follow the active camera, fade between kinds, and add fog and a
  light multiplier while active.

## Performance notes

- Trees, rocks, bushes and spires use GPU instancing (one draw call per shape per biome).
- Low quality halves prop counts and weather particles, removes shadow maps, and limits
  pixel ratio to 1.25. Desktop gets shadows and the full prop counts.
- Biomes are built on first visit and then cached. Only the active biome renders.
- LOD: creatures beyond 55 m hide small detail parts and update AI at 5 Hz. Distant
  terrain and props use the camera frustum.
- The preview bundle is about 2.7 MB (941 kB gzip) because Rapier embeds its WebAssembly
  in the JavaScript bundle. MediaPipe stays a separate chunk loaded on demand.
- **Real phone frame rate has not been measured.** Software-rendered desktop tests run
  slowly, so target 30 FPS on a real phone still needs a check on a real device.

## Honest limits

- AR MODE and HAND TRACKING are optional preview modes around the Echo Gate model. They
  do not yet control the player, creatures or inventory inside AR or with hand gestures.
- The placed AR gate is fixed to local AR space. It does not use surface anchors and is
  not hidden behind real furniture.
- Real AR sessions and real-camera hand tracking could not be verified in the build
  environment. They were checked with stubbed WebXR and synthetic hand landmarks only.
- There is no audio, no multiplayer, and no cloud save. One save slot is stored in this
  browser's IndexedDB.
- The market sells items and buys resources; it does not trade captured creatures.

## Roadmap notes

All eleven milestones are built. Natural next steps: connect AR/hand modes to the real
gameplay, add more creatures and quests, add sound, and test frame rate on real phones.

## Licenses and originality

All names, creatures, lore, UI, and art are original to ECHO AR. The project uses the
open-source Three.js library (MIT), Vite (MIT), and Rapier (`@dimforge/rapier3d-compat`,
Apache-2.0). Hand tracking uses `@mediapipe/tasks-vision` and the MediaPipe hand landmark
model (Apache-2.0). No protected characters or assets are used.
