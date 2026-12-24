// Keeping a night (v0.22): the record in src/save/record.js has to hold
// everything the simulation reads, or a woken game quietly turns into a
// different one. The heart of this file is the twin test — a night written
// down and woken plays on exactly like the one that never stopped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game, MAX_HP, BATTLE_RADIUS, HINT_PERIOD } from '../src/core/game.js';
import { REGION, biomeAt } from '../src/core/terrain.js';
import { INTERIOR_KINDS } from '../src/core/interiors.js';
import { feetBox } from '../src/core/entities.js';
import { mulberry32, resumableRng } from '../src/core/rng.js';
import { GLYPHS, measureText } from '../src/gfx/font.js';
import {
  SOUL, PLANE, APART, TRANSIENT, UnreadableNight,
  recordNight, wakeNight, whatIsWrong, isFromLater, describeNight,
} from '../src/save/record.js';
import { VERSION } from '../src/version.js';

const STEP = 1 / 60;

function runSeconds(g, seconds, input = {}) {
  const steps = Math.ceil(seconds / STEP);
  for (let i = 0; i < steps; i++) g.update(STEP, input);
}

/** Through JSON and back, the way localStorage will carry it. */
const paper = (record) => JSON.parse(JSON.stringify(record));
const rewake = (g) => wakeNight(paper(recordNight(g)));

/** A busy, slightly chaotic player — but the same one every time. */
function wanderer(seed) {
  const r = mulberry32(seed);
  let hold = {};
  let left = 0;
  return (g) => {
    if (g.choice) return r() < 0.08 ? { action: true } : r() < 0.2 ? { down: true } : {};
    if (left-- <= 0) {
      left = 20 + Math.floor(r() * 160);
      const d = Math.floor(r() * 9);
      hold = { up: d < 3, down: d > 5, left: d % 3 === 0, right: d % 3 === 2 };
    }
    const input = { ...hold };
    if (r() < 0.004) input.action = true;
    if (r() < 0.002) input.swap = true;
    if (r() < 0.001) input.sheet = true;
    return input;
  };
}

/** Play the original and its woken twin side by side; they may never differ. */
function assertTwins(original, label, seconds = 20, seed = 5) {
  const twin = rewake(original);
  original.events.length = 0;
  assert.deepEqual(paper(recordNight(twin)), paper(recordNight(original)), `${label}: woken different`);
  const a = wanderer(seed);
  const b = wanderer(seed);
  for (let i = 0; i < seconds * 60; i++) {
    original.update(STEP, a(original));
    twin.update(STEP, b(twin));
    if (i % 60 === 59) {
      assert.deepEqual(twin.events, original.events, `${label}: heard something different by ${(i + 1) / 60}s`);
      assert.deepEqual(paper(recordNight(twin)), paper(recordNight(original)), `${label}: drifted apart by ${(i + 1) / 60}s`);
      original.events.length = 0;
      twin.events.length = 0;
    }
  }
}

/** The first real (generated, not planted) feature of a kind, near home. */
function findFeature(world, field, where = () => true, span = 60) {
  for (let ring = 0; ring <= span; ring++) {
    for (let cx = -ring; cx <= ring; cx++) {
      for (let cy = -ring; cy <= ring; cy++) {
        if (Math.max(Math.abs(cx), Math.abs(cy)) !== ring) continue;
        const f = world.chunkAt(cx, cy)[field].find(where);
        if (f) return f;
      }
    }
  }
  return null;
}

// --- The dice ----------------------------------------------------------------

test('resumableRng is mulberry32 that knows where it is', () => {
  const plain = mulberry32(77);
  const known = resumableRng(77);
  for (let i = 0; i < 500; i++) assert.equal(known(), plain(), 'the same stream');
  const later = resumableRng(known.state());
  for (let i = 0; i < 500; i++) assert.equal(later(), known(), 'picked up mid-stream');
});

test('closing the tab is not a reroll: a woken night rolls what it was going to roll', () => {
  const g = new Game(9, { story: false });
  for (let i = 0; i < 13; i++) g.d20();
  const twin = rewake(g);
  const rolls = (x) => Array.from({ length: 40 }, () => x.d20());
  assert.deepEqual(rolls(twin), rolls(g));
});

