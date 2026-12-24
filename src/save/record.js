// A night, written down (v0.22).
//
// The simulation is a pure function of its state and its input, so keeping a
// night means keeping every field that state is made of: miss one and the
// woken game is quietly a different game. This module turns a Game into plain
// JSON-safe data and back. No storage, no clock, no DOM.
//
// Adding a field to Game? Name it in SOUL (kept) or TRANSIENT (forgotten on
// purpose) — tests/save.test.mjs fails until you do. Older records simply
// lack the new field and wake with its starting value. If a field ever
// changes MEANING, translate records whose `by` is older in wakeNight().

import { Game, ABILITIES, MAX_HP, SPELLS } from '../core/game.js';
import { World } from '../core/world.js';
import { REGION, biomeAt, regionAt, regionInfo, regionLandmarks } from '../core/terrain.js';
import { INTERIOR_KINDS } from '../core/interiors.js';
import { feetBox } from '../core/entities.js';
import { resumableRng } from '../core/rng.js';
import { VERSION } from '../version.js';

/** Thrown by wakeNight(); the message is the path of the first bad field. */
export class UnreadableNight extends Error {}

// --- What a sound record looks like ------------------------------------------
//
// A check takes (value, path) and returns null when the value is sound, or
// the path of whatever is wrong with it.

const SEMVER = /^(\d+)\.(\d+)\.(\d+)/;

// Nothing in the game legitimately gets this big, and past it the chunk walk
// can no longer count (cx + 1 === cx), which would hang the page on load.
const FAR = 1e9;

