// Where a kept night lives: one record in this browser's localStorage.
//
// Storage fails in ordinary life. Blocked cookies make the getter itself
// throw, a full disk makes writes throw, some web views hand back null, and
// another tab can write over you. So every method here answers instead of
// throwing, and the one rule is that a good night is never written over by
// anything but a newer good one.
//
// The keys carry the game's name because every project on a github.io
// account shares one origin, and so one localStorage.

import { isFromLater, whatIsWrong } from './record.js';

export const SAVE_KEY = 'pixel-rpg:night';
export const OWNER_KEY = 'pixel-rpg:night:tab'; // which tab is walking in it
export const ASIDE_KEY = 'pixel-rpg:night:unreadable'; // set aside, in case a later version can read it

export class NightStore {
  /**
   * @param {() => Storage} open returns localStorage; may throw or return null
   * @param {string} tab a name no other tab has
   */
  constructor(open, tab = Math.random().toString(36).slice(2)) {
    this.open = open;
    this.tab = tab;
  }

  /**
   * What is kept here, if anything:
   * { status: 'ok', record } | 'none' | 'unreadable' | 'newer' | 'blocked'.
   */
  read(key = SAVE_KEY) {
    let raw;
    try {
      raw = this.open().getItem(key);
    } catch {
      return { status: 'blocked' };
    }
    if (raw === null) return { status: 'none' };
    let record;
    try {
      record = JSON.parse(raw);
    } catch {
      return { status: 'unreadable' };
    }
    if (isFromLater(record)) return { status: 'newer' };
    return whatIsWrong(record) ? { status: 'unreadable' } : { status: 'ok', record };
  }

  /** Keep a record. 'kept', or why not: 'unsound' | 'elsewhere' | 'refused'. */
  write(record) {
    if (whatIsWrong(record)) return 'unsound'; // never trade a good night for a broken one
    if (this.elsewhere()) return 'elsewhere';
    try {
      const storage = this.open();
      storage.setItem(SAVE_KEY, JSON.stringify(record));
      storage.setItem(OWNER_KEY, this.tab);
      return 'kept';
    } catch {
      return 'refused';
    }
  }

  /** This tab is the one walking now; any other finds out when it next looks. */
  claim() {
    try {
      this.open().setItem(OWNER_KEY, this.tab);
    } catch {
      // Nothing to own if nothing can be kept.
    }
  }

  /** Has another tab picked the night up since this one did? */
  elsewhere() {
    try {
      const owner = this.open().getItem(OWNER_KEY);
      return owner !== null && owner !== this.tab;
    } catch {
      return false;
    }
  }

  /** Move a record nobody can read out of the way, in case somebody can later. */
  setAside() {
    try {
      const storage = this.open();
      storage.setItem(ASIDE_KEY, storage.getItem(SAVE_KEY));
      storage.removeItem(SAVE_KEY);
    } catch {
      // No room to set it aside: the next good night will replace it.
    }
  }
}