// --- Twins -------------------------------------------------------------------

test('a night written down and woken plays on exactly like one that never stopped', () => {
  for (const seed of [1, 7, 42, 1234]) {
    const g = new Game(seed);
    const player = wanderer(seed);
    for (let leg = 0; leg < 3; leg++) {
      for (let i = 0; i < 60 * 40; i++) g.update(STEP, player(g));
      assertTwins(g, `seed ${seed}, leg ${leg}`, 12, seed * 31 + leg);
    }
  }
});

test('mid-fetch, the ball is still in the air when you wake', () => {
  const g = new Game(3, { story: false });
  g.throwBall();
  runSeconds(g, 0.2);
  assert.equal(g.fetch, 'thrown');
  assertTwins(g, 'mid-fetch');
});

test('heaven and the night both keep their places', () => {
  const g = new Game(5, { story: false });
  const player = wanderer(5);
  for (let i = 0; i < 60 * 30; i++) g.update(STEP, player(g));
  g.choice = null;
  if (g.active === 'dog') g.swapControl();
  const below = { x: g.person.x, y: g.person.y, memory: g.memory.size };
  g.enterHeaven();
  runSeconds(g, 4, { left: true });
  assertTwins(g, 'in heaven');

  const up = new Game(5, { story: false });
  up.enterHeaven();
  runSeconds(up, 4, { left: true });
  const light = { x: up.person.x, y: up.person.y };
  up.returnFromHeaven();
  const woken = rewake(up);
  assert.equal(woken.plane, 'night');
  woken.enterHeaven();
  assert.deepEqual({ x: woken.person.x, y: woken.person.y }, light, 'heaven remembers you between visits');
  assert.equal(woken.world.biomeSet, 'heaven', 'and deals from its own deck');

  g.choice = null;
  g.enterHeaven(); // from heaven, the set leads back down
  assert.ok(g.memory.size >= below.memory, 'the night kept its map');
});

test('waking under any roof: the same room, and a door that still leads out', () => {
  for (const kind of INTERIOR_KINDS) {
    const g = new Game(1, { story: false });
    if (kind === 'cathedral') g.enterHeaven();
    const back = { px: 40, py: 40, dx: 25, dy: 44 };
    g.enterInterior(kind, `t:${kind}`, back);
    runSeconds(g, 0.5);
    const twin = rewake(g);
    assert.equal(twin.location, kind);
    assert.deepEqual(twin.mansionReturn, back);
    twin.exitInterior();
    assert.equal(twin.location, 'world');
    assert.ok(Math.hypot(twin.person.x - 40, twin.person.y - 40) < 60, `${kind}: back on the doorstep`);
  }
});

test('mid-battle, the fight is exactly where you left it', () => {
  const g = new Game(2, { story: false });
  const z = findFeature(g.world, 'zombies');
  assert.ok(z, 'seed 2 has a zombie somewhere');
  g.person.x = z.x - BATTLE_RADIUS + 20;
  g.person.y = z.y;
  g.dog.x = g.person.x - 20;
  g.dog.y = g.person.y;
  runSeconds(g, 0.5);
  assert.equal(g.mode, 'turn', 'the zombie noticed');
  runSeconds(g, 0.3, { right: true });
  g.choice = null;
  g.warded = true;
  g.zombieHp.set(`z:${z.x},${z.y}`, 2);
  const twin = rewake(g);
  assert.equal(twin.mode, 'turn');
  assert.equal(twin.moveLeft, g.moveLeft, 'no fresh steps for reloading');
  assert.equal(twin.warded, true);
  assert.equal(twin.zombieHp.get(`z:${z.x},${z.y}`), 2, 'and it is still hurt');
  assertTwins(g, 'mid-battle');
});

test('an open menu is still open: a level is not lost by closing the tab on it', () => {
  const g = new Game(4, { story: false });
  g.gainXp(10);
  assert.equal(g.choice.kind, 'levelup');
  g.choiceIndex = 2;
  const twin = rewake(g);
  assert.deepEqual(twin.choice, g.choice);
  assert.equal(twin.choiceIndex, 2);
  twin.resolveChoice('str');
  twin.resolveChoice('int');
  assert.equal(twin.stats.str, 3);
  assert.equal(twin.stats.int, 3);
  assert.equal(twin.choice, null, 'both points spent');
});

