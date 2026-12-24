// localStorage, as far as the store can tell: a string map that several "tabs"
// can share, and that can fail the ways the real one fails.
export class FakeStorage {
  constructor() {
    this.map = new Map();
    this.full = false; // every write throws, like a spent quota
    this.writes = 0;
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  setItem(key, value) {
    if (this.full) throw new Error('QuotaExceededError');
    this.writes++;
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.map.delete(key);
  }
}
