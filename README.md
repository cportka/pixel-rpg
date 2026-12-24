# pixel-rpg

A pixelated neo-noir RPG. At the beginning of the universe there is only the
dark and one small person, wandering the lonely woods — angular smoke-and-plum
trees in a violet-black void, twinkling motes between them, and stranger
things dancing where the woods grow deep. Somewhere out there
waits a friendly lost dog, a marching purple leash, a pink ball for fetch, and,
eventually, home. The story lives in `docs/STORY.md`.

**Version:** 0.22.1

## Play

**Live (GitHub Pages, deployed from `main`):** <https://cportka.github.io/pixel-rpg/>

Locally, serve the repo root over HTTP (ES modules won't load from `file://`):

```
npm start          # python3 -m http.server 8000
```

then open <http://localhost:8000>. Append `?seed=123` for a reproducible forest
(a demo night: it is never saved, and never touches the one you are keeping).

### Controls

| Key | Action |
| --- | --- |
| Tap / click | Walk to that spot — or, on anything glowing, talk to it |
| Hover (mouse) | Interactables glow and pulse under the pointer |
| Arrows / WASD | Walk (keys override a tap target) |
| Tab or C | Swap control between the person and the dog (once you've found them) |
| Space, E or Enter | Talk to what's in front of you; otherwise throw the ball |
| Double-click your character (or I) | Pause: the action & inventory screen |
| Click the HUD minimap (or P) | Pause: the map — everything you remember |
| Space or E (in a fight) | Open your action menu for the turn |
| M | Mute / unmute the 8-bit sound (`?mute=1` starts muted) |

On touch devices, pixel SWAP and BALL buttons appear in the bottom corners
(force them with `?touch=1`); double-tap your character for the inventory.
You start alone; follow the whimpers to find the
dog. After that, whichever character you aren't controlling follows along on
its own. Rare encounters (a burning dumpster, a psychedelic cat, a genie lamp,
a suspicious pipe, a zombie who does not want friends, datamoshing ghosts,
a rare red minotaur pacing the maze of this life) open a choice menu:
arrows/tap to pick, Space/E or tap to confirm — and as of 0.20 every
encounter offers at least four options (warm your hands, stare back, polish
the lamp, shout something brave, just breathe). The simplified
D&D ruleset — 10 HP, six abilities (STR/INT/WIS/DEX/CON/CHA) that all start
at a humbling 2, levels every 10 XP granting two +1s (find the dog for 4 XP,
drop zombies for 1 each), d20 + modifier checks, STR-scaled damage, carry
weight (STR×10 + CON×20 lbs), an icon-based inventory whose icons open
little explanation windows, a meaty bone that doubles as a club, ten-minute
pipe inebriation, spells and focus, turn-based fights, and
collapse-and-rescue — lives in `docs/RULES.md`. The viewport is dynamic:
the canvas fills the window edge to edge at any aspect — a wide monitor
sees more forest sideways, a portrait phone sees more of it ahead, and
nothing letterboxes, rotates, or locks. The upscale keeps a game pixel
near 1.5 CSS pixels, snapping to integers for crisp uniform pixels, with
a zoom-in floor so menus never crush and a zoom-out cap so 4K monitors
don't quadruple the draw cost.

**The world has two gears.** Wander freely until something hostile gets
within 120px: the screen locks into a rose-gold frame with corner
brackets, a banner names the mode and whose move it is, and a bar counts
down your 60px step budget. Spend it (or press Space/E) and your action
menu opens — try to befriend it, swing, cast, shout something brave, throw
dirt in its eyes (DEX vs DC 10 — their answer goes wide), or hold your
ground — then the dead answer. Put 200px between you and the woods let go.
The foe table runs from the zombie (4 HP) through coin-stealing hostile
ghosts (2 HP) to the red minotaur (8 HP, 3 damage — or talk him past with
WIS: OFFER DIRECTIONS, DC 13, the kindest resolution). The pipe is
where magic comes from: it never costs you a hit point, and a vision
teaches **EMBER**, **WARD**, or **MOONLIGHT**, paid for out of a focus
pool of `3 + WIS` that seeps back a point every 20 seconds.

**And there is a way up.** The mansion's parlor holds an old television,
warm with rose light. Step inside it and the whole game inverts into
heaven: rose, gold, and warm pastels, ink figures on cream light, golden
grass, blush canopies, a pale silver Styx. The zombies are angels there
(befriending finally works), the burning dumpsters are cathedrals of
melted gold where ragas never end and every donation raises the spire one
course, and the dog is Cerberus — three heads, all glad — waiting on the
far bank to carry you home. The night waits exactly where you left it.
As of 0.20 heaven is wide: deserts, beaches, and glaciers join its
biomes, its warm water is swimmable (0.45× walking speed — or sail at
1.25× once you build the boat), hand-painted signs point the way to God
— a cricket by a lake in a redwood grove, menaced occasionally by frogs
on lilypads (meet, question, confess, sit, shoo) — a rare dangerous red
minotaur paces the maze of this life, and an island far offshore holds a
shrine whose one-coin offering grants +2 max focus, always.

**The night got company too (0.20).** Rare grass and oak regions hold a
deserted ghost town: drifting, sullen, and hostile datamoshing ghosts
(the hostile ones fight — and steal a coin a hit), Pirts the merchant
ghost (heal draughts, an axe, rope, a boat-building manual; he buys
meat, bone, planks, and your story once), and a bail-bonds office on the
outskirts where a hard-boiled detective works the case of where in the
devil the Devil is (a good tip pays 3 coins, once). Coins and planks are
the new economy: chop trees with the axe (STR vs DC 8, 1-3 planks) and
build the boat from 24 planks, a rope, the manual, and a shoreline.
Interiors opened up as well: the mansion's upstairs (the lock finally
rusted through — a bedroom, a telescope aimed at the island, another
portrait), the cathedral nave (altar, pile of god, singers), the cabin's
one room (a wall axe to take, a stove), and the detective's office with
its red-string corkboard.

**Everything answers to a click now (0.21).** Friendly encounters stopped
ambushing: dumpsters, cats, lamps, pipes, ghosts, merchants, wizards,
signs, shrines, interior spots, the portrait, and the television all wait
to be clicked (or answered with Space/E), glowing and pulsing under the
pointer — click again and they answer again, immediately. Only hostiles,
the dog, and God still interrupt. Zombies lock on within 150px and
shamble toward dinner; fists are DC 10 with a minimum of one damage.
Buildings finally tower — a 230px mansion, log cabins and shop fronts
two-and-a-half people tall — while interiors tightened to fit their
furniture. Deep in the redwoods (now strung with ridiculous garlands of
twinkling noir Christmas lights) waits **Queue Town**, the wizard town:
five grumpy wizards, two crooked towers, Cortie's weapon shop (a sword,
and a wand that answers to INT), and Queebee's scroll shop — scrolls
cast once free or inscribe forever with paper or the blank book. Spells
carry levels now, spent from slots the mind sets (INT/WIS/CHA) and only
a rest returns: a bed, a warm stove, the ragas, prayer, or God. The lamp
and the pipe ride in your pocket; everything else at least answers a
pick-up attempt.