// --- Nothing forgotten -------------------------------------------------------

/** Every field a Game holds: the constructor's, plus any it grows later. */
function gameFields() {
  const src = readFileSync(new URL('../src/core/game.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export class Game {'));
  const found = new Set(Object.keys(new Game(1)));
  for (const m of body.matchAll(/this\.([A-Za-z_]\w*)\s*(?:=(?!=)|\+\+|--|[-+*/]=|\?\?=)/g)) found.add(m[1]);
  return found;
}

test('every field a game holds is either kept or forgotten on purpose', () => {
  const known = new Set([...Object.keys(SOUL), ...PLANE, ...APART, ...TRANSIENT]);
  const fields = gameFields();
  for (const f of fields) {
    assert.ok(known.has(f), `Game.${f} is new: add it to SOUL (kept) or TRANSIENT (forgotten) in src/save/record.js`);
  }
  for (const k of known) assert.ok(fields.has(k), `src/save/record.js names ${k}, which no Game holds`);
});

/** A game in which nothing is still at its starting value. */
function livedIn() {
  const g = new Game(6, { story: false });
  runSeconds(g, 3, { right: true });
  Object.assign(g, {
    active: 'dog', time: 4321.5, level: 7, xp: 3, statPoints: 1, hp: 4, drunk: 77.25,
    caption: { text: 'GOOD DOG', t: 1.25 }, captionQueue: ['+4 XP'], captionSticky: true,
    fetchTime: 2.5, hintTimer: 3.5, ambientTimer: 4.5, ambientIndex: 5, seenInflatables: true,
    inflatableCheck: 0.11, encounterCheck: 0.12, memoryCheck: 0.13, battleCheck: 0.14, clockTick: 1.5,
    hasBone: true, boneMeat: true, meatNibbled: true, boneNamed: true, boatNamed: true,
    goldGiven: 6, coins: 31, wood: 12, hasAxe: true, hasRope: true, hasManual: true, hasBoat: true,
    hasLamp: true, hasPipe: true, pipeSpent: true, swimming: true, godMet: true, islandBlessed: true,
    tippedDetective: true, dazed: true, breathed: true, paper: 3, hasBook: true, hasSword: true,
    hasWand: true, warded: true, shielded: true, mode: 'turn', turn: 'foes', moveLeft: 12.5, round: 3,
    wizardGrump: 1, pirtsJoke: 2, fireTale: 1, keptTold: true, choiceIndex: 1,
  });
  g.stats = { str: 3, int: 4, wis: 5, dex: 6, con: 7, cha: 8 };
  g.slots = { 1: 2, 2: 3, 3: 4 };
  g.stepAcc = { person: 3.25, dog: 4.25 };
  g.nav = { stuck: 0.1, detour: 0.2, side: -1 };
  g.spells = ['ember', 'bolt'];
  g.scrolls = { mend: 2 };
  g.battleFoes = ['z:1,2'];
  g.dumpstersOut = new Set(['d:1,2']);
  g.polishedLamps = new Set(['l:3,4']);
  g.choice = { kind: 'cat', key: 'c:1,2', x: 1, y: 2, title: 'A CAT', body: ['A LINE'], options: [{ id: 'talk', label: 'TALK' }, { id: 'pet', label: 'PET' }] };
  // ...and the parts of it that belong to one plane.
  g.encounterDone.add('c:5,6');
  g.zombieHp.set('z:1,2', 3);
  g.foeOffsets.set('z:1,2', { dx: 4.5, dy: -6.5 });
  g.choiceCooldown = { key: 'c:5,6', x: 5, y: 6 };
  g.cooldownKeys.add('c:5,6');
  g.styxSeen = true;
  g.fetch = 'thrown';
  g.ball = { x: 1.5, y: 2.5, vx: 3, vy: -4, carried: false };
  Object.assign(g.person, { facing: -1, walking: true, animTime: 9.5, following: true });
  Object.assign(g.dog, { facing: -1, walking: true, animTime: 8.5, following: true });
  return g;
}