const is = (test) => (v, path) => (test(v) ? null : path);
const number = is((v) => Number.isFinite(v) && Math.abs(v) <= FAR);
const amount = is((v) => Number.isFinite(v) && v >= 0 && v <= FAR);
const count = is((v) => Number.isInteger(v) && v >= 0 && v <= FAR);
const whole = is((v) => Number.isInteger(v) && Math.abs(v) <= FAR);
const seed32 = is((v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff);
const flag = is((v) => typeof v === 'boolean');
const words = is((v) => typeof v === 'string');
const oneOf = (...options) => is((v) => options.includes(v));
const maybe = (check) => (v, path) => (v === null ? null : check(v, path));
const optional = (check) => (v, path) => (v === undefined ? null : check(v, path));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** An object whose named fields each pass their check. */
const shape = (spec) => (v, path) => {
  if (!isObject(v)) return path;
  for (const [key, check] of Object.entries(spec)) {
    const wrong = check(v[key], `${path}.${key}`);
    if (wrong) return wrong;
  }
  return null;
};
/** The same, but a missing field is fine: it wakes at its starting value. */
const partial = (spec) =>
  shape(Object.fromEntries(Object.entries(spec).map(([key, check]) => [key, optional(check)])));
const list = (check) => (v, path) => {
  if (!Array.isArray(v)) return path;
  for (let i = 0; i < v.length; i++) {
    const wrong = check(v[i], `${path}.${i}`);
    if (wrong) return wrong;
  }
  return null;
};
const tuple = (...checks) => (v, path) => {
  if (!Array.isArray(v) || v.length !== checks.length) return path;
  for (let i = 0; i < checks.length; i++) {
    const wrong = checks[i](v[i], `${path}.${i}`);
    if (wrong) return wrong;
  }
  return null;
};
/** Any names at all, each with a value that passes. */
const tally = (check) => (v, path) => {
  if (!isObject(v)) return path;
  return shape(Object.fromEntries(Object.keys(v).map((key) => [key, check])))(v, path);
};

const MENU = shape({
  kind: words,
  key: words,
  x: number,
  y: number,
  title: words,
  body: optional(list(words)),
  options: (v, path) =>
    (Array.isArray(v) && v.length ? list(shape({ id: words, label: words, icon: optional(words) }))(v, path) : path),
});

/**
 * The soul: everything that travels with you between the planes. Field name
 * on Game -> what a sound value looks like.
 */
export const SOUL = {
  active: oneOf('person', 'dog'),
  time: amount,

  // The sheet.
  stats: partial(Object.fromEntries(ABILITIES.map((a) => [a, count]))),
  level: count,
  xp: count,
  statPoints: count,
  hp: count,
  drunk: amount,

  // The pockets.
  hasBone: flag,
  boneMeat: flag,
  meatNibbled: flag,
  boneNamed: flag,
  coins: count,
  wood: count,
  hasAxe: flag,
  hasRope: flag,
  hasManual: flag,
  hasBoat: flag,
  boatNamed: flag,
  hasLamp: flag,
  hasPipe: flag,
  pipeSpent: flag,
  hasSword: flag,
  hasWand: flag,
  paper: count,
  hasBook: flag,
  scrolls: tally(count),

  // The mind.
  spells: list(words),
  slots: partial({ 1: count, 2: count, 3: count }),
  breathed: flag,
  warded: flag,
  shielded: flag,

  // What has already happened.
  dumpstersOut: list(words),
  polishedLamps: list(words),
  goldGiven: count,
  godMet: flag,
  islandBlessed: flag,
  tippedDetective: flag,
  seenInflatables: flag,
  wizardGrump: whole,
  pirtsJoke: whole,
  fireTale: whole,
  keptTold: flag,

  // The fight you are in the middle of.
  mode: oneOf('free', 'turn'),
  turn: oneOf('you', 'foes'),
  moveLeft: amount,
  battleFoes: list(words),
  round: count,
  dazed: flag,

  // The menu and the captions on screen.
  choice: maybe(MENU),
  choiceIndex: count,
  caption: maybe(shape({ text: words, t: number })),
  captionQueue: list(words),
  captionSticky: flag,

  // Clocks mid-tick, and feet mid-step. Tiny, but a twin without them drifts.
  stepAcc: partial({ person: amount, dog: amount }),
  nav: partial({ stuck: number, detour: number, side: oneOf(1, -1) }),
  fetchTime: amount,
  hintTimer: amount,
  ambientTimer: amount,
  ambientIndex: count,
  inflatableCheck: amount,
  encounterCheck: amount,
  memoryCheck: amount,
  battleCheck: amount,
  clockTick: amount,
  swimming: flag,
};

/** Fields Game.snapshotPlane() swaps: kept once for each plane you have seen. */
export const PLANE = [
  'world', 'memory', 'encounterDone', 'zombieHp', 'foeOffsets', 'choiceCooldown', 'cooldownKeys',
  'together', 'location', 'mansionKey', 'mansionReturn', 'ball', 'fetch', 'styxSeen',
];

/** Kept too, each in its own way (see recordNight). */
export const APART = ['rng', 'plane', 'planeStash', 'person', 'dog'];

/** Forgotten on purpose. */
export const TRANSIENT = [
  'events', 'hearts', 'glitch', // already heard, already seen
  'hover', 'moveTarget', 'pendingInteract', 'tapNav', 'tapStall', 'tapLastDist', // where a finger was
  '_prevUp', '_prevDown', '_prevLeft', '_prevRight', '_prevSwap', '_prevAction', '_prevSheet', '_prevMap', // which keys were down
  'asks', 'keeping', // between the game and the page
  'homeAngle', // follows from the seed
];

const PLANE_RECORD = shape({
  seed: seed32,
  memory: list(tuple(whole, whole, number)), // [rx, ry, seenAt] — the landmarks follow from the seed
  encounterDone: list(words),
  zombieHp: list(tuple(words, number)),
  foeOffsets: list(tuple(words, number, number)),
  choiceCooldown: maybe(shape({ key: words, x: number, y: number })),
  cooldownKeys: list(words),
  px: number,
  py: number,
  dx: number,
  dy: number,
  together: flag,
  location: oneOf('world', ...INTERIOR_KINDS),
  mansionKey: maybe(words),
  mansionReturn: maybe(shape({ px: number, py: number, dx: number, dy: number })),
  ball: maybe(shape({ x: number, y: number, vx: number, vy: number, carried: flag })),
  fetch: oneOf('idle', 'thrown', 'returning'),
  styxSeen: flag,
});

const BODY = partial({ facing: oneOf(1, -1), walking: flag, animTime: amount, following: flag });

const RECORD = shape({
  by: is((v) => typeof v === 'string' && SEMVER.test(v)),
  kept: amountOfTime,
  rng: seed32,
  plane: oneOf('night', 'heaven'),
  soul: partial(SOUL),
  person: BODY,
  dog: BODY,
  planes: shape({ night: PLANE_RECORD, heaven: maybe(PLANE_RECORD) }),
});

/** Wall-clock milliseconds: the one number here that is allowed to be huge. */
function amountOfTime(v, path) {
  return Number.isFinite(v) && v >= 0 ? null : path;
}

/**
 * Was this written by a later version of the game than the page is running?
 * (A tab left open across a release, or a stale cache.) It may hold things
 * this version has never heard of, and would lose by writing it back.
 */
export function isFromLater(record) {
  const theirs = SEMVER.exec(record?.by);
  const ours = SEMVER.exec(VERSION);
  for (let i = 1; theirs && i <= 3; i++) {
    if (theirs[i] !== ours[i]) return Number(theirs[i]) > Number(ours[i]);
  }
  return false;
}

/** The path of the first thing wrong with a record, or null if it will wake. */
export function whatIsWrong(record) {
  const wrong = RECORD(record, 'record');
  if (wrong) return wrong;
  if (!record.planes[record.plane]) return `record.planes.${record.plane}`;
  for (const [name, plane] of Object.entries(record.planes)) {
    // Under a roof there has to be a way back out from under it.
    if (plane && plane.location !== 'world' && !(plane.mansionKey && plane.mansionReturn)) {
      return `record.planes.${name}.mansionReturn`;
    }
  }
  return null;
}

// --- Writing it down ---------------------------------------------------------

/** A copy that shares nothing with the running game (Sets become lists). */
function copy(v) {
  if (v instanceof Set) return [...v];
  if (Array.isArray(v)) return v.map(copy);
  if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([key, x]) => [key, copy(x)]));
  return v;
}

