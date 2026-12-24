// One sitting: which night you are in, and when it gets written down.
//
// main.js owns the canvas, the keys, and the clock; this owns the Game they
// act on. It opens the page (a kept night is offered back, a first visit goes
// straight into the dark), answers what the game asks for, and keeps the
// night every few seconds, when you pause or leave (leaving.js), and beside a
// fire. No DOM: storage, clock, and seeds are handed in, so all of it runs
// under `node --test`.

import { Game } from '../core/game.js';
import { recordNight, wakeNight, describeNight } from './record.js';
import { ASIDE_KEY } from './store.js';

// Seconds of unpaused play between quiet saves. Short, because it is also the
// most that is lost when a tab closes without a word (see leaving.js); a save
// takes a millisecond or three.
export const AUTOSAVE_EVERY = 3;

/** A night nobody has taken a step in is not worth keeping. */
const begun = (g) => g.together || g.plane !== 'night' || g.person.x !== 0 || g.person.y !== 0;

/** Between nights: a menu is up, or just answered, and what is behind it is only a view. */
const between = (g) =>
  g.choice?.kind === 'return' || g.choice?.kind === 'forget' || g.asks === 'resume' || g.asks === 'anew';

export class Session {
  /**
   * @param {object} o
   * @param {NightStore} o.store
   * @param {() => number} o.makeSeed seeds each new night
   * @param {() => number} o.now wall-clock ms
   * @param {number|null} o.seed a fixed first seed (?seed=)
   * @param {boolean} o.story false starts with the dog already found (?story=0)
   * @param {boolean} o.scratch a demo night: reads nothing, writes nothing
   * @param {(g: Game) => void} o.probe tries a throwaway copy of a kept night
   *   before it is offered; throwing means it cannot be played
   * @param {(g: Game) => void} o.onSwap told whenever this.game is replaced
   */
  constructor({ store, makeSeed, now = Date.now, seed = null, story = true, scratch = false, probe = () => {}, onSwap = () => {} }) {
    Object.assign(this, { store, makeSeed, now, seed, story, scratch, probe, onSwap });
    this.game = null;
    this.offered = null; // the record behind the welcome-back menu
    this.sealed = false; // a later version's night is here: hands off
    this.sinceKept = 0;
    this.complained = false; // said once that nothing can be kept
  }

  /** The page has loaded. */
  open() {
    if (this.scratch) return this.begin();
    const found = this.store.read();
    if (found.status === 'ok' && this.playable(found.record)) {
      return this.offer(found.record, 'THE NIGHT KEPT YOUR PLACE');
    }
    if (found.status === 'none') {
      // Set aside by a version that could not read it. Perhaps this one can.
      const aside = this.store.read(ASIDE_KEY);
      if (aside.status === 'ok' && this.playable(aside.record)) {
        return this.offer(aside.record, 'THE NIGHT FOUND ITS WAY BACK');
      }
    }
    this.sealed = found.status === 'newer';
    this.begin();
    if (this.sealed) this.seal();
    else if (found.status === 'ok' || found.status === 'unreadable') {
      this.store.setAside();
      this.game.say('SOMETHING WAS KEPT HERE ONCE. IT CANNOT BE READ');
    }
  }

  /** The night kept here belongs to a later version of the game: hands off. */
  seal() {
    this.sealed = true;
    this.game.keeping = false;
    this.game.announce(['A LATER NIGHT IS KEPT HERE. REFRESH TO REACH IT']);
  }

  /**
   * Try a kept night on before offering it. If a later bug makes an old
   * record crash in its first second or its first frame, the player gets a
   * new night — not a black page on every visit from now on.
   */
  playable(record) {
    try {
      const twin = wakeNight(record);
      for (let i = 0; i < 60; i++) twin.update(1 / 60, {});
      this.probe(twin);
      return true;
    } catch (err) {
      console.warn('A kept night would not wake:', err);
      return false;
    }
  }