test('every kept field survives the page', () => {
  const g = livedIn();
  const fresh = new Game(6, { story: false });
  for (const field of Object.keys(SOUL)) {
    assert.notDeepEqual(g[field], fresh[field], `livedIn() leaves ${field} at its default, so this test proves nothing about it`);
  }
  const twin = rewake(g);
  for (const field of Object.keys(SOUL)) assert.deepEqual(twin[field], g[field], field);
  for (const field of PLANE) {
    if (field === 'world') continue;
    assert.deepEqual(twin[field], g[field], field);
  }
  assert.equal(twin.world.seed, g.world.seed);
  for (const who of ['person', 'dog']) assert.deepEqual(twin[who], g[who], who);
  assert.equal(twin.homeAngle, g.homeAngle, 'home is still in the same direction');
});

test('the remembered map is redrawn from the seed, not carried', () => {
  const g = new Game(8, { story: false });
  runSeconds(g, 1);
  g.person.x += REGION * 3;
  g.dog.x = g.person.x - 20;
  runSeconds(g, 1);
  const record = paper(recordNight(g));
  for (const entry of record.planes.night.memory) assert.equal(entry.length, 3, 'a place and a time, nothing else');
  const twin = wakeNight(record);
  assert.deepEqual([...twin.memory], [...g.memory]);
});

// --- Older pages, torn pages -------------------------------------------------

test('a record from before a feature existed wakes with that feature at its start', () => {
  const record = paper(recordNight(livedIn()));
  delete record.soul.fireTale;
  delete record.soul.hasWand;
  delete record.soul.stats.cha;
  const g = wakeNight(record);
  const fresh = new Game(1);
  assert.equal(g.fireTale, fresh.fireTale);
  assert.equal(g.hasWand, false);
  assert.equal(g.stats.cha, fresh.stats.cha);
  assert.equal(g.stats.str, 3, 'and the rest is untouched');
});

test('a record that no longer makes sense is refused, not half-loaded', () => {
  const good = () => paper(recordNight(livedIn()));
  assert.equal(whatIsWrong(good()), null);
  const torn = {
    'not a record': () => null,
    'an array': () => [],
    'no version': (r) => { delete r.by; return r; },
    'a version made of words': (r) => { r.by = 'latest'; return r; },
    'no soul': (r) => { delete r.soul; return r; },
    'no planes': (r) => { delete r.planes; return r; },
    'no night': (r) => { r.planes.night = null; return r; },
    'in a heaven that was never kept': (r) => { r.plane = 'heaven'; r.planes.heaven = null; return r; },
    'nowhere (NaN becomes null)': (r) => { r.planes.night.px = null; return r; },
    'past the edge of counting': (r) => { r.planes.night.px = 1e300; return r; },
    'a room that does not exist': (r) => { r.planes.night.location = 'basement'; return r; },
    'indoors with no way back': (r) => { r.planes.night.location = 'cabin'; r.planes.night.mansionReturn = null; return r; },
    'a menu with nothing on it': (r) => { r.soul.choice.options = []; return r; },
    'hit points made of words': (r) => { r.soul.hp = 'ten'; return r; },
    'a mood nobody has': (r) => { r.soul.mode = 'dancing'; return r; },
    'no dice': (r) => { delete r.rng; return r; },
  };
  for (const [name, tear] of Object.entries(torn)) {
    const r = tear(good());
    assert.equal(typeof whatIsWrong(r), 'string', `${name}: should be refused`);
    assert.throws(() => wakeNight(r), UnreadableNight, name);
  }
});

test('a record knows which version wrote it, and a page knows if that was later', () => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const by = (...v) => isFromLater({ by: v.join('.') });
  assert.equal(recordNight(new Game(1)).by, VERSION);
  assert.equal(by(major, minor, patch), false, 'its own');
  assert.equal(by(major, minor, patch + 1), true);
  assert.equal(by(major, minor + 1, 0), true);
  assert.equal(by(major + 1, 0, 0), true);
  assert.equal(by(major, minor - 1, 99), false, 'older, whatever the patch');
  // Compared as numbers, not letters: 0.100.0 is later than 0.22.0, and 0.9.0 is not.
  assert.equal(by(major, Number(`1${'0'.repeat(String(minor).length)}`), 0), true);
  if (minor > 9) assert.equal(by(major, 9, 0), false);
  for (const junk of [null, {}, { by: 'latest' }, { by: 7 }]) assert.equal(isFromLater(junk), false, 'junk is not later, only junk');
});

