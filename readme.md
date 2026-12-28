# A Soccer Game

**Beta** · Created by **azkasmbd**

A fast-paced **3D 7v7 arcade football game** built for desktop and mobile browsers. Play quick matches against AI, share a keyboard with a friend, compete in an 8-team knockout cup, practice skill moves, or jump into real-time online rooms — all powered by Three.js with articulated 3D players, adaptive goalkeepers, realistic ball physics, and broadcast-style presentation.

*(Note: Internally referenced as `Apex Pitch 3D` in the server metadata and logs.)*

## Features

* **Multiple Game Modes**

  * **Solo Match:** 7v7 against AI with three difficulty levels (`Easy`, `Medium`, `Hard`).

  * **Local 2P:** Head-to-head on a shared keyboard.

  * **Online Multiplayer:** Real-time rooms over WebSockets (`/ws`) with local/global room discovery and a cloud MQTT-over-WSS fallback for static deployments.

  * **Cup Tournament:** 8-team knockout bracket featuring Quarterfinals, Semifinals, and a Final.

  * **Penalty Shootout:** Quick-fire shootout mode.

  * **Practice Mode:** Free-form training with skill move feedback and shot power zone readouts.

* **Physics & Realistic Shooting**

  * Custom ball physics with gravity, ground friction, aerodynamic drag, and Magnus curve/spin, plus selectable **dry grass** and **wet grass** surfaces.

  * Context-aware shot styles including Inside Foot, Instep Kick, Outside Foot, Toe Poke, Backheel, Chip, Header, Volley, Side Volley, and Bicycle kicks.

  * Five shot power zones: `Low / Poke`, `Finesse`, `Power`, `Knuckle`, and `Overhit`.

  * Built-in skill moves: **Elastico**, **Rainbow Flick**, **Roulette 360°**, **Akka 3000**, **Hocus Pocus**, **Bolasie Flick**, and **Neymar Flick**.

* **Teams & Customization**

  * **10 Default National Teams:** Brazil (`BRA`), Argentina (`ARG`), France (`FRA`), England (`ENG`), Germany (`GER`), Spain (`ESP`), Netherlands (`NED`), Japan (`JPN`), Indonesia (`IDN`), and Portugal (`POR`).

  * **Squad & Names Editor:** Customize player names, attributes (`PAC`, `SHO`, `PAS`, `DRI`, `DEF`, `PHY`), and hairstyles.

  * **Kit Studio:** Edit jersey, secondary, shorts, socks, and goalkeeper colors across four kit patterns (`solid`, `stripe`, `split`, `sash`).

* **Broadcast Presentation & Audio**

  * Four camera presets (`Broadcast`, `Dynamic Tele`, `End-to-End`, `Top-Down Classic`) and stadium lighting moods (`Day`, `Dusk`, `Night`).

  * Instant replays with multiple camera angles (`Auto`, `Shooter`, `Broadcast`, `Sideline`, `Drone`), on-pitch mini-radar, and match statistics.

  * Adjustable graphics settings including shadow quality, texture detail, bloom, exposure, and render scale.

  * Crowd ambiance and optional **live English AI commentary** powered by Gemini TTS (`gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts`).

* **Cross-Platform Controls**

  * Fully remappable keyboard controls for both Player 1 and Player 2.

  * Responsive mobile touch controls featuring a virtual joystick and action buttons.

## Default Controls

All bindings can be customized in **Settings**.

| Action | Player 1 | Player 2 | 
| ----- | ----- | ----- | 
| Move | `W` `A` `S` `D` | `↑` `←` `↓` `→` | 
| Shoot | `J` | `Numpad 1` | 
| Pass | `M` | `Numpad 2` | 
| Through Ball | `I` | `Numpad 5` | 
| Chip / Lob | `L` | `Numpad 3` | 
| Sprint | `P` | `Right Shift` | 
| Switch Player | `Q` | `Enter` | 
| Skill Move | `E` | `Numpad 4` | 
| Knock-on | `Space` | `Numpad 0` | 
| Shield | `F` | `Numpad 6` | 
| Reset | `R` | `Numpad 9` | 

