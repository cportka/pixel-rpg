// The session (src/save/session.js) decides which night you are in and when it
// is written down. Everything here goes through a fake localStorage that can be
// shared by two tabs, filled up, or switched off — because the promise is not
// "it saves", it is "a good night is never lost".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { recordNight } from '../src/save/record.js';
import { VERSION } from '../src/version.js';
import { NightStore, SAVE_KEY, OWNER_KEY, ASIDE_KEY } from '../src/save/store.js';
import { Session, AUTOSAVE_EVERY } from '../src/save/session.js';
import { mindLeaving } from '../src/save/leaving.js';
import { FakeStorage } from './helpers/storage.mjs';

const STEP = 1 / 60;
const T0 = 1_800_000_000_000;
let tabs = 0;

/** Open the page: a new tab over some storage. */
function visit(storage, opts = {}) {
  const session = new Session({
    store: new NightStore(typeof storage === 'function' ? storage : () => storage, `tab-${++tabs}`),
    makeSeed: () => opts.nextSeed ?? 1000 + tabs,
    now: () => opts.now ?? T0,
    ...opts,
  });
  session.open();
  return session;
}

function play(session, seconds, input = {}) {
  const steps = Math.ceil(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    session.game.update(STEP, input);
    session.tick(STEP);
  }
}

const kept = (storage) => JSON.parse(storage.getItem(SAVE_KEY));
const allCaptions = (g) => [g.caption?.text, ...g.captionQueue].filter(Boolean);
const choose = (session, id) => {
  session.game.resolveChoice(id);
  session.tick(STEP);
};

/** A storage that already holds a walk worth coming back to. */
function storageWithAWalk(seed = 21) {
  const storage = new FakeStorage();
  const s = visit(storage, { nextSeed: seed });
  play(s, 5, { right: true });
  s.game.coins = 14;
  s.game.level = 3;
  assert.equal(s.keep(), true);
  return storage;
}

// --- Coming and going --------------------------------------------------------

test('a first visit opens straight into the dark: no menu, nothing stored', () => {
  const storage = new FakeStorage();
  const s = visit(storage);
  assert.equal(s.game.choice, null);
  assert.equal(s.game.caption.text, 'IN THE BEGINNING THERE WAS ONLY THE DARK');
  play(s, AUTOSAVE_EVERY * 2.5);
  s.keep();
  assert.equal(storage.getItem(SAVE_KEY), null, 'a night nobody has walked in is not worth keeping');
});

test('one step is enough: the night keeps itself every few seconds of play', () => {
  const storage = new FakeStorage();
  const s = visit(storage);
  play(s, AUTOSAVE_EVERY - 1, { right: true });
  assert.equal(storage.getItem(SAVE_KEY), null, 'not yet');
  play(s, 1.5, { right: true });
  const first = kept(storage);
  assert.equal(first.by, VERSION);
  assert.equal(first.kept, T0);
  play(s, AUTOSAVE_EVERY, { right: true });
  assert.ok(kept(storage).soul.time > first.soul.time, 'and again');
});

test('pausing writes the night down, once: people pause, and then they go', () => {
  const storage = new FakeStorage();
  const s = visit(storage);
  play(s, 1, { right: true });
  assert.equal(storage.getItem(SAVE_KEY), null);
  s.game.openSheet();
  play(s, STEP);
  assert.equal(kept(storage).soul.time, s.game.time);
  assert.equal(s.game.keeping, true, 'and the sheet can say so');
  const { writes } = storage;
  play(s, AUTOSAVE_EVERY * 3);
  assert.equal(storage.writes, writes, 'a paused world is not rewritten while you read');
});

