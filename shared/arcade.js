/* =========================================================================
   ARCADE KIT  —  shared/arcade.js
   One file every game loads. Gives you:
     Arcade.screen(w, h)        crisp, letterboxed pixel canvas
     Arcade.loop(update, draw)  steady 60fps game loop (input handled for you)
     Arcade.input               down('a') / pressed('start') / released('b')
     Arcade.scores              per-game top-10 high scores (saved on the Pi)
     Arcade.InitialsEntry       classic 3-letter name entry
     Arcade.text(...)           pixel-font text helper
     Arcade.sound               tiny built-in beeps (no audio files needed)
   Hold START for 1.5s in any game to return to the menu.
   ========================================================================= */
(function () {
  'use strict';

  // ---------- Buttons ------------------------------------------------------
  // Every game only ever sees these ten names.
  const BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'start', 'coin'];

  // Keyboard: arrows/WASD + Z X C V for testing, plus the MAME/I-PAC defaults
  // that keyboard-style arcade encoders send out of the box.
  const DEFAULT_KEYS = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    KeyZ: 'a', ControlLeft: 'a',
    KeyX: 'b', AltLeft: 'b',
    KeyC: 'x', Space: 'x',
    KeyV: 'y', ShiftLeft: 'y',
    Enter: 'start', Digit1: 'start',
    Digit5: 'coin', Backspace: 'coin',
  };

  // Gamepad (incl. "Zero Delay" USB encoders): button index -> name.
  // Wire your buttons to match, or override in tools/input-test.html.
  const DEFAULT_PAD = {
    0: 'a', 1: 'b', 2: 'x', 3: 'y',
    8: 'coin', 9: 'start',
    12: 'up', 13: 'down', 14: 'left', 15: 'right',
  };

  function loadJSON(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  const keyMap = Object.assign({}, DEFAULT_KEYS, loadJSON('arcade.keys', {}));
  const padMap = Object.assign({}, DEFAULT_PAD, loadJSON('arcade.pad', {}));
  const DEADZONE = 0.5;

  const keyState = {};          // button -> held by keyboard
  const keyTap = {};            // catches taps shorter than one frame
  const blocked = {};           // buttons still held from the previous screen
  let frames = 0;
  let prev = {}, cur = {};      // per-frame snapshots

  window.addEventListener('keydown', (e) => {
    const b = keyMap[e.code];
    if (!b) return;
    e.preventDefault();
    // a key already held when this page opened: ignore it until it's let go
    if (e.repeat && !keyState[b]) blocked[b] = true;
    keyState[b] = true; keyTap[b] = true;
  });
  // Q key (keyboard only): in a game -> back to menu; in the menu -> close the arcade
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyQ' || e.repeat) return;
    if (!window.Arcade) return;
    if (Arcade.isMenu) {
      fetch('/__quit').catch(() => {});
      setTimeout(() => window.close(), 300);
    } else goToMenu();
  });
  window.addEventListener('keyup', (e) => {
    const b = keyMap[e.code];
    if (b) { keyState[b] = false; e.preventDefault(); }
  });
  window.addEventListener('blur', () => { for (const k in keyState) keyState[k] = false; });

  function readPads(out) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      p.buttons.forEach((btn, i) => {
        const name = padMap[i];
        if (name && (btn.pressed || btn.value > 0.5)) out[name] = true;
      });
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      if (ax < -DEADZONE) out.left = true;
      if (ax > DEADZONE) out.right = true;
      if (ay < -DEADZONE) out.up = true;
      if (ay > DEADZONE) out.down = true;
      // some encoders report the stick as a hat on axis 9
      if (p.axes.length > 9) {
        const h = p.axes[9];
        if (h >= -1.01 && h <= 1.01) {          // ~1.28 means "centered"
          const dir = Math.round((h + 1) * 3.5);   // 0..7, 0 = up, clockwise
          if ([7, 0, 1].includes(dir)) out.up = true;
          if ([1, 2, 3].includes(dir)) out.right = true;
          if ([3, 4, 5].includes(dir)) out.down = true;
          if ([5, 6, 7].includes(dir)) out.left = true;
        }
      }
    }
  }

  const input = {
    BUTTONS,
    /** call once per frame (Arcade.loop does this for you) */
    update() {
      prev = cur;
      const s = {};
      for (const b of BUTTONS) {
        if (keyState[b] || keyTap[b]) s[b] = true;
        keyTap[b] = false;
      }
      readPads(s);
      // anything held as the page opens is left over from the last screen
      // (e.g. holding START to exit a game): ignore it until released
      frames++;
      for (const b of BUTTONS) {
        if (frames < 20 && s[b]) blocked[b] = true;
        if (!s[b] && !keyState[b]) blocked[b] = false;
        if (blocked[b]) delete s[b];
      }
      cur = s;
    },
    down: (b) => !!cur[b],
    pressed: (b) => !!cur[b] && !prev[b],
    released: (b) => !cur[b] && !!prev[b],
    anyPressed() { return BUTTONS.some((b) => cur[b] && !prev[b]); },
    /** -1, 0 or 1 */
    axisX: () => (cur.right ? 1 : 0) - (cur.left ? 1 : 0),
    axisY: () => (cur.down ? 1 : 0) - (cur.up ? 1 : 0),
    setKeyMap(m) { Object.assign(keyMap, m); saveJSON('arcade.keys', m); },
    setPadMap(m) { for (const k in padMap) delete padMap[k]; Object.assign(padMap, m); saveJSON('arcade.pad', m); },
    get padMap() { return Object.assign({}, padMap); },
    resetMaps() { try { localStorage.removeItem('arcade.keys'); localStorage.removeItem('arcade.pad'); } catch (e) {} },
  };

  // ---------- Screen -------------------------------------------------------
  let canvas = null;

  /** Creates the game canvas. Default 320x180 = 16:9 pixel art (6x on a 1080p TV). */
  function screen(w = 320, h = 180, opts = {}) {
    document.documentElement.style.cssText += ';margin:0;height:100%;background:#000;';
    document.body.style.cssText += ';margin:0;height:100%;overflow:hidden;background:#000;cursor:none;display:flex;align-items:center;justify-content:center;';
    canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.style.imageRendering = 'pixelated';
    document.body.appendChild(canvas);
    const fit = () => {
      let s = Math.min(window.innerWidth / w, window.innerHeight / h);
      if (opts.integerScale !== false && s >= 1) s = Math.floor(s);
      canvas.style.width = (w * s) + 'px';
      canvas.style.height = (h * s) + 'px';
    };
    window.addEventListener('resize', fit); fit();
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return ctx;
  }

  // ---------- Pixel font ---------------------------------------------------
  const scriptBase = (document.currentScript && document.currentScript.src) || '';
  const fontUrl = new URL('fonts/PressStart2P.woff2', scriptBase || location.href).href;
  const FONT = 'PressStart2P';
  let fontReady = false;
  const ff = new FontFace(FONT, `url(${fontUrl})`);
  const fontPromise = ff.load().then((f) => { document.fonts.add(f); fontReady = true; }).catch(() => {});

  /** Draws pixel text. size should be a multiple of 8 for crispness. */
  function text(ctx, str, x, y, opts = {}) {
    const size = opts.size || 8;
    ctx.save();
    ctx.font = `${size}px ${fontReady ? FONT : 'monospace'}`;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = 'top';
    if (opts.shadow) { ctx.fillStyle = opts.shadow; ctx.fillText(str, Math.round(x) + 1, Math.round(y) + 1); }
    ctx.fillStyle = opts.color || '#fff';
    ctx.fillText(str, Math.round(x), Math.round(y));
    ctx.restore();
  }

  // ---------- Loop ---------------------------------------------------------
  const STEP = 1000 / 60;
  let holdStart = 0;
  let onExit = null;

  function goToMenu() {
    if (onExit) try { onExit(); } catch (e) {}
    // games live in games/<id>/, so the menu is two folders up
    const menu = document.body.dataset.menu || '../../';
    location.href = menu;
  }

  /** Runs update() at a steady 60/s and draw() every screen refresh. */
  function loop(update, draw) {
    let last = performance.now(), acc = 0;
    function frame(now) {
      acc += Math.min(now - last, 250);
      last = now;
      while (acc >= STEP) {
        input.update();
        // hold START to go back to the menu (not in the menu itself)
        if (!Arcade.isMenu) {
          holdStart = input.down('start') ? holdStart + 1 : 0;
          if (holdStart > 90) { goToMenu(); return; }
        }
        update(STEP / 1000);
        acc -= STEP;
      }
      draw();
      const cv = canvas || document.querySelector('canvas');
      if (!Arcade.isMenu && holdStart > 20 && cv) drawExitBar(cv.getContext('2d'));
      requestAnimationFrame(frame);
    }
    fontPromise.finally(() => requestAnimationFrame((t) => { last = t; frame(t); }));
  }

  function drawExitBar(ctx) {
    const w = ctx.canvas.width, p = Math.min(1, (holdStart - 20) / 70);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = '#ff3b3b'; ctx.fillRect(0, 12, Math.round(w * p), 2);
    ctx.restore();
    text(ctx, 'HOLD START: MENU', w / 2, 3, { align: 'center', color: '#fff' });
  }

  // ---------- High scores --------------------------------------------------
  const scores = {
    list(gameId) { return loadJSON('arcade.scores.' + gameId, []); },
    best(gameId) { const l = scores.list(gameId); return l.length ? l[0].score : 0; },
    isHigh(gameId, score, max = 10) {
      if (score <= 0) return false;
      const l = scores.list(gameId);
      return l.length < max || score > l[l.length - 1].score;
    },
    add(gameId, name, score, max = 10) {
      const l = scores.list(gameId);
      l.push({ name: (name || '???').slice(0, 3), score, date: Date.now() });
      l.sort((a, b) => b.score - a.score);
      saveJSON('arcade.scores.' + gameId, l.slice(0, max));
      return l.findIndex((e) => e.date && e.score === score && e.name === name);
    },
  };

  // ---------- Initials entry ----------------------------------------------
  const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
  class InitialsEntry {
    constructor() { this.slots = [0, 0, 0]; this.i = 0; this.done = false; this.repeat = 0; }
    /** the three characters, for games that draw with their own font */
    get letters() { return this.slots.map((c) => CHARS[c]); }
    get cursor() { return this.i; }
    get name() { return this.slots.map((c) => CHARS[c]).join('').trimEnd() || '???'; }
    update() {
      if (this.done) return;
      const dy = input.axisY();
      if (dy !== 0) {
        if (this.repeat === 0 || (this.repeat > 15 && this.repeat % 4 === 0)) {
          this.slots[this.i] = (this.slots[this.i] - dy + CHARS.length) % CHARS.length;
          sound.blip(600);
        }
        this.repeat++;
      } else this.repeat = 0;
      if (input.pressed('a') || input.pressed('right') || input.pressed('start')) {
        sound.blip(900);
        if (this.i < 2 && !input.pressed('start')) this.i++; else this.done = true;
      }
      if ((input.pressed('b') || input.pressed('left')) && this.i > 0) { this.i--; sound.blip(400); }
    }
    draw(ctx, x, y, opts = {}) {
      const size = opts.size || 16, gap = size * 1.5, blink = Math.floor(performance.now() / 250) % 2;
      for (let k = 0; k < 3; k++) {
        const cx = x + (k - 1) * gap;
        const ch = CHARS[this.slots[k]] === ' ' ? '_' : CHARS[this.slots[k]];
        const active = k === this.i && !this.done;
        text(ctx, ch, cx, y, { size, align: 'center', color: active ? (blink ? opts.hi || '#ffe14d' : '#fff') : '#fff' });
        if (active) { ctx.fillStyle = opts.hi || '#ffe14d'; ctx.fillRect(Math.round(cx - size / 2), y + size + 2, size, 2); }
      }
    }
  }

  // ---------- Sound --------------------------------------------------------
  let actx = null;
  function ac() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  const sound = {
    volume: 0.15,
    /** tone(freqStart, freqEnd, seconds, wave) */
    tone(f1, f2 = f1, dur = 0.08, type = 'square') {
      const a = ac(); if (!a) return;
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(f1, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
      g.gain.setValueAtTime(sound.volume, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(a.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    blip(f = 800) { sound.tone(f, f, 0.05); },
    coin() { sound.tone(988, 988, 0.06); setTimeout(() => sound.tone(1319, 1319, 0.25), 60); },
    hit() { sound.tone(300, 40, 0.3, 'sawtooth'); },
    jump() { sound.tone(300, 700, 0.12); },
  };

  window.Arcade = {
    isMenu: false,
    screen, loop, input, text, scores, InitialsEntry, sound,
    goToMenu,
    onExit(fn) { onExit = fn; },
    fontReady: () => fontPromise,
  };
})();