function packPlane(plane) {
  const { world, memory, zombieHp, foeOffsets, ...rest } = plane;
  return {
    ...copy(rest),
    seed: world.seed,
    memory: Array.from(memory.values(), (m) => [m.rx, m.ry, m.seenAt]),
    zombieHp: Array.from(zombieHp, ([key, hp]) => [key, hp]),
    foeOffsets: Array.from(foeOffsets, ([key, o]) => [key, o.dx, o.dy]),
  };
}

const packBody = ({ facing, walking, animTime, following }) => ({ facing, walking, animTime, following });

/**
 * Everything about this night, as plain data.
 * @param {Game} game
 * @param {number} kept wall-clock ms, for "LEFT 2 DAYS AGO"
 */
export function recordNight(game, kept = 0) {
  const here = packPlane(game.snapshotPlane());
  const there = game.planeStash ? packPlane(game.planeStash) : null;
  return {
    by: VERSION,
    kept,
    rng: game.rng.state?.() ?? 0, // (a test's loaded dice have no state to keep)
    plane: game.plane,
    soul: Object.fromEntries(Object.keys(SOUL).map((field) => [field, copy(game[field])])),
    person: packBody(game.person),
    dog: packBody(game.dog),
    planes: game.plane === 'heaven' ? { night: there, heaven: here } : { night: here, heaven: there },
  };
}

// --- Waking it up ------------------------------------------------------------

function unpackPlane(plane, biomeSet) {
  const { seed, memory, zombieHp, foeOffsets, encounterDone, cooldownKeys, ...rest } = plane;
  const world = new World(seed, biomeSet); // first: it teaches terrain which deck this seed deals from
  return {
    ...copy(rest),
    world,
    memory: new Map(memory.map(([rx, ry, seenAt]) => [`${rx},${ry}`, { rx, ry, ...regionLandmarks(seed, rx, ry), seenAt }])),
    encounterDone: new Set(encounterDone),
    cooldownKeys: new Set(cooldownKeys),
    zombieHp: new Map(zombieHp),
    foeOffsets: new Map(foeOffsets.map(([key, dx, dy]) => [key, { dx, dy }])),
    fetch: rest.ball ? rest.fetch : 'idle', // a fetch with nothing to fetch would never end
  };
}

/**
 * The game a record describes: its exact twin, about to take the same next
 * step. Throws UnreadableNight if the record is not sound.
 */