test('unknown spells and spent numbers are tidied, not fatal', () => {
  const record = paper(recordNight(livedIn()));
  record.soul.spells.push('a-spell-from-tomorrow');
  record.soul.scrolls['a-spell-from-tomorrow'] = 3;
  record.soul.hp = 99;
  record.planes.night.ball = null; // a fetch with nothing to fetch would never end
  const g = wakeNight(record);
  assert.deepEqual(g.spells, ['ember', 'bolt']);
  assert.deepEqual(g.scrolls, { mend: 2 });
  assert.equal(g.hp, MAX_HP);
  assert.equal(g.fetch, 'idle');
  g.choice = null;
  g.openIconDetail('scrolls-item'); // would throw on a scroll nobody can name
});

test('however a page is torn, it either wakes and walks or is refused — it never crashes', () => {
  const source = JSON.stringify(recordNight(livedIn()));
  const paths = [];
  const visit = (node, path) => {
    paths.push(path);
    if (node && typeof node === 'object') for (const k of Object.keys(node)) visit(node[k], [...path, k]);
  };
  visit(JSON.parse(source), []);
  let woke = 0;
  let refused = 0;
  for (const path of paths) {
    if (path.length === 0) continue;
    for (const junk of [null, -1, 1e308, 'x', [], {}, true, undefined]) {
      const r = JSON.parse(source);
      let at = r;
      for (const k of path.slice(0, -1)) at = at[k];
      if (junk === undefined) delete at[path.at(-1)];
      else at[path.at(-1)] = junk;
      if (whatIsWrong(r) !== null) {
        refused++;
        continue;
      }
      const g = wakeNight(r);
      g.choice = null;
      for (let i = 0; i < 4; i++) g.update(STEP, { right: true, action: i === 2 });
      woke++;
    }
  }
  assert.ok(woke > 100 && refused > 100, `both happened (${woke} woke, ${refused} refused)`);
});

test('if the world shifted under a sleeper, they wake beside the tree, not inside it', () => {
  const g = new Game(1, { story: false });
  const tree = findFeature(g.world, 'trees', (t) => t.kind === 'tree');
  const record = paper(recordNight(g));
  Object.assign(record.planes.night, { px: tree.x, py: tree.y });
  const woken = wakeNight(record);
  const b = feetBox(woken.person);
  assert.equal(woken.world.collides(b.x, b.y, b.w, b.h), false, 'standing on open ground');
  assert.ok(Math.hypot(woken.person.x - tree.x, woken.person.y - tree.y) < 80, 'and close by');
});

// --- Size, and the words on the way back in ----------------------------------

test('a long night still fits in a pocket', () => {
  const g = new Game(12, { story: false });
  g.world.collides = () => false;
  for (let i = 0; i < 1200; i++) {
    g.person.x = (i % 40) * REGION;
    g.person.y = Math.floor(i / 40) * REGION;
    g.updateMemory();
    g.encounterDone.add(`d:${i * 961},${i * 13}`);
  }
  const size = JSON.stringify(recordNight(g)).length;
  assert.ok(size < 150_000, `1200 regions of walking weigh ${size} characters`);
});