**The night remembers you now (0.22).** Close the tab whenever you like:
the game keeps itself every few seconds and again the moment you look
away. Come back and it offers you the walk exactly where you left it, down
to the next roll of the dice — or a new night, asked twice before the old
one fades. And Act 3's **campfires** are burning at last: rare clearings,
marked on your map, where nothing hungry comes near. Sit a while and the
fire gives back 3 HP and every spell slot, then burns low until you feed it
a plank. Watch the sparks. They lean the way home lies.

The person walks lanky now: a 14×32 anime silhouette, half leg, with a
swept fall of hair that stays swept through the whole stride, a bounce
built into the walk cycle's down beat, and an idle sway so standing still
still breathes.

The look is 16-bit — Secret-of-Mana-era shading discipline kept minimal and
noir, and as of 0.15 drawn at twice the resolution it used to be: a game
pixel is 2×2 device pixels, tree dithering is single-pixel rather than
double-wide, and the sprites are half again as large with four tones lit
from a fixed top-right moon and a gold-rose rim on the crown. The palette
runs as ramps — violet-black night, dirt and clay, dark-nature greens,
plum through violet, rose through magenta, and a warm gold — but the void
is still the void: most of the ground stays pure dark, with earth
surfacing only in patches. Water runs deep with a lighter shelf at the
shore, everything that walks casts a soft shadow, and menus wear FF-style
window chrome with moonlit corner pips. Somewhere out
in the woods stands a **mansion** — gabled, brass-lit, its attic window
sometimes glowing when it shouldn't — and its front door is not locked:
walk in for a Maniac-Mansion-style interior (library, grand hall, parlor,
a portrait whose eyes follow you, a grandfather clock keeping honest time,
and a staircase somebody locked).

