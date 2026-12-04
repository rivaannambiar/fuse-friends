# 💣 Fuse Friends

**Three friends. One bomb. Nobody has all the information.**

A free 3-player co-op party game that runs in your browser. No download, no account.

▶️ **Play:** https://rivaannambiar.github.io/fuse-friends/

## How it works

Each player is missing one sense:

| Role | Can | Can't |
| --- | --- | --- |
| 🖐️ **The Hands** | Touch the bomb (cut, flip, press) and feel the raised dots | See colours or read anything — only outlines |
| 👀 **The Eyes** | See every colour, light and number | Hear anything (sounds or voices) |
| 📖 **The Brain** | Read the manual (press **H**) and hear everything | Say a word |

Talk, point, emote and slap your way to a defused bomb before the timer hits zero.

## Worlds and modes

- 🍦 **Candy Town** — an ice-cream truck on a bumpy road
- 🚡 **Frosty Peaks** — a swaying cable car in a snowstorm
- 🏴‍☠️ **Stormy Seas** — a pirate ship on rolling waves

Modes: **Campaign** (all three worlds), **Endless** (how long can you last?) and **Custom** (timer, mistakes, modules, hazards, world).

## Controls

| Key | Action |
| --- | --- |
| WASD / Shift / Space | Move / run / jump |
| Mouse / Click or E | Look / press the thing you're aiming at |
| Hold **V** | Talk (voice chat) |
| Hold **X** | Point |
| **B** | Emote wheel |
| **G** | Slap a friend |
| **H** | Open the manual (Brain) |
| Esc | Menu and settings (volume, sensitivity, colour-blind modes) |

## Tech

Plain HTML, CSS and JavaScript modules — no build step.

- [Three.js](https://threejs.org/) for the 3D (loaded from a CDN)
- Firebase Realtime Database (REST + live updates) for rooms and syncing
- WebRTC for voice chat, Web Audio for all the sound effects

| File | What it does |
| --- | --- |
| `index.html` | The landing page |
| `game.html` | The game |
| `js/main.js` | Game loop, lobby, rooms, roles, players |
| `js/bomb.js` | The bomb, its modules and the manual |
| `js/worlds.js` | The three worlds and their hazards |
| `js/blob.js` | The blob buddy characters |
| `js/net.js` | Online rooms |
| `js/voice.js` | Voice chat |
| `js/vision.js` | The Hands' outline view and colour-blind filters |
| `js/audio.js` | Sound effects |
| `js/ui.js` | Menus, HUD and pop-ups |

## Hosting

GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