test('the way back in says who, where, and how long ago', () => {
  const MIN = 60_000;
  const now = 1_800_000_000_000;
  const g = new Game(1);
  g.time = 30;
  assert.deepEqual(describeNight(g, now - 20_000, now), [
    'LEVEL 1, ALL ALONE',
    'SOMEWHERE IN THE OAK WOODS',
    'A FEW STEPS IN, LEFT JUST NOW',
  ]);
  g.together = true;
  g.level = 3;
  g.time = 72 * 60;
  const ago = (ms) => describeNight(g, now - ms, now)[2];
  assert.equal(describeNight(g, now, now)[0], 'LEVEL 3, WITH THE DOG');
  assert.equal(ago(5 * MIN), '72 MINUTES IN, LEFT 5 MINUTES AGO');
  assert.equal(ago(60 * MIN), '72 MINUTES IN, LEFT AN HOUR AGO');
  assert.equal(ago(5 * 60 * MIN), '72 MINUTES IN, LEFT 5 HOURS AGO');
  assert.equal(ago(50 * 60 * MIN), '72 MINUTES IN, LEFT 2 DAYS AGO');
  assert.equal(ago(-50 * MIN), '72 MINUTES IN, LEFT JUST NOW', 'a clock that ran backwards');
  g.time = 5 * 3600;
  assert.equal(ago(24 * 60 * MIN), '5 HOURS IN, LEFT A DAY AGO');
});

test('every place you can stop has a name, typeset and narrow enough for a phone', () => {
  const now = 1_800_000_000_000;
  const seen = new Set();
  const check = (g) => {
    g.level = 88;
    g.time = 99 * 3600;
    const lines = describeNight(g, now - 400 * 86_400_000, now);
    assert.equal(lines.length, 3);
    for (const line of lines) {
      assert.ok(measureText(line) <= 390 - 8 - 12, `too wide for a phone: ${line}`);
      for (const ch of line) assert.ok(ch === ' ' || ch in GLYPHS, `no glyph for '${ch}' in ${line}`);
    }
    seen.add(lines[1]);
  };
  for (const kind of INTERIOR_KINDS) {
    const g = new Game(1, { story: false });
    if (kind === 'cathedral') g.enterHeaven();
    g.enterInterior(kind, `t:${kind}`, { px: 0, py: 0, dx: -15, dy: 4 });
    check(g);
  }
  assert.equal(seen.size, INTERIOR_KINDS.length, 'every room has a name of its own');
  for (const plane of ['night', 'heaven']) {
    const g = new Game(1, { story: false });
    if (plane === 'heaven') g.enterHeaven();
    for (let rx = -12; rx <= 12; rx++) {
      for (let ry = -12; ry <= 12; ry++) {
        g.person.x = rx * REGION + REGION / 2;
        g.person.y = ry * REGION + REGION / 2;
        assert.ok(biomeAt(g.world.seed, rx, ry));
        check(g);
      }
    }
  }
});

// --- Waking up ---------------------------------------------------------------

test('waking greets you, and a lost dog whimpers sooner', () => {
  const alone = rewake(new Game(1));
  alone.wake();
  assert.equal(alone.caption.text, 'YOU OPEN YOUR EYES. THE WOODS ARE STILL HERE');
  assert.ok(alone.hintTimer > HINT_PERIOD - 6, 'the first hint is not far off');

  const pair = rewake(new Game(1, { story: false }));
  pair.wake();
  assert.deepEqual([pair.caption.text, ...pair.captionQueue], ['YOU OPEN YOUR EYES. THE WOODS ARE STILL HERE', 'SO IS THE DOG']);

  const up = new Game(1, { story: false });
  up.enterHeaven();
  const above = rewake(up);
  above.wake();
  assert.match([above.caption.text, ...above.captionQueue].join(' '), /THE LIGHT NEVER LEFT/);

  const indoors = new Game(1, { story: false });
  indoors.enterInterior('cabin', 'cb:t', { px: 0, py: 0, dx: -15, dy: 4 });
  const room = rewake(indoors);
  room.wake();
  assert.match(room.caption.text, /SAME ROOM, SAME NIGHT/);
});

test('a one-shot story line still playing when you left finishes before the greeting', () => {
  const g = new Game(1);
  g.world.collides = () => false;
  g.person.x = g.dog.x - 30;
  g.person.y = g.dog.y;
  g.update(STEP, {});
  assert.equal(g.caption.text, 'A FRIENDLY LOST DOG!');
  const woken = rewake(g);
  woken.wake();
  assert.equal(woken.caption.text, 'A FRIENDLY LOST DOG!');
  assert.equal(woken.captionQueue[0], 'TOGETHER WE WILL FIND HOME');
});
