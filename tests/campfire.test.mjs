// Campfires (v0.22): Act 3's "rare clearings with a small fire: a save point /
// rest beat". Where they stand, what they keep away, what sitting by one does,
// and that adding them left the rest of every older world exactly as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  Game, ABILITIES, MAX_HP, FIRE_HEAL, INTERACT_REACH, ZOMBIE_LEASH, BATTLE_RADIUS,
} from '../src/core/game.js';
import {
  REGION, campfireAt, regionInfo, regionLandmarks, isHomeRegion, isWater, FIRE_CLEARING,
} from '../src/core/terrain.js';
import { World, generateChunk, CHUNK } from '../src/core/world.js';
import { SOUNDS } from '../src/audio/sfx.js';
import { GLYPHS } from '../src/gfx/font.js';
import { PALETTE } from '../src/gfx/palette.js';
import {
  CAMPFIRE_SPRITE, CAMPFIRE_COLORS, campfirePixels, fireGlowPixels,
} from '../src/gfx/encounters.js';
import { Renderer, memoryGlyphs, legendRows, HUD_CELL, SCREEN_W, SCREEN_H, sheetLines } from '../src/gfx/renderer.js';

const STEP = 1 / 60;
const SEED = 77;

function runSeconds(g, seconds, input = {}) {
  const steps = Math.ceil(seconds / STEP);
  for (let i = 0; i < steps; i++) g.update(STEP, input);
}

/** Every campfire within a square of regions. */
function fires(seed, span = 20) {
  new World(seed);
  const out = [];
  for (let rx = -span; rx <= span; rx++) {
    for (let ry = -span; ry <= span; ry++) {
      const fire = campfireAt(seed, rx, ry);
      if (fire) out.push({ rx, ry, ...fire });
    }
  }
  return out;
}

/** A game standing beside a real campfire. */
function byTheFire({ together = true, seed = SEED } = {}) {
  const g = new Game(seed, { story: !together });
  const fire = fires(seed)[0];
  g.person.x = fire.x + 24;
  g.person.y = fire.y + 8;
  if (together) {
    g.dog.x = g.person.x + 20;
    g.dog.y = g.person.y;
  }
  g.caption = null;
  g.captionQueue = [];
  g.events.length = 0;
  return { g, fire, key: `cf:${fire.x},${fire.y}` };
}

const lines = (g) => [g.caption?.text, ...g.captionQueue].filter(Boolean);
const quiet = (g) => {
  g.caption = null;
  g.captionQueue = [];
};

// --- Where they stand --------------------------------------------------------

test('campfires are deterministic, rare, dry, and never in the home woods', () => {
  const found = fires(SEED);
  const regions = 41 * 41;
  assert.ok(found.length > regions / 16, `common enough to find (${found.length} in ${regions})`);
  assert.ok(found.length < regions / 6, `rare enough to matter (${found.length} in ${regions})`);
  for (const f of found) {
    assert.deepEqual(campfireAt(SEED, f.rx, f.ry), { x: f.x, y: f.y });
    assert.equal(isHomeRegion(f.rx, f.ry), false);
    assert.equal(Math.floor(f.x / REGION), f.rx);
    assert.equal(Math.floor(f.y / REGION), f.ry);
    for (const [dx, dy] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]]) {
      assert.equal(isWater(SEED, f.x + dx, f.y + dy), false, 'somewhere to sit, not a swim');
    }
  }
});

test('they keep to themselves: no towns, and no doorsteps', () => {
  for (const seed of [1, 7, SEED]) {
    for (const f of fires(seed)) {
      const info = regionInfo(seed, f.rx, f.ry);
      assert.equal(info.town, null);
      assert.equal(info.qtown, null);
      for (const p of [info.cabin, info.mansion, info.cave]) {
        if (p) assert.ok(Math.hypot(p.x - f.x, p.y - f.y) >= 200, 'a walk away from any door');
      }
    }
  }
});

test('heaven has no campfires; it is warm enough', () => {
  const heaven = new World(SEED ^ 0x1234, 'heaven');
  for (let rx = -15; rx <= 15; rx++) {
    for (let ry = -15; ry <= 15; ry++) assert.equal(campfireAt(heaven.seed, rx, ry), null);
  }
});

