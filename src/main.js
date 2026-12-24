// Browser entry point: canvas setup, integer upscaling, input, and the loop.

import { Session } from './save/session.js';
import { NightStore } from './save/store.js';
import { Renderer, SCREEN_W, SCREEN_H, RENDER_FPS, uiButtons, choicePanel, hudRect } from './gfx/renderer.js';
import { setScreenSize, viewFor } from './core/screen.js';
import { AudioPlayer } from './audio/engine.js';

const canvas = document.getElementById('screen');

// The viewport is dynamic (v0.19): no fixed aspect. viewFor() picks both
// the upscale and the LOGICAL size for the real window, so the canvas fills
// it edge to edge — a wide monitor sees more forest sideways, a portrait
// phone sees more of it ahead, and nothing letterboxes. Computed in DEVICE
// pixels so fractional devicePixelRatio still gets uniform game pixels
// under image-rendering: pixelated. Runs BEFORE the Game is built, so the
// lost dog can spawn outside the real opening view, whatever its size.
function fit() {
  const dpr = window.devicePixelRatio || 1;
  // visualViewport tracks the space the page REALLY has on mobile (URL bar
  // sliding in and out, pinch state); innerWidth/Height is the fallback.
  const vw = window.visualViewport?.width ?? innerWidth;
  const vh = window.visualViewport?.height ?? innerHeight;
  const view = viewFor(vw * dpr, vh * dpr, dpr);
  if (canvas.width !== view.w || canvas.height !== view.h) {
    setScreenSize(view.w, view.h);
    canvas.width = view.w;
    canvas.height = view.h;
  }
  canvas.style.width = `${(view.w * view.scale) / dpr}px`;
  canvas.style.height = `${(view.h * view.scale) / dpr}px`;
}
// Every way the available space can change: window resize/maximize,
// fullscreen toggles, device rotation, the mobile URL bar, and the window
// moving to a monitor with a different devicePixelRatio.
addEventListener('resize', fit);
addEventListener('orientationchange', fit);
document.addEventListener('fullscreenchange', fit);
window.visualViewport?.addEventListener('resize', fit);
matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener?.('change', fit);
fit();

const params = new URLSearchParams(location.search);
const renderer = new Renderer(canvas);

// Which night we are in, and keeping it (v0.22). session.game is REPLACED
// when a night is resumed or begun, so everything below reads it fresh.
//
// The demo parameters play a scratch night: a link like ?seed=123 opens the
// same forest every time, and never reads or writes the night you are keeping.
//   ?seed=<n>  a fixed forest
//   ?story=0   skips the opening: the dog is already found and leashed
const DEMO = ['seed', 'story', 'enc', 'glitch'];
const session = new Session({
  store: new NightStore(() => window.localStorage),
  makeSeed: () => (Date.now() & 0xffffffff) >>> 0,
  seed: params.has('seed') ? Number(params.get('seed')) >>> 0 : null,
  story: params.get('story') !== '0',
  scratch: DEMO.some((name) => params.has(name)),
  probe: (g) => renderer.render(g), // a night has to survive being drawn before it is offered
  onSwap: (g) => {
    renderer.camInit = false; // cut to the new night; don't pan across the world to it
    window.game = g; // handy for poking at the world from devtools
  },
});
session.open();

// Touch UI shows on coarse pointers (phones/tablets), on first touch, or
// forced with ?touch=1 for demos and screenshots.
renderer.showTouchUI =
  params.get('touch') === '1' ||
  (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);

// ?glitch=<seconds> forces a transition glitch at load (demos/screenshots).
if (params.has('glitch')) session.game.triggerGlitch(Number(params.get('glitch')) || 3);

// ?enc=dumpster|cat|lamp|pipe|zombie plants that encounter beside the spawn and
// opens its menu right away (demos/testing).
const enc = params.get('enc');
if (enc === 'dumpster' || enc === 'cat' || enc === 'lamp' || enc === 'pipe' || enc === 'zombie') {
  const field = { dumpster: 'dumpsters', cat: 'cats', lamp: 'lamps', pipe: 'pipes', zombie: 'zombies' }[enc];
  session.game.world.chunkAt(0, 0)[field].push({ x: 22, y: 4, phase: 0 });
  // v0.21: encounters open by interaction — except the zombie, whose battle
  // engages by itself a few ticks in.
  if (enc !== 'zombie') session.game.interactNearest();
}

// 8-bit sound: the context wakes on the first input (browser autoplay
// rules); M toggles mute, ?mute=1 starts muted.
const audio = new AudioPlayer();
audio.muted = params.get('mute') === '1';
addEventListener('pointerdown', () => audio.resume());
addEventListener('keydown', () => audio.resume());

const keys = new Set();
const pressed = new Set(); // taps latched between simulation steps
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Tab: 'swap', KeyC: 'swap',
  Space: 'action', KeyE: 'action', Enter: 'action', NumpadEnter: 'action',
  KeyI: 'sheet',
  KeyP: 'map',
};
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) audio.muted = !audio.muted;
  const action = KEYMAP[e.code];
  if (action) {
    keys.add(action);
    if (!e.repeat) pressed.add(action); // survive a tap released mid-hitch
    e.preventDefault();
  }
});
addEventListener('keyup', (e) => {
  const action = KEYMAP[e.code];
  if (action) keys.delete(action);
});
addEventListener('blur', () => keys.clear());