The forest is no longer all forest: a lazy terrain layer deals every region
(640px square) a biome — grasslands, sparse oak woods, dense redwood stands,
lakes, and rocky mountains with cave mouths — threaded by meandering rivers
you cross on plank bridges, with the occasional mysterious cabin whose window
is lit and whose door has never been seen open. Everything is generated on
approach from the seed alone and remembered by the game once it exists. The
person remembers it too, imperfectly: a HUD minimap (top-right) shows the
nearby 5×5 of regions as you last saw them — each landmark as its own
pictogram, a bending river, planks across it, a gabled cabin with one lit
window, a taller mansion with two and an open door, a cave mouth with a
glint — sharp for a minute or two, dithering away over minutes until only
the barest outline remains. The full remembered map is the map pause
screen, same glyphs, with a legend.
Everything makes a soft 8-bit sound, synthesized on demand by
[`8bit-sfx`](https://www.npmjs.com/package/8bit-sfx) 1.0.0: footsteps pace
with the stride, captions blip like retro dialog, dice rattle, the genie
gets an arpeggio (audio starts on your first tap or keypress, per browser
rules).

## Saves

One night is kept per browser, in `localStorage`. Nothing is uploaded, so it
does not follow you to another device, and clearing the site's data clears
it. The pause screen (**I**) says whether the night is being kept.

- **On an iPhone or iPad**, Safari deletes a site's storage after seven days
  of use without a visit to it. Games added to the Home Screen are exempt, so
  add this one if you mean to come back to it. An iPhone also closes a tab
  without telling it, which can cost the last three seconds; pause first and
  it costs nothing.
- **Two tabs** cannot overwrite each other: the one you sat down at last keeps
  the night, and the other stops and offers to catch up.
- **Demo links** (`?seed=`, `?story=0`, `?enc=`, `?glitch=`) neither read nor
  write your night.

## Architecture

No runtime dependencies, no build step — plain ES modules and a canvas
sized to the window (624x540 is the reference view; see `viewFor` in
`src/core/screen.js`), upscaled with `image-rendering: pixelated`.

- `src/core/` — pure simulation, no DOM (fully covered by `node --test`):
  - `rng.js` — seeded PRNG + coordinate hashing; one world seed derives everything.
  - `terrain.js` — the biome layer: regions, rivers, lakes, bridges, and
    landmark placement, all pure functions of the seed (water is analytic —
    no storage).
  - `world.js` — infinite chunked forest; each chunk (trees, bushes, sparkles) is
    a pure function of `(seed, cx, cy)`, generated lazily and cached, with
    densities set by its region's biome.
  - `entities.js` — characters, per-axis collision against tree trunks
    (feet-box, so you can walk behind canopies), follow AI with hysteresis.
  - `game.js` — the story (alone → a friend → home), control swapping,
    captions, the fetch state machine, spells and focus, the free /
    turn-based mode switch, and the two planes (night and heaven, swapped
    whole through the television).
  - `mansion.js` — the mansion's ground floor, its furnishings and collision.
  - `interiors.js` — the walkable-interior registry (v0.20): the mansion
    upstairs, the cathedral nave, the cabin, the bail-bonds office — tile
    maps, furnishings, and named spots that turn into menus.
- `src/save/` — keeping a night (no DOM either; storage and clock are handed in):
  - `record.js` — a `Game` as plain data and back. Every field a `Game` holds is
    listed there as kept or forgotten, and a test fails until a new one is.
  - `store.js` — the one record in `localStorage`, and all the ways that fails.
  - `session.js` — which night you are in, when it is written down, and the
    menu that welcomes you back.
  - `leaving.js` — every way a browser says the page is going, or is back.
- `src/gfx/` — rendering:
  - `palette.js` — the neo-noir smokey-darks-and-purples palette, and its
    heaven counterpart: every night color has a rose/gold/pastel twin under
    the same key, applied as a draw-time remap so heaven costs the art
    modules nothing.
  - `sprites.js` — person/dog/ball/heart pixel maps with reference-cadence
    walk cycles.
  - `font.js` — bold variable-width 8px caption font (pure data + geometry),
    with word-wrap.
  - `trees.js` — procedural trees, ordered-dithered a pixel at a time
    over bark and canopy ramps.
  - `renderer.js` — y-sorted painter with cached tree rasters, the dotted
    leash, character-anchored captions, the turn-based frame, the memory
    minimap and its landmark glyphs, and a smoothed camera; presentation
    runs at the reference's chunky ~15 fps while the simulation stays 60 Hz.
- `src/audio/` — the event→sound map and a WebAudio engine that renders each
  cue once into a cached buffer.
- `vendor/8bit-sfx/` — a byte-identical slice of the `8bit-sfx` 1.0.0
  synthesis engine, vendored because a no-build static site cannot import
  from `node_modules`. `tests/sfx-package.test.mjs` pins it to the installed
  package and compares rendered samples, so it cannot drift.
- `src/main.js` — browser bootstrap: input, fixed-step loop, integer scaling.
- `src/version.js` — the version saves are stamped with (kept in step with
  `package.json` by a test), so an old tab never writes over a newer one's night.

## Development

```
npm test           # bash tests/run-tests.sh — version sync + node --test
```

CI (`.github/workflows/validate.yml`) runs the same script on every push/PR.
The workflow standard for this repo lives in `.claude/CLAUDE.md`.
