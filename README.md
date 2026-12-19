# Small Arms Brigade

**[Play it here](https://lewiscoded.github.io/Small-Arms-Brigade/)** (keyboard and mouse)

*Version 0.1, the first playable.* A toy soldier first-person shooter built with three.js. Green and Tan fight it out in a kid's bedroom, about 2003.

## Play
- **Team Deathmatch:** 6v6, first to 75.
- **Free-for-All:** 8 soldiers, first to 20.
- **Custom game:** pick the mode, bot skill (Recruit to Veteran), size, kill limit and time. Every gun is unlocked, and no XP is earned.
- **Watch the bots:** spectate a full match. Works on phones too.

Everyone else is a bot for now. Online multiplayer isn't in yet (see the roadmap).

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
js/world/
  collision.js        Solid shapes, moving bodies, rays, climbing
  nav.js              Bot pathfinding, worked out from the map automatically
  builders.js         box(), can(), brick(), bookStairs(), ramp() and friends
  maps/bedroom.js     The map
js/render/            renderer, materials, textures, soldiers, guns, viewmodel, fx, view (camera)
js/ui/                input, hud, minimap, menu
js/audio/sfx.js       Synthesized sound effects
```

Players and bots are driven by the same `cmd` object (move, look, fire, ...), and gameplay announces everything through events (`emit('kill', ...)`). That's the groundwork for online play.

## Roadmap
1. Online multiplayer
2. Attachments and a killcam
3. Domination
4. Zombies-style waves at night
5. More streaks, then more maps