test('the clearing is clear, and nothing hungry stands within reach of the light', () => {
  for (const f of fires(SEED).slice(0, 40)) {
    let seen = 0;
    for (let cx = f.rx * 4; cx < f.rx * 4 + 4; cx++) {
      for (let cy = f.ry * 4; cy < f.ry * 4 + 4; cy++) {
        const chunk = generateChunk(SEED, cx, cy);
        seen += chunk.campfires.length;
        const away = (o) => Math.hypot(o.x - f.x, o.y - f.y);
        for (const field of ['trees', 'rocks', 'dumpsters', 'cats', 'lamps', 'pipes', 'inflatables']) {
          for (const o of chunk[field]) assert.ok(away(o) >= FIRE_CLEARING, `${field} in the clearing`);
        }
        for (const z of chunk.zombies) {
          assert.ok(
            away(z) > ZOMBIE_LEASH + BATTLE_RADIUS + INTERACT_REACH,
            'at the end of its leash, no zombie can pick a fight with somebody sitting here',
          );
        }
      }
    }
    assert.equal(seen, 1, 'and it stands in exactly one chunk');
  }
});

test('regions without a fire are byte-identical to v0.21', () => {
  // Hashes of generateChunk() output from the v0.21.0 source, over every
  // region in a 9x9 block that did not grow a campfire.
  const V021 = {
    1: 'b5ffccb007ed4264',
    77: '7ee2e6ddd154fb2e',
  };
  for (const [seed, want] of Object.entries(V021)) {
    new World(Number(seed));
    const h = createHash('sha256');
    for (let rx = -4; rx <= 4; rx++) {
      for (let ry = -4; ry <= 4; ry++) {
        if (campfireAt(Number(seed), rx, ry)) continue;
        for (let cx = rx * 4; cx < rx * 4 + 4; cx++) {
          for (let cy = ry * 4; cy < ry * 4 + 4; cy++) {
            const { campfires, ...older } = generateChunk(Number(seed), cx, cy);
            assert.equal(campfires.length, 0);
            h.update(JSON.stringify(older));
          }
        }
      }
    }
    assert.equal(h.digest('hex').slice(0, 16), want, `seed ${seed}`);
  }
});

test('you walk around a fire, not through it', () => {
  const world = new World(SEED);
  const f = fires(SEED)[0];
  assert.equal(world.collides(f.x - 4, f.y - 4, 9, 5), true, 'solid at its stones');
  assert.equal(world.collides(f.x + 24, f.y + 4, 9, 5), false, 'open beside it');
  assert.equal(CHUNK * 4, REGION);
});

// --- Sitting by one ----------------------------------------------------------

test('a fire can be clicked, and offers at least four things to do', () => {
  for (const together of [true, false]) {
    const { g, fire, key } = byTheFire({ together });
    assert.ok(g.interactables().some((it) => it.kind === 'campfire' && it.key === key));
    assert.equal(g.interactAt(fire.x, fire.y - 4), true);
    assert.equal(g.choice.kind, 'campfire');
    assert.ok(g.choice.options.length >= 4);
    assert.ok(g.events.includes('crackle'));
    const far = byTheFire({ together }).g;
    far.person.x = fire.x + INTERACT_REACH * 3;
    far.interactAt(fire.x, fire.y - 4);
    assert.equal(far.choice, null, 'out of reach, you walk over first');
    assert.equal(far.pendingInteract.kind, 'campfire');
  }
});

test('sitting a while mends you, rests every slot, and asks for the night to be kept', () => {
  const { g, key } = byTheFire();
  for (const a of ABILITIES) g.stats[a] = 14;
  g.spells = ['ember'];
  g.hp = 4;
  g.breathed = true;
  g.interactNearest();
  g.resolveChoice('sit');
  assert.equal(g.hp, 4 + FIRE_HEAL);
  assert.deepEqual(g.slots, { 1: g.maxSlots(1), 2: g.maxSlots(2), 3: g.maxSlots(3) });
  assert.equal(g.breathed, false);
  assert.equal(g.asks, 'keep');
  assert.ok(g.encounterDone.has(`${key}:low`), 'and the fire burns low');
  assert.match(lines(g)[0], /^THE DOG SLEEPS\. YOU WATCH THE SPARKS/);
});

test('alone, the other side of the fire is empty', () => {
  const { g } = byTheFire({ together: false });
  g.hp = 5;
  g.interactNearest();
  assert.ok(g.choice.options.some((o) => o.label === 'TALK TO THE DARK'));
  g.resolveChoice('sit');
  assert.equal(lines(g).some((l) => l.includes('DOG')), false);
});