test('coming back: the night kept your place, and continuing puts you in it', () => {
  const storage = storageWithAWalk();
  const before = kept(storage);
  const s = visit(storage);
  assert.equal(s.game.choice.kind, 'return');
  assert.equal(s.game.choice.title, 'THE NIGHT KEPT YOUR PLACE');
  assert.equal(s.game.choice.body[0], 'LEVEL 3, ALL ALONE');
  assert.deepEqual(s.game.choice.options.map((o) => o.id), ['resume', 'anew']);
  assert.equal(s.game.caption, null, 'no half-said line hanging over the menu');
  const t = s.game.time;
  play(s, 3);
  assert.equal(s.game.time, t, 'the world waits while you decide');
  choose(s, 'resume');
  assert.equal(s.game.choice, null);
  assert.equal(s.game.coins, 14);
  assert.equal(s.game.level, 3);
  assert.equal(s.game.world.seed, 21);
  assert.equal(s.game.person.x, before.planes.night.px);
  assert.match(s.game.caption.text, /YOU OPEN YOUR EYES/);
});

test('the menu you left open is under the one that welcomes you', () => {
  const storage = storageWithAWalk();
  let s = visit(storage);
  choose(s, 'resume');
  s.game.gainXp(10);
  assert.equal(s.game.choice.kind, 'levelup');
  s.keep();
  s = visit(storage);
  assert.equal(s.game.choice.kind, 'return');
  choose(s, 'resume');
  assert.equal(s.game.choice.kind, 'levelup', 'the level is still waiting to be spent');
});

test('a new night asks twice, and the old one lasts until you take a step', () => {
  const storage = storageWithAWalk();
  const s = visit(storage, { nextSeed: 555 });
  choose(s, 'anew');
  assert.equal(s.game.choice.kind, 'forget');
  assert.equal(s.game.choice.options[0].id, 'keep', 'the safe answer comes first');
  choose(s, 'keep');
  assert.equal(s.game.choice.kind, 'return', 'changed your mind: back to the start');
  assert.equal(s.game.choice.title, 'THE NIGHT KEPT YOUR PLACE');
  choose(s, 'anew');
  choose(s, 'forget');
  assert.equal(s.game.choice, null);
  assert.equal(s.game.world.seed, 555);
  assert.equal(s.game.together, false);
  assert.equal(s.game.caption.text, 'IN THE BEGINNING THERE WAS ONLY THE DARK');
  s.keep();
  assert.equal(kept(storage).planes.night.seed, 21, 'closing the tab now loses nothing');
  play(s, 0.5, { right: true });
  s.keep();
  assert.equal(kept(storage).planes.night.seed, 555);
});

test('the key that picks a menu row does not also throw a ball', () => {
  const storage = storageWithAWalk();
  let s = visit(storage);
  s.game.together = true;
  s = visit(storage);
  s.game.update(STEP, { action: true }); // CONTINUE, still holding the key
  s.tick(STEP);
  assert.equal(s.game.choice, null);
  s.game.together = true;
  s.game.dog.x = s.game.person.x - 20;
  s.game.dog.y = s.game.person.y;
  s.game.update(STEP, { action: true });
  assert.equal(s.game.ball, null, 'the held key was already spent');
  s.game.update(STEP, {});
  s.game.update(STEP, { action: true });
  assert.ok(s.game.ball, 'a fresh press still throws');
});

test('the click that picks a menu row is still heard in the night it opens', () => {
  const s = visit(storageWithAWalk());
  s.game.events.length = 0;
  choose(s, 'resume');
  assert.equal(s.game.events[0], 'menu-confirm');
});

// --- Going without saying goodbye --------------------------------------------

/** The two things in a browser that say a page is going, as bare event targets. */
const somePage = () => ({
  win: new EventTarget(),
  doc: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
});