export function wakeNight(record) {
  const wrong = whatIsWrong(record);
  if (wrong) throw new UnreadableNight(wrong);
  const { soul, planes } = record;
  const game = new Game(planes.night.seed, { story: false });

  for (const field of Object.keys(SOUL)) {
    const kept = soul[field];
    if (kept === undefined) continue; // older than the field: leave it at its start
    const start = game[field];
    if (start instanceof Set) game[field] = new Set(kept);
    else if (isObject(start) && isObject(kept)) game[field] = { ...start, ...copy(kept) };
    else game[field] = copy(kept);
  }
  // Spells can be renamed between versions; a menu cannot draw a stranger.
  const known = (id) => SPELLS.some((s) => s.id === id);
  game.spells = game.spells.filter(known);
  game.scrolls = Object.fromEntries(Object.entries(game.scrolls).filter(([id]) => known(id)));
  game.hp = Math.max(1, Math.min(MAX_HP, game.hp));
  game.choiceIndex = game.choice ? Math.min(game.choiceIndex, game.choice.options.length - 1) : 0;

  const night = unpackPlane(planes.night, 'night');
  const heaven = planes.heaven && unpackPlane(planes.heaven, 'heaven');
  game.plane = record.plane;
  game.restorePlane(record.plane === 'heaven' ? heaven : night);
  game.planeStash = record.plane === 'heaven' ? night : heaven;
  Object.assign(game.person, record.person);
  Object.assign(game.dog, record.dog);
  game.rng = resumableRng(record.rng);
  game.events.length = 0;

  // Worldgen moves between versions, and a tree may have grown where you
  // were standing. Wake beside it.
  if (game.location === 'world') {
    for (const ch of [game.person, game.dog]) {
      const b = feetBox(ch);
      if (game.phys().collides(b.x, b.y, b.w, b.h)) Object.assign(ch, game.findClearSpot(ch.x, ch.y, ch));
    }
  }
  return game;
}

// --- Describing it -----------------------------------------------------------

const ROOMS = {
  mansion: 'IN THE MANSION, DOWNSTAIRS',
  mansion2: 'IN THE MANSION, UPSTAIRS',
  cathedral: 'IN A CATHEDRAL OF MELTED GOLD',
  cabin: 'IN A CABIN WITH ONE WINDOW',
  office: "IN THE DETECTIVE'S OFFICE",
  cortie: "IN CORTIE'S SHOP",
  queebee: "IN QUEEBEE'S SHOP",
};

const COUNTRY = {
  grass: 'SOMEWHERE IN THE LONG GRASS',
  oak: 'SOMEWHERE IN THE OAK WOODS',
  redwood: 'DEEP IN THE REDWOODS',
  lake: 'NOT FAR FROM A LAKE',
  mountain: 'UP IN THE MOUNTAINS',
  desert: 'OUT IN THE DESERT',
  beach: 'DOWN BY THE BEACH',
  glacier: 'OUT ON THE ICE',
  island: 'WITHIN SIGHT OF THE ISLAND',
};

function whereabouts(game) {
  if (game.location !== 'world') return ROOMS[game.location];
  const { rx, ry } = regionAt(game.person.x, game.person.y);
  const info = regionInfo(game.world.seed, rx, ry);
  if (info.town) return 'IN THE GHOST TOWN';
  if (info.qtown) return 'IN QUEUE TOWN';
  const fire = info.campfire;
  if (fire && Math.hypot(fire.x - game.person.x, fire.y - game.person.y) < REGION / 8) return 'BESIDE A SMALL FIRE';
  return COUNTRY[biomeAt(game.world.seed, rx, ry)];
}

function howLongAgo(ms) {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes < 2) return 'JUST NOW'; // (or the clock ran backwards)
  if (hours < 1) return `${minutes} MINUTES AGO`;
  if (days < 1) return hours === 1 ? 'AN HOUR AGO' : `${hours} HOURS AGO`;
  return days === 1 ? 'A DAY AGO' : `${days} DAYS AGO`;
}

function howFarIn(seconds) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 2) return 'A FEW STEPS IN';
  return minutes < 120 ? `${minutes} MINUTES IN` : `${Math.floor(minutes / 60)} HOURS IN`;
}

/** Three short lines for the menu that welcomes you back: who, where, when. */
export function describeNight(game, kept, now) {
  const company = game.plane === 'heaven' ? 'A GUEST OF HEAVEN' : game.together ? 'WITH THE DOG' : 'ALL ALONE';
  return [
    `LEVEL ${game.level}, ${company}`,
    whereabouts(game),
    `${howFarIn(game.time)}, LEFT ${howLongAgo(now - kept)}`,
  ];
}