## Tech Stack

* **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons

* **3D Engine & Physics:** Three.js with custom 3D rigs, posture dynamics, AI, and ball simulation

* **Backend & Multiplayer:** Node.js, Express, `ws` (WebSocket server), plus cloud MQTT-over-WSS fallback (`src/game/mqttWss.ts`)

* **AI Commentary (Optional):** `@google/genai` (Gemini TTS via `/api/commentary/tts`, `/api/commentary/tts-stream`, and `/api/commentary/tts-pack`)

## Getting Started

### Prerequisites

* **Node.js** 18+ (or **Bun**, as a `bun.lock` is included)

* **npm** (or Bun)

### 1. Install Dependencies

```
npm install

```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` if you want to enable optional server-side AI commentary:

```
cp .env.example .env

```

```
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"

```

> If `GEMINI_API_KEY` is not set, the game still runs normally — only the Gemini TTS commentary endpoints are disabled.

### 3. Run in Development

Starts the Express + WebSocket server alongside Vite:

```
npm run dev

```

By default, the app listens on `http://localhost:3000` (configurable via `PORT`).

### 4. Build & Type-Check

```
npm run build   # Builds the frontend into dist/
npm run lint    # Runs TypeScript type-checking (tsc --noEmit)

```

## Deployment Notes

* **Full-Stack Server (Node.js):** Run `npm run build` followed by `NODE_ENV=production npm start` to serve the built `dist/` bundle, REST API (`/api/health`, `/api/rooms`, `/api/commentary/*`), and WebSocket multiplayer server (`/ws`).

* **Static Hosting (Vercel):** The included `vercel.json` builds and serves the frontend directly from `dist/`. In static environments without a persistent Node WebSocket server, online multiplayer uses the built-in MQTT-over-WSS relay (`src/game/mqttWss.ts`).

## Project Structure

```
.
├── server.ts                  # Express server, WebSocket rooms (/ws), and Gemini TTS endpoints
├── index.html                 # Entry HTML and app metadata
├── vercel.json                # Static SPA rewrite config for Vercel
├── vite.config.ts             # Vite build configuration
└── src/
    ├── App.tsx                # Root game state, persistence, Cup bracket, and modal orchestration
    ├── main.tsx               # React entry point
    ├── index.css              # Global styles and HUD styling
    ├── components/            # UI screens & modals (Title, HUD, Touch Controls, Cup, Online, Squad, Kit, Settings)
    └── game/
        ├── engine3d.ts        # Main Three.js 3D match loop and rendering engine
        ├── physics.ts         # Core gameplay physics, teams, and AI logic
        ├── siPhysics.ts       # Surface-aware ball & shot physics (dry/wet grass)
        ├── realisticShooting.ts # Shot styles, trajectories, and spin mechanics
        ├── shotIntelligence.ts # Shot context & aiming assistance
        ├── skillsAndPractice.ts # Skill moves, power zones, and practice drills
        ├── characterRig.ts    # Articulated 3D player models and kits
        ├── postureDynamics.ts # Procedural body posture and leg kinematics
        ├── stadium.ts         # 3D stadium geometry and Day/Dusk/Night lighting
        ├── replayCam.ts       # Instant replay camera system
        ├── radar.ts           # 2D on-pitch mini-radar renderer
        ├── matchStats.ts      # Match statistics tracking
        ├── audio.ts           # Web Audio sound effects and crowd ambiance
        ├── commentary.ts      # English commentary triggers and playback
        ├── pcmSlice.ts        # PCM audio slicing helper for TTS packs
        ├── netClient.ts       # Online multiplayer client
        ├── mqttWss.ts         # Cloud MQTT-over-WSS fallback transport
        ├── types.ts           # Shared TypeScript types, defaults, and config helpers
        └── engine.test.ts     # Game engine test suite

```

## Status

This project is currently in **beta**, so minor bugs or physics quirks may occur while gameplay and online networking continue to be refined.