test('whichever way a browser says the page is going, that one sign is enough', () => {
  const signs = {
    beforeunload: ({ win }) => win.dispatchEvent(new Event('beforeunload')),
    pagehide: ({ win }) => win.dispatchEvent(new Event('pagehide')),
    hidden: ({ doc }) => {
      doc.visibilityState = 'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
  for (const [name, sign] of Object.entries(signs)) {
    const storage = new FakeStorage();
    const s = visit(storage);
    const page = somePage();
    mindLeaving(s, page.win, page.doc);
    play(s, 1, { right: true });
    assert.equal(storage.getItem(SAVE_KEY), null, 'too soon for a quiet save');
    sign(page);
    assert.equal(kept(storage)?.soul.time, s.game.time, name);
  }
});

test('coming back, or hearing from another tab, checks whether the night went on there', () => {
  const signs = {
    visible: ({ doc }) => doc.dispatchEvent(new Event('visibilitychange')),
    storage: ({ win }) => win.dispatchEvent(new Event('storage')),
  };
  for (const [name, sign] of Object.entries(signs)) {
    const storage = storageWithAWalk();
    const a = visit(storage);
    const page = somePage();
    mindLeaving(a, page.win, page.doc);
    choose(a, 'resume');
    const b = visit(storage);
    choose(b, 'resume');
    play(b, 1, { right: true });
    b.keep();
    assert.equal(a.game.choice, null);
    sign(page);
    assert.equal(a.game.choice?.title, 'THE NIGHT WENT ON WITHOUT YOU', name);
  }
});

test('a tab closed without a word loses three seconds at the very most', () => {
  // An iPhone closing a tab from the switcher tells the page nothing at all
  // (webkit.org/b/199854), so whatever was written last is what there is.
  const storage = new FakeStorage();
  const s = visit(storage);
  play(s, 5, { right: true });
  let worst = 0;
  for (let i = 0; i < 20 / STEP; i++) {
    play(s, STEP, { right: true });
    worst = Math.max(worst, s.game.time - kept(storage).soul.time);
  }
  assert.ok(worst <= 3 + STEP, `lost ${worst.toFixed(2)} s`);
});

// --- Telling the player ------------------------------------------------------

test('it waits for a quiet moment to say it will remember, rather than talk over the story', () => {
  const s = visit(new FakeStorage());
  const line = 'THE NIGHT WILL REMEMBER THIS';
  play(s, 1, { right: true });
  s.game.meetDog();
  const story = allCaptions(s.game);
  s.keep();
  assert.deepEqual(allCaptions(s.game), story, 'the meeting plays as written');
  s.game.caption = null;
  s.game.captionQueue = [];
  s.game.openSheet();
  s.keep();
  assert.deepEqual(allCaptions(s.game), [], 'nor is it said behind the pause screen');
  s.game.choice = null;
  s.keep();
  assert.deepEqual(allCaptions(s.game), [line]);
});

test('the first thing worth remembering is announced once, not at every save', () => {
  const storage = new FakeStorage();
  const s = visit(storage);
  const line = 'THE NIGHT WILL REMEMBER THIS';
  play(s, AUTOSAVE_EVERY + 1, { right: true });
  assert.equal(allCaptions(s.game).includes(line), false, 'alone, it says nothing');
  s.game.together = true;
  s.game.caption = null;
  s.game.captionQueue = [];
  s.keep();
  assert.ok(allCaptions(s.game).includes(line));
  s.game.caption = null;
  s.game.captionQueue = [];
  s.keep();
  assert.equal(allCaptions(s.game).includes(line), false);
  const again = visit(storage);
  choose(again, 'resume');
  again.keep();
  assert.equal(allCaptions(again.game).includes(line), false, 'nor on the next visit');
});

test('the pause screen can say whether this night is being kept', () => {
  const s = visit(new FakeStorage());
  assert.equal(s.game.keeping, null, 'nothing to say before the first try');
  assert.equal(visit(new FakeStorage(), { scratch: true }).game.keeping, false, 'a demo night never is');
  play(s, 1, { right: true });
  s.keep();
  assert.equal(s.game.keeping, true);
  const shut = visit(() => { throw new Error('SecurityError'); });
  play(shut, 1, { right: true });
  shut.keep();
  assert.equal(shut.game.keeping, false);
});

test('resting at a fire keeps the night there and then, and says so', () => {
  const storage = new FakeStorage();
  const s = visit(storage);
  play(s, 1, { right: true });
  s.game.asks = 'keep';
  s.tick(STEP);
  assert.ok(kept(storage), 'kept at once');
  assert.ok(allCaptions(s.game).includes('THE NIGHT KEEPS YOUR PLACE'));
  assert.ok(s.game.events.includes('keep'), 'with a chime');
  assert.equal(s.game.asks, null);
});

test('it never claims to have kept a night that it could not', () => {
  const s = visit(() => { throw new Error('SecurityError'); });
  play(s, 1, { right: true });
  s.game.asks = 'keep';
  s.tick(STEP);
  assert.equal(allCaptions(s.game).includes('THE NIGHT KEEPS YOUR PLACE'), false);
  assert.ok(allCaptions(s.game).includes('THE NIGHT CANNOT KEEP YOUR PLACE HERE'));
});

// --- Demos -------------------------------------------------------------------

test('a scratch night (?seed=, ?enc=...) neither reads nor writes', () => {
  const s = visit(() => { throw new Error('a scratch night reached for storage'); }, { scratch: true, seed: 123 });
  assert.equal(s.game.world.seed, 123);
  assert.equal(s.game.choice, null);
  play(s, AUTOSAVE_EVERY * 2, { right: true });
  assert.equal(s.keep(), false);
  s.look();
  assert.equal(allCaptions(s.game).includes('THE NIGHT CANNOT KEEP YOUR PLACE HERE'), false, 'and does not complain');
  const demo = visit(new FakeStorage(), { scratch: true, story: false });
  assert.equal(demo.game.together, true, '?story=0 still starts with the dog');
});

// --- When storage misbehaves -------------------------------------------------

test('with storage blocked the game still plays, and says so once', () => {
  const s = visit(() => { throw new Error('SecurityError'); });
  assert.equal(s.game.caption.text, 'IN THE BEGINNING THERE WAS ONLY THE DARK');
  let told = 0;
  const say = s.game.say.bind(s.game);
  s.game.say = (line) => {
    if (line === 'THE NIGHT CANNOT KEEP YOUR PLACE HERE') told++;
    say(line);
  };
  play(s, AUTOSAVE_EVERY * 4.5, { right: true });
  assert.equal(told, 1);
  const gone = visit(() => null); // some web views hand back nothing at all
  play(gone, AUTOSAVE_EVERY + 1, { right: true });
  assert.ok(gone.game.time > AUTOSAVE_EVERY);
});

test('a full disk keeps the last good night rather than half of a new one', () => {
  const storage = storageWithAWalk();
  const before = storage.getItem(SAVE_KEY);
  const s = visit(storage);
  choose(s, 'resume');
  storage.full = true;
  play(s, AUTOSAVE_EVERY + 1, { right: true });
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(s.game.keeping, false);
  storage.full = false;
  play(s, AUTOSAVE_EVERY + 1, { right: true });
  assert.notEqual(storage.getItem(SAVE_KEY), before, 'and it recovers when there is room');
  assert.equal(s.game.keeping, true);
});

test('a night gone wrong is not written over a good one', () => {
  const storage = storageWithAWalk();
  const before = storage.getItem(SAVE_KEY);
  const s = visit(storage);
  choose(s, 'resume');
  s.game.person.x = NaN; // some future bug
  assert.equal(s.keep(), false);
  assert.equal(storage.getItem(SAVE_KEY), before);
});

test('an unreadable record is set aside, never thrown away', () => {
  for (const junk of ['{"by":"0.22.0",', '{"by":"0.22.0"}', 'null', '"hello"']) {
    const storage = new FakeStorage();
    storage.setItem(SAVE_KEY, junk);
    const s = visit(storage);
    assert.equal(s.game.choice, null, 'straight into a new night');
    assert.equal(s.game.caption.text, 'IN THE BEGINNING THERE WAS ONLY THE DARK', 'the story still opens');
    assert.ok(allCaptions(s.game).includes('SOMETHING WAS KEPT HERE ONCE. IT CANNOT BE READ'));
    play(s, 1, { right: true });
    assert.equal(s.keep(), true);
    assert.equal(storage.getItem(ASIDE_KEY), junk);
  }
});

test('a night that crashes when drawn is set aside, not a locked door', () => {
  const storage = storageWithAWalk();
  const raw = storage.getItem(SAVE_KEY);
  const s = visit(storage, { probe: () => { throw new Error('some future sprite is missing'); } });
  assert.equal(s.game.choice, null);
  assert.equal(storage.getItem(ASIDE_KEY), raw);
  play(s, 1, { right: true });
  assert.equal(s.keep(), true, 'and the game goes on');
});

test('looking a night over before offering it does not change it', () => {
  const storage = storageWithAWalk();
  const before = kept(storage);
  const s = visit(storage, { probe: (g) => { for (let i = 0; i < 120; i++) g.update(STEP, { right: true }); } });
  choose(s, 'resume');
  assert.equal(s.game.person.x, before.planes.night.px);
  assert.equal(s.game.time, before.soul.time);
});

test('a night kept by a later version is left alone', () => {
  const storage = new FakeStorage();
  const raw = JSON.stringify({ ...recordNight(new Game(3)), by: '99.0.0' });
  storage.setItem(SAVE_KEY, raw);
  const s = visit(storage);
  assert.equal(s.game.choice, null);
  assert.ok(allCaptions(s.game).includes('A LATER NIGHT IS KEPT HERE. REFRESH TO REACH IT'));
  play(s, AUTOSAVE_EVERY * 2, { right: true });
  assert.equal(s.keep(), false);
  assert.equal(storage.getItem(SAVE_KEY), raw);
  assert.equal(storage.getItem(ASIDE_KEY), null);
  assert.equal(storage.getItem(OWNER_KEY), null, 'not even claimed');
  assert.equal(s.game.keeping, false);
});

test('a night one version could not read is offered by the next one that can', () => {
  const storage = storageWithAWalk();
  const broken = visit(storage, { probe: () => { throw new Error('a bug, shipped on a Friday'); } });
  assert.equal(broken.game.choice, null);
  const fixed = visit(storage); // Monday
  assert.equal(fixed.game.choice.title, 'THE NIGHT FOUND ITS WAY BACK');
  choose(fixed, 'resume');
  assert.equal(fixed.game.coins, 14);
  assert.equal(fixed.keep(), true);
  assert.equal(visit(storage).game.choice.title, 'THE NIGHT KEPT YOUR PLACE', 'and it is home');
});

// --- Two tabs ----------------------------------------------------------------

test('two tabs: the one you sat down at last keeps the night', () => {
  const storage = storageWithAWalk();
  const a = visit(storage);
  choose(a, 'resume');
  play(a, 1, { right: true });
  a.keep(); // you leave tab A...
  const b = visit(storage); // ...open the game again...
  choose(b, 'resume');
  play(b, 30, { right: true });
  b.game.coins = 99;
  b.keep();
  const far = kept(storage);

  a.look(); // ...and wander back to A
  assert.equal(a.game.choice.kind, 'return');
  assert.equal(a.game.choice.title, 'THE NIGHT WENT ON WITHOUT YOU');
  assert.equal(a.keep(), false);
  assert.deepEqual(kept(storage), far, 'the old tab wrote nothing');
  choose(a, 'resume');
  assert.equal(a.game.coins, 99, 'continuing picks up the walk where it really is');
  assert.equal(a.keep(), true);
  assert.equal(b.keep(), false, 'and now B is the one that went stale');
  assert.equal(b.game.choice.kind, 'return');
});

test('a stale tab finds out at its next save even if nobody tells it', () => {
  const storage = storageWithAWalk();
  const a = visit(storage);
  choose(a, 'resume');
  const b = visit(storage);
  choose(b, 'resume');
  play(b, 2, { right: true });
  b.keep();
  const far = storage.getItem(SAVE_KEY);
  play(a, AUTOSAVE_EVERY + 1, { left: true });
  assert.equal(storage.getItem(SAVE_KEY), far);
  assert.equal(a.game.choice.kind, 'return');
});

test('a tab left open across a release does not write over what the new one kept', () => {
  for (const later of [
    (r) => { r.by = '99.0.0'; r.soul.hasKite = true; },
    (r) => { r.planes.night.location = 'lighthouse'; r.planes.night.mansionKey = 'lh:1,2'; },
  ]) {
    const storage = storageWithAWalk();
    const old = visit(storage);
    choose(old, 'resume');
    const record = kept(storage); // the new tab: later code, further along
    later(record);
    storage.setItem(SAVE_KEY, JSON.stringify(record));
    storage.setItem(OWNER_KEY, 'a-tab-from-the-future');
    const raw = storage.getItem(SAVE_KEY);
    play(old, AUTOSAVE_EVERY * 2.5, { right: true });
    assert.equal(storage.getItem(SAVE_KEY), raw, 'untouched');
    assert.equal(old.game.keeping, false);
    assert.equal(old.look(), false, 'and it does not go on about it');
    assert.equal(storage.getItem(OWNER_KEY), 'a-tab-from-the-future');
  }
});

test('leaving in the instant between choosing and continuing loses neither the night nor the choice', () => {
  const storage = storageWithAWalk();
  const before = storage.getItem(SAVE_KEY);
  for (const id of ['resume', 'anew']) {
    const s = visit(storage, { nextSeed: 555 });
    s.game.resolveChoice(id);
    if (id === 'anew') s.game.resolveChoice('forget');
    assert.equal(s.keep(), false); // the page is hidden before the next frame
    assert.equal(storage.getItem(SAVE_KEY), before);
    s.tick(STEP); // ...and comes back
    assert.equal(s.game.choice, null, 'the menu does not ask again');
    assert.equal(s.game.world.seed, id === 'resume' ? 21 : 555);
  }
});

test('looking at the welcome menu in a second tab does not disturb the first', () => {
  const storage = storageWithAWalk();
  const a = visit(storage);
  choose(a, 'resume');
  visit(storage); // opened, never answered
  a.look();
  assert.equal(a.game.choice, null);
  play(a, 1, { right: true });
  assert.equal(a.keep(), true);
});

test('continuing reads the night fresh, in case it moved on while the menu was up', () => {
  const storage = storageWithAWalk();
  const a = visit(storage);
  choose(a, 'resume');
  const b = visit(storage); // the menu shows A's night as it was
  play(a, 5, { right: true });
  a.game.coins = 77;
  a.keep();
  choose(b, 'resume');
  assert.equal(b.game.coins, 77);
});

test('two brand-new tabs do not deadlock over an empty shelf', () => {
  const storage = new FakeStorage();
  const a = visit(storage);
  const b = visit(storage);
  play(a, 1, { right: true });
  assert.equal(a.keep(), true, 'nothing was kept yet, so there is nothing to lose');
  assert.equal(storage.getItem(OWNER_KEY), a.store.tab);
  play(b, 1, { right: true });
  assert.equal(b.keep(), false);
  assert.equal(b.game.choice.kind, 'return');
});

test('storage cleared under a running game: it simply keeps the night again', () => {
  const storage = storageWithAWalk();
  const s = visit(storage);
  choose(s, 'resume');
  storage.map.clear();
  s.look();
  assert.equal(s.game.choice, null);
  assert.equal(s.keep(), true);
  assert.ok(kept(storage));
});

test('the page is told whenever the night it is drawing changes', () => {
  const storage = storageWithAWalk();
  const swaps = [];
  const s = visit(storage, { onSwap: (g) => swaps.push(g) });
  assert.equal(swaps.at(-1), s.game);
  choose(s, 'resume');
  assert.equal(swaps.at(-1), s.game);
  const n = swaps.length;
  play(s, 1);
  assert.equal(swaps.length, n, 'and not otherwise');
});