  /** Replace the game being played, mid-keypress and mid-sound. */
  swap(next) {
    if (this.game) {
      next.inheritKeys(this.game);
      next.events.unshift(...this.game.events); // the click that chose it is still heard
    }
    this.game = next;
    this.sinceKept = 0;
    this.onSwap(next);
  }

  /** Show a kept night, held still, with the choice to pick it back up. */
  offer(record, title) {
    this.offered = record;
    const view = wakeNight(record);
    view.caption = null; // held still, a half-said line would hang there; the real night still has it
    view.openReturn(title, describeNight(view, record.kept, this.now()));
    this.swap(view);
  }

  /** Continue the walk — read fresh, in case another tab has walked on. */
  resume() {
    this.store.claim();
    const found = this.store.read();
    const game = wakeNight(found.status === 'ok' ? found.record : this.offered);
    game.wake();
    game.keeping = found.status === 'ok';
    this.swap(game);
  }

  /** A new night. Any old one stays kept until somebody takes a step in this. */
  begin() {
    const unkept = this.scratch || this.sealed;
    if (!unkept) this.store.claim();
    const game = new Game(this.seed ?? this.makeSeed(), { story: this.story });
    if (unkept) game.keeping = false;
    this.swap(game);
  }

  /** Once per frame, after the simulation has stepped. dt is real seconds. */
  tick(dt) {
    const ask = this.game.asks;
    this.game.asks = null;
    if (ask === 'resume') this.resume();
    else if (ask === 'anew') this.begin();
    else if (ask === 'keep') this.keep({ aloud: true });

    if (this.game.menuPaused()) {
      // People pause, and then they go: have it written down, once, by the
      // time the pause screen says that it is.
      if (this.sinceKept > 0) this.keep();
      return;
    }
    this.sinceKept += dt;
    if (this.sinceKept >= AUTOSAVE_EVERY) this.keep();
  }

  /**
   * Write the night down now. True if it was. `aloud` is for when somebody
   * asked: it says what happened. The quiet saves speak up only to mention,
   * once per night, that they are there — or, once per visit, that they can't be.
   */
  keep({ aloud = false } = {}) {
    const game = this.game;
    this.sinceKept = 0;
    if (between(game)) return false;
    if (this.scratch || this.sealed) {
      if (aloud) game.noteKept(false);
      return false;
    }
    if (!begun(game)) return false;

    // Said once, in a quiet moment, not over the story or behind a menu. The
    // flag goes into the record with everything else, so the line is not said
    // again next visit; it is only said if the record was really kept.
    const mention = game.together && !game.keptTold && !game.caption && !game.menuPaused();
    if (mention) game.keptTold = true;
    let result = this.store.write(recordNight(game, this.now()));
    if (result === 'elsewhere') {
      if (this.look()) return false;
      // Another tab claimed the night but never kept one: take it back.
      this.store.claim();
      result = this.store.write(recordNight(game, this.now()));
    }
    const ok = result === 'kept';
    if (!ok && mention) game.keptTold = false;
    game.keeping = ok;
    if (aloud || (!ok && !this.complained)) game.noteKept(ok);
    else if (ok && mention) game.say('THE NIGHT WILL REMEMBER THIS');
    if (!ok) this.complained = true;
    return ok;
  }

  /**
   * Did the night go on in another tab? If so, stop here and offer it as it
   * stands there — or, if that tab runs a version this one cannot follow,
   * just stop. True if this tab gave way.
   */
  look() {
    if (this.scratch || this.sealed || between(this.game) || !this.store.elsewhere()) return false;
    const found = this.store.read();
    if (found.status === 'none' || found.status === 'blocked') return false;
    if (found.status === 'ok' && this.playable(found.record)) this.offer(found.record, 'THE NIGHT WENT ON WITHOUT YOU');
    else this.seal();
    return true;
  }
}
