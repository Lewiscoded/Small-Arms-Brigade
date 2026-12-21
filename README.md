# Small Arms Brigade

**[Play it here](https://lewiscoded.github.io/Small-Arms-Brigade/)** (keyboard and mouse)

*Version 0.3: dodge, shield, ammo pickups.* A toy soldier first-person shooter built with three.js. Green and Tan fight it out in a kid's bedroom, about 2003.

## Play
- **Play online:** jump into a public match. Bots hold empty spots until players show up.
- **Custom game:** your own rules, offline or with friends. **Invite friends** opens a lobby with a 4-letter code and a link to share. Every gun is unlocked, and no XP is earned.
- **Play vs bots:** every mode, no connection needed.
- **Watch the bots:** spectate a match. Works on phones too.

| Mode | Players | Goal |
|---|---|---|
| Team Deathmatch | Up to 6v6 | First to 75 kills |
| Free-for-All | 8 (12 in custom) | First to 20 kills |
| Domination | Up to 6v6 | Hold flags A, B and C. First to 150 |
| Broken Toys | Up to 4, co-op | Survive waves at night. Spend points at the toy chest (F and E) |

## Controls
| Key | Action |
|---|---|
| WASD, mouse | Move, look |
| Left / right click | Fire / aim |
| Shift | Sprint. Double tap for a tactical sprint |
| C | Crouch. Press while sprinting to slide |
| Space | Jump, or climb a ledge you're facing |
| R, Q or wheel | Reload, switch weapon |
| G, V | Popper grenade, plastic knife |
| Z | Dodge roll (less damage while rolling) |
| X (hold) | Lunchbox lid shield: blocks shots from the front, reload behind it |
| 3, 4, 5 | Scorestreaks |
| Tab, Esc | Scoreboard, pause |

## Guns
| Gun | Type | Unlocks at level |
|---|---|---|
| Greenhorn | Assault rifle | 1 |
| Zipper | SMG | 2 |
| Lid Popper | Shotgun | 4 |
| Sprue-60 | LMG | 6 |
| Yardstick | Sniper rifle | 8 |
| Snapcap | Pistol, carried by everyone | 1 |

Gun colors unlock as you level up too. Progress is saved in your browser.

## Staying alive
- **Cancel a reload** by firing, sprinting or knifing. Once the new mag is in, it counts.
- **Ammo boxes** drop from every soldier who goes down. **Ammo crates** (under the bed, on the desk, by the toy chest, by the door) refill you completely every 30 seconds.
- **Dodge roll** and the **lunchbox lid** give you a way out when you're caught reloading.

## Scorestreaks
Earn score without getting snapped. **300:** RC Car Bomb. **400:** Paper Plane UAV. **550:** Marble Strike.

## Run it
There's no build step. The game uses JavaScript modules, so it needs a web server: `npx serve` in this folder, or GitHub Pages.

## Code map
```
index.html            Page markup
css/                  theme (colors, fonts), menu, hud
js/main.js            Entry point and frame loop
js/core/              util (math, events), state (shared game object, saves, levels)
js/game/
  weapons.js          All weapon, color and streak numbers. Edit this for balance
  fighter.js          One soldier: spawning and movement
  combat.js           Shooting, damage, kills, score
  projectiles.js      Grenades and marbles
  streaks.js          The three scorestreaks
  bots.js             Bot AI and difficulty settings
  match.js            Modes, teams, spawns, winning, XP
  modes.js            Rules for Domination and Broken Toys
  pickups.js          Ammo boxes and ammo crates
js/net/
  net.js              Rooms, codes, public matches, taking over when the host leaves
  sync.js             Every message: what the host sends, what players ask for
  proxy.js            Smooth movement for soldiers on other computers
  test-peer.js        Fake connection used by automated tests
js/world/
  collision.js        Solid shapes, moving bodies, rays, climbing
  nav.js              Bot pathfinding, worked out from the map automatically
  builders.js         box(), can(), brick(), bookStairs(), ramp() and friends
  maps/bedroom.js     The map
js/render/            renderer, materials, textures, soldiers, guns, viewmodel, reload (animation keyframes), flags, fx, view (camera)
js/ui/                input, hud, minimap, menu
js/audio/sfx.js       Synthesized sound effects
```

## How online play works
There's no game server. Browsers connect straight to each other (WebRTC, through [PeerJS](https://peerjs.com/)), the same way as Project Floppy Fists.

- One player is the **host**. Their game runs the bots, health, score, spawns and explosions.
- Everyone's own game moves their soldier and decides what their bullets hit, then tells the host. Positions go out 20 times a second and are played back 0.1 seconds late so they look smooth.
- Gameplay code announces things with `emit('kill', ...)`. `net/sync.js` passes those events on, so most new features work online after adding one message there.
- If the host leaves, the next player takes over and the match carries on.
- Public matches use rooms with well-known names. You join the first one with space, or open it yourself.

If you change the messages, bump `PREFIX` in `net.js` so old and new versions don't meet.

## Roadmap
1. Attachments and a killcam
2. More streaks
3. More maps
