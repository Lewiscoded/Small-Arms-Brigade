# Small Arms Brigade

**[Play it here](https://lewiscoded.github.io/Small-Arms-Brigade/)** (keyboard and mouse)

*Version 0.5: new map, Dollhouse Drive.* A toy soldier first-person shooter built with three.js. Green and Tan fight it out in a kid's bedroom, about 2003.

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

## Maps
| Map | What's there |
|---|---|
| The Bedroom | A 2003 kid's bedroom: under the bed, the brick fort on the road rug, the desk and the TV corner |
| Dollhouse Drive | A playroom toy street: a wooden dollhouse with an upstairs, a plastic playhouse with a roof deck, a cardboard-box fort, a block fire station and a roundabout in the middle |

Pick one in Play vs bots or the custom lobby, or leave it on Random. Public matches pick at random.

## Controls
| Key | Action |
|---|---|
| WASD, mouse | Move, look |
| Left / right click | Fire / aim |
| Shift | Sprint starts by itself when you run forward (or tap/hold Shift, in Settings). Double tap for a tactical sprint |
| C | Crouch. Press while sprinting to slide |
| Space | Jump, or climb a ledge you're facing |
| R | Reload |
| 1, 2 or wheel | Switch weapon |
| Q / E (hold) | Peek: lean left or right round cover |
| G, V | Your equipment, your melee weapon |
| V while aiming | Mount: brace on the cover in front. At a corner you lean out, over a ledge you rise up. A third of the recoil, half the spread. Move or stop aiming to get off |
| X (hold) | Lunchbox lid shield: blocks shots from the front, reload behind it |
| 3, 4, 5 | Scorestreaks |
| Tab, Esc | Scoreboard, pause |

## Guns
| Gun | Type | Unlocks at level |
|---|---|---|
| Greenhorn | Assault rifle | 1 |
| Zipper | SMG | 2 |
| Triple Click | Burst rifle (3 rounds a pull) | 3 |
| Lid Popper | Shotgun | 4 |
| Lineman | Marksman rifle | 5 |
| Sprue-60 | LMG | 6 |
| Dart Storm | Foam dart blaster (darts fly and drop) | 7 |
| Yardstick | Sniper rifle | 8 |
| Twin Pop | Double barrel | 9 |
| Bottle Rocket | Rocket launcher | 11 |
| Cork Cannon | Lobbed cork launcher | 13 |
| Snapband | Rubber band crossbow (silent, bolt drop) | 15 |
| Hydro Blaster | Water blaster: short range, slows whoever it soaks | 17 |

**Sidearms:** Snapcap pistol (1), Cap Gun revolver (4), Fork Flinger slingshot (10).
**Melee (V):** Plastic knife (1), Toothbrush shank (6, quick and short), Ruler sword (12, long and slow).
**Equipment (G):** Popper grenade (1), Snap mine (8, goes off when an enemy steps close), Powder bomb (14, a cloud nobody sees through, bots included).

Everything is unlocked in custom games.

## Graphics
Four settings. **Low** is plain and fast. **Medium** adds bloom, a film grade and sunbeams. **High** adds ambient occlusion and a close-up lens blur that focuses on whatever you're looking at. **Ultra** runs it all at full resolution. Lens blur and film grain can be switched off on their own.

The sun only gets into the room through the window, so there's a real patch of sunlight on the floor. The rest of the room is lit by light bouncing off the room itself, captured into an environment map when the game loads.

## Staying alive
- **Cancel a reload** by firing, sprinting or knifing. Once the new mag is in, it counts.
- **Ammo boxes** drop from every soldier who goes down. **Ammo crates** (under the bed, on the desk, by the toy chest, by the door) refill you completely every 30 seconds.
- **Peeking** (Q/E), **mounting** (V while aiming) and the **lunchbox lid** give you ways to fight from cover.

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
  streaks.js          The three scorestreaks
  bots.js             Bot AI and difficulty settings
  match.js            Modes, teams, spawns, winning, XP
  modes.js            Rules for Domination and Broken Toys
  pickups.js          Ammo boxes and ammo crates
  projectiles.js      Grenades, rockets, corks, bolts, darts, pebbles, mines and powder clouds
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
js/render/            renderer (quality tiers, post effects, room light), atmosphere (sunbeams, dust), materials, textures, soldiers, guns, viewmodel, reload (animation keyframes), flags, fx, view (camera)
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