test('a low fire still keeps your place, but has no warmth left to give', () => {
  const { g } = byTheFire();
  g.hp = 1;
  g.interactNearest();
  g.resolveChoice('sit');
  const after = g.hp;
  g.asks = null;
  g.slots[1] = 0;
  g.interactNearest();
  assert.equal(g.choice.title, 'A SMALL FIRE, BURNING LOW');
  g.resolveChoice('sit');
  assert.equal(g.hp, after);
  assert.equal(g.slots[1], 0);
  assert.equal(g.asks, 'keep');
});

test('sitting down when nothing hurts does not use the fire up', () => {
  const { g, key } = byTheFire();
  g.interactNearest();
  g.resolveChoice('sit');
  assert.equal(g.encounterDone.has(`${key}:low`), false, 'the warmth waits for you');
  assert.equal(g.asks, 'keep', 'but the night still keeps your place');
  assert.equal(lines(g).some((l) => l.includes('+3 HP')), false);
  g.spells = ['ember'];
  g.slots[1] = 0; // a spent slot counts as something to mend
  g.interactNearest();
  g.resolveChoice('sit');
  assert.equal(g.slots[1], g.maxSlots(1));
  assert.ok(g.encounterDone.has(`${key}:low`));
});

test('a plank stands the flames back up; empty hands do not', () => {
  const { g, key } = byTheFire();
  g.hp = 2;
  g.interactNearest();
  g.resolveChoice('sit');
  g.interactNearest();
  g.resolveChoice('feed');
  assert.ok(g.encounterDone.has(`${key}:low`), 'nothing to feed it');
  assert.equal(g.wood, 0);
  g.wood = 2;
  g.interactNearest();
  assert.ok(g.choice.options.some((o) => o.label === 'FEED IT A PLANK (2 HELD)'));
  g.resolveChoice('feed');
  assert.equal(g.wood, 1);
  assert.equal(g.encounterDone.has(`${key}:low`), false);
  g.hp = 2;
  g.interactNearest();
  g.resolveChoice('sit');
  assert.equal(g.hp, 2 + FIRE_HEAL, 'and it can warm you again');
  assert.ok(g.hp <= MAX_HP);
});

test('the sparks lean toward home', () => {
  const { g } = byTheFire();
  g.interactNearest();
  g.resolveChoice('sparks');
  assert.equal(lines(g)[0], `THE SPARKS LEAN ${g.homeCompass()}`);
});

test('the dog likes all three stories', () => {
  const { g } = byTheFire();
  const heard = new Set();
  for (let i = 0; i < 6; i++) {
    quiet(g);
    g.interactNearest();
    g.resolveChoice('tale');
    heard.add(lines(g)[0]);
  }
  assert.equal(heard.size, 3);
});

test('everything said at the fire can be typeset, and has a sound', () => {
  const said = new Set();
  for (const together of [true, false]) {
    for (const wood of [0, 3]) {
      for (const low of [false, true]) {
        const { g, key } = byTheFire({ together });
        for (const id of ['leave', 'sit', 'sit', 'sparks', 'feed', 'tale']) {
          quiet(g);
          g.hp = id === 'leave' ? 5 : MAX_HP;
          g.wood = wood;
          g.encounterDone.delete(`${key}:low`);
          if (low) g.encounterDone.add(`${key}:low`);
          g.interactNearest();
          said.add(g.choice.title);
          for (const o of g.choice.options) said.add(o.label);
          g.resolveChoice(id);
          assert.equal(g.choice, null, `${id} closes the menu`);
          for (const l of lines(g)) said.add(l);
        }
        for (const e of g.events) assert.ok(e in SOUNDS, `event '${e}' has no sound`);
      }
    }
  }
  assert.ok(said.size > 20);
  for (const text of said) {
    for (const ch of text) assert.ok(ch === ' ' || ch in GLYPHS, `no glyph for '${ch}' in ${text}`);
  }
  assert.ok('keep' in SOUNDS, 'and the chime for a kept night');
});

// --- On the map, and on the screen -------------------------------------------

function fakeCanvas(w = SCREEN_W, h = SCREEN_H) {
  const ctx = {
    fillStyle: '#000000',
    rects: [],
    fillRect(x, y, rw, rh) { this.rects.push([x, y, rw, rh, this.fillStyle]); },
    drawImage() {},
  };
  return { width: w, height: h, ctx, getContext: () => ctx };
}