// Tap / click to move: hit-test the touch buttons first, otherwise walk to
// the tapped world position. pointerdown covers mouse, touch, and pen.
// A double-click/double-tap on your own character pauses the game and opens
// the action & inventory screen.
const DOUBLE_TAP_MS = 400;
let lastSelfTap = 0;
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const { game } = session;
  if (e.pointerType !== 'mouse') renderer.showTouchUI = true;
  const rect = canvas.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * SCREEN_W;
  const sy = ((e.clientY - rect.top) / rect.height) * SCREEN_H;
  // An open choice menu captures every tap: pick the row or icon you touched.
  const panel = choicePanel(game);
  if (panel) {
    if (panel.icons) {
      for (const cell of panel.icons) {
        if (sx >= cell.x && sx < cell.x + cell.w && sy >= cell.y && sy < cell.y + cell.h) {
          game.choiceIndex = cell.index;
          game.resolveChoice(cell.id);
          return;
        }
      }
    }
    for (const row of panel.rows) {
      if (sx >= row.x && sx < row.x + row.w && sy >= row.y - 2 && sy < row.y + row.h) {
        game.choiceIndex = row.index;
        game.resolveChoice(row.id);
        return;
      }
    }
    return; // taps outside the panel do nothing while it's open
  }
  if (renderer.showTouchUI) {
    for (const b of uiButtons(game)) {
      if (sx >= b.x && sx < b.x + b.w && sy >= b.y && sy < b.y + b.h) {
        pressed.add(b.id); // same latch path as a key tap
        return;
      }
    }
  }
  // A tap on the HUD minimap opens the full map screen — only where the
  // minimap is actually drawn (it hides indoors).
  const hud = hudRect();
  if (
    game.location === 'world' &&
    sx >= hud.x && sx < hud.x + hud.w && sy >= hud.y && sy < hud.y + hud.h
  ) {
    game.openMap();
    return;
  }
  // Scene transitions outpace the 15fps render: if the last drawn frame
  // belongs to the other location, its view transform (and everything the
  // player is aiming at) is stale — swallow the tap.
  if (renderer.lastLocation !== game.location) return;
  const w = renderer.screenToWorld(sx, sy);
  // Did the tap land on the character you're controlling? (Anchored at the
  // feet; the sprite body rises ~16px above them.)
  const a = game.activeChar;
  if (Math.abs(w.x - a.x) <= 8 && w.y >= a.y - 18 && w.y <= a.y + 6) {
    const now = performance.now();
    if (now - lastSelfTap < DOUBLE_TAP_MS) {
      lastSelfTap = 0;
      game.openSheet();
      return;
    }
    lastSelfTap = now;
  } else {
    lastSelfTap = 0;
  }
  // v0.21: a tap on an interactable talks to it (walking over if needed);
  // anywhere else is plain tap-to-move.
  if (game.interactAt(w.x, w.y)) return;
  game.setMoveTarget(w.x, w.y);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Hovering an interactable makes it glow (mouse only — touch has no hover).
// The event just records the pointer; the hit-test runs once per frame in
// the loop below, so a 1000Hz mouse can't out-poll the 15fps world.
let hoverAt = null;
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  hoverAt = { cx: e.clientX, cy: e.clientY };
});
canvas.addEventListener('pointerleave', () => {
  hoverAt = null;
  session.game.hover = null;
});
function refreshHover() {
  if (!hoverAt) return;
  const { game } = session;
  if (game.choice || renderer.lastLocation !== game.location) {
    game.hover = null;
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const sx = ((hoverAt.cx - rect.left) / rect.width) * SCREEN_W;
  const sy = ((hoverAt.cy - rect.top) / rect.height) * SCREEN_H;
  const w = renderer.screenToWorld(sx, sy);
  game.hover = game.interactableAt(w.x, w.y);
}

function inputState() {
  return {
    up: keys.has('up'),
    down: keys.has('down'),
    left: keys.has('left'),
    right: keys.has('right'),
    swap: keys.has('swap') || pressed.has('swap'),
    action: keys.has('action') || pressed.has('action'),
    sheet: keys.has('sheet') || pressed.has('sheet'),
    map: keys.has('map') || pressed.has('map'),
  };
}

// Leaving is when a night most needs keeping, and phones never promise to come
// back: hidden is the last moment a page can count on. Coming back, look
// whether another tab has walked on in the meantime.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') session.keep();
  else session.look();
});
addEventListener('pagehide', () => session.keep());
addEventListener('storage', () => session.look());

// Fixed-step simulation at 60Hz; presentation quantized to RENDER_FPS so the
// picture updates with the reference footage's chunky cadence.
const STEP = 1 / 60;
const RENDER_STEP = 1 / RENDER_FPS;
let last = performance.now();
let acc = 0;
let renderAcc = RENDER_STEP; // render the very first frame immediately
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  acc += dt;
  renderAcc += dt;
  last = now;
  let stepped = false;
  while (acc >= STEP) {
    session.game.update(STEP, inputState());
    acc -= STEP;
    stepped = true;
  }
  // Latched taps are cleared only once a step has actually consumed them.
  if (stepped) pressed.clear();
  session.tick(dt); // answers what the game asked for — it may be a new game from here
  const { game } = session;
  // Play whatever the simulation heard this frame — louder while drunk.
  audio.intensity = game.drunk > 0 ? 1.7 : 1;
  for (const name of game.events) audio.play(name);
  game.events.length = 0;
  if (renderAcc >= RENDER_STEP) {
    refreshHover(); // one hover hit-test per drawn frame, not per mouse event
    renderer.render(game, renderAcc);
    // Carry the overshoot so cadence averages a true RENDER_FPS (zeroing it
    // ran ~13-14 fps with an irregular limp); clamp to one step so a long
    // hitch can't queue a catch-up burst.
    renderAcc = Math.min(renderAcc - RENDER_STEP, RENDER_STEP);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