test('a fire is remembered on the map, beside whatever else stands there', () => {
  const f = fires(SEED)[0];
  assert.equal(regionLandmarks(SEED, f.rx, f.ry).fire, true);
  assert.equal(regionLandmarks(SEED, 0, 0).fire, false);
  const fire = memoryGlyphs({ biome: 'oak', fire: true }, HUD_CELL);
  assert.ok(fire.length > 0);
  assert.ok(fire.some((g) => g.c === PALETTE.gold));
  const cells = (gs) => new Set(gs.flatMap((g) => {
    const out = [];
    for (let x = g.x; x < g.x + g.w; x++) for (let y = g.y; y < g.y + g.h; y++) out.push(`${x},${y}`);
    return out;
  }));
  for (const g of fire) {
    assert.ok(g.x >= 0 && g.y >= 0 && g.x + g.w <= HUD_CELL && g.y + g.h <= HUD_CELL, 'inside its cell');
  }
  for (const other of ['cabin', 'mansion', 'cave']) {
    const overlap = [...cells(memoryGlyphs({ biome: 'oak', [other]: true }, HUD_CELL))].filter((c) => cells(fire).has(c));
    assert.deepEqual(overlap, [], `does not draw over the ${other}`);
  }
});

test('the map legend fits the page, even a phone', () => {
  for (const w of [612, 404, 378]) {
    const rows = legendRows(w);
    assert.ok(rows.flat().some((it) => it.label === 'FIRE'));
    assert.equal(rows.flat().length, 7, 'every pictogram is explained');
    for (const row of rows) {
      const last = row.at(-1);
      assert.ok(last.x + last.w <= w, `${w}px page: ${last.label} runs off the edge`);
    }
  }
  assert.equal(legendRows(612).length, 1, 'one line where there is room for one');
});

test('campfire art is rectangular, palette-true, and alive', () => {
  const palette = new Set(Object.values(PALETTE));
  const w = CAMPFIRE_SPRITE[0].length;
  for (const row of CAMPFIRE_SPRITE) {
    assert.equal(row.length, w);
    for (const ch of row) assert.ok(ch === '.' || ch in CAMPFIRE_COLORS, `unknown pixel '${ch}'`);
  }
  for (const c of Object.values(CAMPFIRE_COLORS)) assert.ok(palette.has(c));
  assert.deepEqual(campfirePixels(1.5), campfirePixels(1.5), 'deterministic');
  assert.notDeepEqual(campfirePixels(1.5), campfirePixels(1.8), 'and never still');
  for (const p of [...campfirePixels(2), ...fireGlowPixels(2)]) {
    assert.ok(palette.has(p.c));
    assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y));
  }
  const height = (low) => {
    let top = 0;
    for (let t = 0; t < 6; t += 0.1) {
      for (const p of campfirePixels(t, { low, sparks: false })) top = Math.min(top, p.y);
    }
    return -top;
  };
  assert.ok(height(true) < height(false) / 1.5, 'a low fire is visibly low');
});

test('its sparks drift the way home lies', () => {
  const drift = (lean) => {
    let sum = 0;
    let n = 0;
    for (let t = 0; t < 12; t += 0.1) {
      const flames = new Set(campfirePixels(t, { sparks: false }).map((p) => `${p.x},${p.y}`));
      for (const p of campfirePixels(t, { lean })) {
        if (flames.has(`${p.x},${p.y}`)) continue;
        sum += p.x;
        n++;
      }
    }
    return sum / n;
  };
  assert.ok(drift(1) > drift(0) + 1, 'east');
  assert.ok(drift(-1) < drift(0) - 1, 'west');
});

test('the fire is drawn in the woods, with its light on the ground', () => {
  const { g, key } = byTheFire();
  const warm = (game) => {
    const canvas = fakeCanvas();
    new Renderer(canvas, (w, h) => fakeCanvas(w, h)).render(game);
    return canvas.ctx.rects.filter((r) => [PALETTE.gold, PALETTE.goldRose, PALETTE.brass, PALETTE.amber].includes(r[4])).length;
  };
  const high = warm(g);
  assert.ok(high > 80, `a fire and its glow (${high} warm pixels)`);
  g.encounterDone.add(`${key}:low`);
  const low = warm(g);
  assert.ok(low < high && low > 0, `dimmer when low (${low} of ${high})`);
});

test('the pause screen says whether the night is being kept', () => {
  const g = new Game(1, { story: false });
  assert.equal(sheetLines(g).some((l) => l.includes('KEEP') || l.includes('KEPT')), false, 'silent until something is known');
  g.keeping = true;
  assert.ok(sheetLines(g).includes('THE NIGHT IS KEEPING YOUR PLACE'));
  g.keeping = false;
  assert.ok(sheetLines(g).includes('THIS NIGHT IS NOT BEING KEPT'));
});
