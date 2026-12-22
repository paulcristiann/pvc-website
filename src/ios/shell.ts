// The "operating system" of the /ios/ experiment: lock screen, home screen,
// windows, gestures, search and Control Center. What happens inside each
// app is in inside.ts.
import type { Entry } from './registry';
import { startApps, enterApp, showPane, relock } from './inside';

type Win = HTMLElement;
type Box = { x: number; y: number; w: number; h: number };

const root = document.documentElement;
const $ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => [...el.querySelectorAll(s)] as T[];
const device = $('#device');
const home = $('#home');
const pages = $('#pages');
const lock = $('#lock');
const dockEl = $('#dock');
const windowsEl = $('#windows');
const homebar = $('#homebar');
const index: Entry[] = JSON.parse($('#index').textContent!);
const links: Record<string, { url: string; label: string }> = JSON.parse($('#links').textContent!);

const isPhone = () => root.dataset.form === 'phone';
const reduced = () => root.dataset.motion === 'reduced';
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const winOf = (app: string) => document.getElementById(`win-${app}`) as Win | null;
export const icon = (id: string) => $(`#icon-bank [data-icon="${CSS.escape(id)}"] .icon`).cloneNode(true) as HTMLElement;

// ── Preferences ────────────────────────────────
type Prefs = { scheme?: string; wallpaper?: string; text?: string; motion?: string; form?: string; order?: string[]; hinted?: boolean };
let prefs: Prefs = {};
try {
  prefs = JSON.parse(localStorage.getItem('ios') || '{}');
} catch {}
const save = (p: Prefs) => {
  Object.assign(prefs, p);
  try {
    localStorage.setItem('ios', JSON.stringify(prefs));
  } catch {}
  syncSettings();
};

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyScheme() {
  const s = prefs.scheme ?? 'auto';
  root.dataset.scheme = s === 'dark' || (s === 'auto' && darkQuery.matches) ? 'dark' : 'light';
}
darkQuery.addEventListener('change', () => (applyScheme(), syncSettings()));

const wallpaperIds = $$('[data-set-wp]').map((b) => b.dataset.setWp!);
function setWallpaper(id: string) {
  root.dataset.wallpaper = id;
  save({ wallpaper: id });
}

function syncSettings() {
  const press = (sel: string, key: string, val: string) =>
    $$(sel).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === val)));
  press('[data-set-wp]', 'setWp', root.dataset.wallpaper!);
  press('[data-set-scheme]', 'setScheme', prefs.scheme ?? 'auto');
  press('[data-set-form]', 'setForm', root.dataset.form!);
  $('[data-cc="dark"]').setAttribute('aria-pressed', String(root.dataset.scheme === 'dark'));
  $<HTMLInputElement>('[data-set-motion]').checked = reduced();
  $$<HTMLInputElement>('[data-set-text]').forEach((i) => {
    i.value = prefs.text ?? '1';
    fillSlider(i);
  });
}
function fillSlider(i: HTMLInputElement) {
  i.style.setProperty('--v', `${((+i.value - +i.min) / (+i.max - +i.min)) * 100}%`);
}

// ── Windows ────────────────────────────────────
// open: on screen. bg: running but off screen. closed: not running.
const state = new Map<string, 'open' | 'bg'>();
let running: string[] = []; // most recent last
let z = 10;
const timers = new WeakMap<Win, number>();
const pinned = $$('#dock > .app-btn').map((b) => b.dataset.open!);

const front = () => running.filter((a) => state.get(a) === 'open').at(-1);
const deviceBox = () => device.getBoundingClientRect();
const boxOf = (win: Win): Box =>
  isPhone()
    ? { x: 0, y: 0, w: device.clientWidth, h: device.clientHeight }
    : { x: win.offsetLeft, y: win.offsetTop, w: win.offsetWidth, h: win.offsetHeight };

function boxOfEl(el: Element | null): Box | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const d = deviceBox();
  if (!r.width || r.right < d.left + 8 || r.left > d.right - 8 || r.bottom < d.top || r.top > d.bottom) return null;
  return { x: r.left - d.left, y: r.top - d.top, w: r.width, h: r.height };
}

/** Where an app's icon is once the home screen has settled. */
function iconEl(app: string): HTMLElement | null {
  const inDock = $(`#dock [data-open="${app}"]`);
  const cell = $(`[data-cell="${app}"]`);
  const el = isPhone() ? (cell ?? inDock) : (inDock ?? cell);
  return el;
}
function settledBox(el: HTMLElement | null): Box | null {
  const holder = el?.closest<HTMLElement>('#home, #dock');
  if (!el || !holder) return null;
  holder.style.transition = 'none';
  holder.style.transform = 'none';
  const b = boxOfEl($('.icon', el));
  holder.style.transform = '';
  void holder.offsetWidth;
  holder.style.transition = '';
  return b;
}

const restRound = () => (isPhone() ? (root.dataset.real === 'yes' ? '0px' : '54px') : '24px');
function poseRest(win: Win) {
  win.classList.remove('as-icon');
  win.style.transform = 'none';
  win.style.opacity = '1';
  win.style.clipPath = isPhone() ? `inset(0px round ${restRound()})` : `inset(-110px round ${restRound()})`;
}
function poseIcon(win: Win, to: Box | null) {
  const b = boxOf(win);
  if (!to || reduced()) {
    win.style.transform = reduced() ? 'none' : 'translateY(24px) scale(0.86)';
    win.style.opacity = '0';
    return;
  }
  const m = Math.min(b.w, b.h);
  const s = to.w / m;
  const dx = to.x + to.w / 2 - (b.x + b.w / 2);
  const dy = to.y + to.h / 2 - (b.y + b.h / 2);
  win.style.setProperty('--zoom', `${m}px`);
  win.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
  win.style.clipPath = `inset(${(b.h - m) / 2}px ${(b.w - m) / 2}px round ${m * 0.235}px)`;
  win.style.opacity = '1';
  win.classList.add('as-icon');
}
function after(win: Win, ms: number, fn: () => void) {
  clearTimeout(timers.get(win));
  timers.set(win, window.setTimeout(fn, reduced() ? 190 : ms));
}

function place(win: Win) {
  if (win.style.width) return;
  const W = device.clientWidth;
  const H = device.clientHeight;
  const w = Math.min(+win.dataset.w!, W - 40);
  const h = Math.min(+win.dataset.h!, H - 150);
  const n = running.filter((a) => state.get(a) === 'open').length % 6;
  const x = clamp((W - w) / 2 + (n % 2 ? 1 : -1) * n * 46, 16, W - w - 16);
  const y = clamp((H - 70 - h) / 2 + n * 20, 40, Math.max(40, H - h - 100));
  Object.assign(win.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}

export function openApp(app: string, opts: { pane?: string; from?: Element | null; push?: boolean } = {}) {
  if (app === 'clients') return openLayer('folder');
  const win = winOf(app);
  if (!win) return;
  closeLayer();
  endJiggle();
  if (!bannerEl.hidden) dropBanner();
  if (root.dataset.stage === 'lock') setStage('home');
  if (root.dataset.switcher) return leaveSwitcher(app);

  const already = state.get(app) === 'open';
  const src = opts.from?.querySelector('.icon') ?? null;
  const from = boxOfEl(src) ?? settledBox(iconEl(app));
  const lifted = opts.from?.closest('.app-btn');
  if (!already) {
    if (!isPhone()) place(win);
    win.hidden = false;
    win.classList.add('live');
    poseIcon(win, from);
    void win.offsetWidth;
    win.classList.remove('live');
    lifted?.classList.add('lifting');
    after(win, 520, () => {
      lifted?.classList.remove('lifting');
      if (isPhone()) for (const a of running) if (a !== app && state.get(a) === 'open') sendBack(a);
      sync();
    });
  }
  state.set(app, 'open');
  running = [...running.filter((a) => a !== app), app];
  win.style.zIndex = String(++z);
  poseRest(win);
  sync();
  if (opts.pane) showPane(win, opts.pane);
  enterApp(app, win);
  if (opts.push !== false) setHash(`#${app}${opts.pane ? `/${opts.pane}` : ''}`, true);
  if (!already) win.focus({ preventScroll: true });
}
function sendBack(app: string) {
  state.set(app, 'bg');
  winOf(app)!.hidden = true;
}

/** Zoom a window back into its icon. */
function hideApp(app: string, kill = false) {
  const win = winOf(app)!;
  if (state.get(app) !== 'open') return;
  const el = iconEl(app);
  const target = kill && !isPhone() ? null : settledBox(el);
  if (kill) {
    state.delete(app);
    running = running.filter((a) => a !== app);
  } else state.set(app, 'bg');
  win.classList.remove('live');
  poseIcon(win, target);
  if (target && !reduced()) el?.classList.add('lifting');
  after(win, target ? 470 : 260, () => {
    win.hidden = true;
    el?.classList.remove('lifting');
    if (kill) {
      win.classList.remove('max');
      win.removeAttribute('style');
      win.style.setProperty('--accent', win.dataset.accent!);
    }
    sync();
  });
  sync();
  const next = front();
  setHash(next ? `#${next}` : ' ', false);
  if (next) winOf(next)!.focus({ preventScroll: true });
  else el?.focus({ preventScroll: true });
}
function goHome() {
  if (root.dataset.switcher) return leaveSwitcher(null);
  for (const a of running.filter((x) => state.get(x) === 'open')) hideApp(a);
}

function sync() {
  const f = front();
  const locked = root.dataset.stage === 'lock';
  const layer = !!root.dataset.layer;
  root.dataset.active = f ? 'yes' : 'no';
  root.dataset.max = f && winOf(f)!.classList.contains('max') ? 'yes' : 'no';
  $$('.win').forEach((w) => w.classList.toggle('front', w.dataset.app === f));
  home.inert = locked || layer || !!f;
  windowsEl.inert = locked || layer;
  dockEl.inert = locked || layer || (!!f && (isPhone() || root.dataset.max === 'yes'));
  lock.inert = !locked;
  $('#status').inert = locked && layer;

  const recents = running.filter((a) => !pinned.includes(a)).slice(-4);
  const holder = $('#dock-recents');
  if (holder.dataset.key !== recents.join()) {
    holder.dataset.key = recents.join();
    holder.replaceChildren(
      ...recents.map((a) => {
        const b = document.createElement('button');
        const name = winOf(a)!.dataset.title!;
        b.className = 'app-btn';
        b.type = 'button';
        b.dataset.open = a;
        b.setAttribute('aria-label', name);
        const tip = document.createElement('span');
        tip.className = 'tip';
        tip.textContent = name;
        b.append(icon(a), tip);
        return b;
      }),
    );
  }
  root.dataset.recents = recents.length ? 'yes' : 'no';
}

function toggleMax(win: Win) {
  win.classList.add('sizing');
  if (win.classList.toggle('max')) {
    win.dataset.box = JSON.stringify([win.style.left, win.style.top, win.style.width, win.style.height]);
    Object.assign(win.style, { left: '0px', top: '0px', width: '100%', height: '100%' });
  } else {
    const [left, top, width, height] = JSON.parse(win.dataset.box!);
    Object.assign(win.style, { left, top, width, height });
  }
  setTimeout(() => win.classList.remove('sizing'), 480);
  sync();
}

// ── Pointer helper ─────────────────────────────
type Drag = { dx: number; dy: number; vx: number; vy: number; moved: boolean; idle: number; e: PointerEvent };
let suppressClick = 0;
function drag(down: PointerEvent, on: { move?: (d: Drag) => void; end?: (d: Drag) => void }, slop = 6) {
  const { clientX: x0, clientY: y0, pointerId } = down;
  let last = { x: x0, y: y0, t: down.timeStamp };
  const d: Drag = { dx: 0, dy: 0, vx: 0, vy: 0, moved: false, idle: 0, e: down };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    d.dx = e.clientX - x0;
    d.dy = e.clientY - y0;
    d.e = e;
    if (!d.moved && Math.hypot(d.dx, d.dy) < slop) return;
    d.moved = true;
    const dt = Math.max(1, e.timeStamp - last.t);
    d.vx = 0.6 * ((e.clientX - last.x) / dt) + 0.4 * d.vx;
    d.vy = 0.6 * ((e.clientY - last.y) / dt) + 0.4 * d.vy;
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    on.move?.(d);
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    d.idle = e.timeStamp - last.t;
    if (d.moved && e.type === 'pointerup') suppressClick = performance.now();
    on.end?.(d);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}
addEventListener(
  'click',
  (e) => {
    if (performance.now() - suppressClick < 80) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);

// ── Window chrome (iPad) ───────────────────────
$$<Win>('.win').forEach((win) => {
  const app = win.dataset.app!;
  win.dataset.accent = win.style.getPropertyValue('--accent');
  win.addEventListener('pointerdown', () => {
    if (!isPhone() && front() !== app && state.get(app) === 'open') raise(app);
  });
  $('.win-bar', win).addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button') || win.classList.contains('max')) return;
    const [x, y] = [win.offsetLeft, win.offsetTop];
    root.classList.add('dragging-win');
    drag(e, {
      move: (d) => {
        win.style.left = `${clamp(x + d.dx, 80 - win.offsetWidth, device.clientWidth - 80)}px`;
        win.style.top = `${clamp(y + d.dy, 30, device.clientHeight - 60)}px`;
      },
      end: () => root.classList.remove('dragging-win'),
    });
  });
  $('.win-bar', win).addEventListener('dblclick', (e) => {
    if (!(e.target as Element).closest('button')) toggleMax(win);
  });
  $('.win-resize', win).addEventListener('pointerdown', (e) => {
    const [w, h] = [win.offsetWidth, win.offsetHeight];
    root.classList.add('dragging-win');
    drag(e, {
      move: (d) => {
        win.style.width = `${clamp(w + d.dx, 340, device.clientWidth - win.offsetLeft)}px`;
        win.style.height = `${clamp(h + d.dy, 360, device.clientHeight - win.offsetTop)}px`;
      },
      end: () => root.classList.remove('dragging-win'),
    });
  });
  $$('[data-win]', win).forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.win === 'close') hideApp(app, true);
      if (b.dataset.win === 'min') hideApp(app);
      if (b.dataset.win === 'max') toggleMax(win);
    }),
  );
});
function raise(app: string) {
  running = [...running.filter((a) => a !== app), app];
  winOf(app)!.style.zIndex = String(++z);
  sync();
  setHash(`#${app}`, false);
}
// Clicks inside the embedded site do not bubble out of its frame.
addEventListener('blur', () => {
  const win = document.activeElement?.closest<Win>('.win');
  if (document.activeElement?.tagName === 'IFRAME' && win && front() !== win.dataset.app) raise(win.dataset.app!);
});
const onWallpaper = (e: Event) => e.target === device || !!(e.target as Element).closest('#wallpaper');
let pressedWallpaper = false;
device.addEventListener('pointerdown', (e) => (pressedWallpaper = onWallpaper(e)));
device.addEventListener('click', (e) => {
  if (pressedWallpaper && !isPhone() && root.dataset.active === 'yes' && onWallpaper(e)) goHome();
});

// ── Home bar and app switcher (iPhone) ─────────
homebar.addEventListener('click', goHome);
homebar.addEventListener('pointerdown', (e) => {
  const app = front();
  if (!app || !isPhone() || root.dataset.switcher) return;
  const win = winOf(app)!;
  const H = device.clientHeight;
  drag(e, {
    move: (d) => {
      const p = clamp(-d.dy / (H * 0.62), 0, 1);
      win.classList.add('live');
      win.style.transform = `translate(${d.dx * (0.25 + p)}px, ${Math.min(0, d.dy) * 0.55}px) scale(${1 - p * 0.62})`;
      win.style.clipPath = `inset(0px round ${Math.max(44, parseInt(restRound()))}px)`;
    },
    end: (d) => {
      win.classList.remove('live');
      if (!d.moved) return;
      const still = d.idle > 70 || Math.abs(d.vy) < 0.12;
      if (-d.dy > 90 && still) enterSwitcher();
      else if (-d.dy > 36 && d.vy <= 0.1) goHome();
      else poseRest(win);
    },
  });
});

const CARD = 0.62;
let strip = 0;
const cards = () => running.map((a) => winOf(a)!);
function layoutCards() {
  const step = device.clientWidth * CARD + 20;
  const list = cards();
  list.forEach((w, i) => {
    w.classList.remove('as-icon');
    w.style.zIndex = String(++z);
    w.style.opacity = '1';
    w.style.clipPath = 'inset(0px round 54px)';
    w.style.transform = `translate(${(i - list.length + 1) * step + strip}px, -12px) scale(${CARD})`;
  });
}
function enterSwitcher() {
  strip = 0;
  root.dataset.switcher = 'yes';
  cards().forEach((w) => {
    clearTimeout(timers.get(w));
    if (w.hidden) {
      w.hidden = false;
      w.classList.add('live');
      w.style.transform = `translateX(-110%) scale(${CARD})`;
      void w.offsetWidth;
      w.classList.remove('live');
    }
  });
  layoutCards();
}
function leaveSwitcher(app: string | null) {
  delete root.dataset.switcher;
  for (const a of running) {
    if (a === app) continue;
    const w = winOf(a)!;
    state.set(a, 'bg');
    poseIcon(w, app ? null : settledBox(iconEl(a)));
    after(w, 420, () => (w.hidden = true));
  }
  if (app) {
    const w = winOf(app)!;
    state.set(app, 'open');
    running = [...running.filter((a) => a !== app), app];
    w.style.zIndex = String(++z);
    poseRest(w);
    enterApp(app, w);
  }
  setHash(app ? `#${app}` : ' ', false);
  sync();
}
windowsEl.addEventListener('pointerdown', (e) => {
  if (!root.dataset.switcher) return;
  const win = (e.target as Element).closest<Win>('.win');
  const start = strip;
  let axis = '';
  const step = device.clientWidth * CARD + 20;
  const max = (running.length - 1) * step;
  drag(e, {
    move: (d) => {
      axis ||= Math.abs(d.dx) > Math.abs(d.dy) ? 'x' : 'y';
      cards().forEach((w) => w.classList.add('live'));
      if (axis === 'x') strip = clamp(start + d.dx, -60, max + 60);
      layoutCards();
      if (axis === 'y' && win) win.style.transform += ` translateY(${Math.min(20, d.dy) / CARD}px)`;
    },
    end: (d) => {
      cards().forEach((w) => w.classList.remove('live'));
      if (!d.moved) return;
      if (axis === 'y' && win && (d.dy < -130 || d.vy < -0.6)) {
        const app = win.dataset.app!;
        win.style.transform += ' translateY(-160%)';
        state.delete(app);
        running = running.filter((a) => a !== app);
        after(win, 350, () => (win.hidden = true));
        if (!running.length) return leaveSwitcher(null);
        sync();
      }
      strip = clamp(Math.round((strip + d.vx * 160) / step) * step, 0, Math.max(0, (running.length - 1) * step));
      layoutCards();
    },
  });
});
windowsEl.addEventListener('click', (e) => {
  if (!root.dataset.switcher) return;
  leaveSwitcher((e.target as Element).closest<Win>('.win')?.dataset.app ?? null);
});

// ── Lock screen ────────────────────────────────
export function setStage(s: 'lock' | 'home') {
  if (root.dataset.stage === s) return;
  closeLayer();
  endJiggle();
  root.dataset.stage = s;
  lock.style.transform = '';
  if (s === 'lock') {
    relock();
    if (root.dataset.switcher) leaveSwitcher(null);
  } else {
    root.dataset.torch = 'no';
    $('#torch').setAttribute('aria-pressed', 'false');
    if (!prefs.hinted) {
      save({ hinted: true });
      const touch = matchMedia('(pointer: coarse)').matches;
      setTimeout(
        () => root.dataset.active === 'yes' || root.dataset.layer || banner('Tip', touch ? 'Swipe down to search. Hold an icon for shortcuts.' : 'Just start typing to search. Right-click an icon for shortcuts.'),
        900,
      );
    }
  }
  sync();
}
lock.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('.cc-round')) return;
  const H = device.clientHeight;
  drag(e, {
    move: (d) => {
      lock.classList.add('live');
      lock.style.transform = `translateY(${d.dy < 0 ? d.dy : d.dy * 0.12}px)`;
    },
    end: (d) => {
      lock.classList.remove('live');
      if (d.moved && (d.dy < -H * 0.22 || d.vy < -0.45)) setStage('home');
      else lock.style.transform = '';
    },
  });
});
lock.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('.notice, #torch, #lock-search')) return;
  setStage('home');
});
$('#torch').addEventListener('click', (e) => {
  const on = root.dataset.torch !== 'yes';
  root.dataset.torch = on ? 'yes' : 'no';
  (e.currentTarget as Element).setAttribute('aria-pressed', String(on));
});
lock.addEventListener('pointermove', (e) => {
  const d = deviceBox();
  $('#torchlight').style.setProperty('--tx', `${e.clientX - d.left}px`);
  $('#torchlight').style.setProperty('--ty', `${e.clientY - d.top}px`);
});
$('#lock-search').addEventListener('click', () => {
  setStage('home');
  openLayer('spotlight');
});

// ── Status bar ─────────────────────────────────
$('#st-left').addEventListener('click', () => setStage('lock'));
$('#st-right').addEventListener('click', () => (root.dataset.layer === 'control' ? closeLayer() : openLayer('control')));
$('#status').addEventListener('pointerdown', (e) => {
  const side = (e.target as Element).closest('button')?.id;
  drag(e, {
    end: (d) => {
      if (d.dy > 30) side === 'st-left' ? setStage('lock') : openLayer('control');
    },
  });
});

// ── Home screen: paging, search swipe ──────────
let pagingTimer = 0;
pages.addEventListener('scroll', () => {
  if (!isPhone()) return;
  const i = Math.round(pages.scrollLeft / pages.clientWidth);
  $$('.pill-dots i').forEach((d, n) => d.classList.toggle('on', n === i));
  $('#search-pill').classList.add('paging');
  clearTimeout(pagingTimer);
  pagingTimer = window.setTimeout(() => $('#search-pill').classList.remove('paging'), 900);
});
const toPage = (i: number) => pages.scrollTo({ left: i * pages.clientWidth, behavior: reduced() ? 'auto' : 'smooth' });
home.addEventListener('pointerdown', (e) => {
  if (home.classList.contains('jiggle')) return;
  const start = pages.scrollLeft;
  const mouse = e.pointerType === 'mouse';
  const canScroll = (e.target as Element).closest('.page')?.classList.contains('tall');
  let axis = '';
  drag(e, {
    move: (d) => {
      axis ||= Math.abs(d.dx) > Math.abs(d.dy) ? 'x' : 'y';
      if (axis === 'x' && mouse && isPhone()) {
        pages.classList.add('dragging');
        pages.scrollLeft = start - d.dx;
      }
    },
    end: (d) => {
      if (axis === 'x' && mouse && isPhone()) {
        const i = Math.round(start / pages.clientWidth);
        toPage(clamp(d.dx < -50 ? i + 1 : d.dx > 50 ? i - 1 : i, 0, 1));
        setTimeout(() => pages.classList.remove('dragging'), 450);
      }
      if (axis === 'y' && d.dy > 55 && !canScroll && !root.dataset.layer && !$('#menu:not([hidden])')) openLayer('spotlight');
    },
  });
});
$('#search-pill').addEventListener('click', () => openLayer('spotlight'));

// ── Outcomes widget ────────────────────────────
const stack = $$('.stack-card');
const stackDots = $$('.stack-dots i');
let shown = 0;
function showCard(n: number) {
  const prev = shown;
  shown = n % stack.length;
  stack.forEach((c, i) => {
    c.classList.toggle('on', i === shown);
    c.classList.toggle('past', i === prev && prev !== shown);
    c.style.visibility = i === shown || i === prev ? '' : 'hidden';
    c.tabIndex = i === shown ? 0 : -1;
    c.inert = i !== shown;
  });
  stackDots.forEach((d, i) => d.classList.toggle('on', i === shown));
}
showCard(0);
setInterval(() => {
  const w = $('.w-stack');
  if (document.hidden || reduced() || root.dataset.active === 'yes' || w.matches(':hover, :focus-within') || root.dataset.stage === 'lock') return;
  showCard(shown + 1);
}, 4800);

// ── Long-press menu and rearranging ────────────
const menu = $('#menu');
function closeMenu() {
  menu.hidden = true;
}
function openMenu(cell: HTMLElement) {
  const id = cell.dataset.cell!;
  const items: [string, string | (() => void)][] = [['Open', () => openApp(id, { from: cell })]];
  if (links[id]) {
    items.push(['See the outcome', () => openApp(id, { from: cell, pane: 'outcome' })]);
    items.push(['Try the demo', () => openApp(id, { from: cell, pane: 'demo' })]);
    items.push([links[id].label, links[id].url]);
  }
  items.push(['Edit Home Screen', startJiggle]);
  menu.replaceChildren(
    ...items.map(([label, act]) => {
      const el = document.createElement(typeof act === 'string' ? 'a' : 'button');
      el.textContent = label;
      el.setAttribute('role', 'menuitem');
      if (typeof act === 'string') Object.assign(el, { href: act, target: '_blank', rel: 'noopener' });
      el.addEventListener('click', () => {
        closeMenu();
        if (typeof act !== 'string') act();
      });
      return el;
    }),
  );
  menu.hidden = false;
  const b = boxOfEl($('.icon', cell))!;
  const [mw, mh] = [menu.offsetWidth, menu.offsetHeight];
  const below = b.y + b.h + 10 + mh < device.clientHeight - 20;
  menu.style.left = `${clamp(b.x, 12, device.clientWidth - mw - 12)}px`;
  menu.style.top = `${below ? b.y + b.h + 10 : Math.max(50, b.y - mh - 10)}px`;
  menu.style.transformOrigin = below ? '20% 0' : '20% 100%';
  (menu.firstElementChild as HTMLElement).focus({ preventScroll: true });
}
menu.addEventListener('keydown', (e) => {
  const i = [...menu.children].indexOf(document.activeElement!);
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  (menu.children[(i + step + menu.children.length) % menu.children.length] as HTMLElement).focus();
});
addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !(e.target as Element).closest('#menu')) {
    closeMenu();
    if (!(e.target as Element).closest('[data-cell]')) suppressClick = performance.now() + 250;
  }
});

const cells = () => $$('[data-cell]');
function setOrder(order: string[]) {
  const byId = new Map(cells().map((c) => [c.dataset.cell!, c]));
  if (order.length !== byId.size || order.some((o) => !byId.has(o))) return;
  const marks = cells().map((c) => {
    const m = document.createComment('');
    c.replaceWith(m);
    return m;
  });
  marks.forEach((m, i) => m.replaceWith(byId.get(order[i])!));
}
const defaultOrder = cells().map((c) => c.dataset.cell!);
if (prefs.order) setOrder(prefs.order);

function startJiggle() {
  home.classList.add('jiggle');
  $('#jiggle-done').focus({ preventScroll: true });
}
function endJiggle() {
  home.classList.remove('jiggle');
}
$('#jiggle-done').addEventListener('click', endJiggle);

pages.addEventListener('contextmenu', (e) => {
  const cell = (e.target as Element).closest<HTMLElement>('[data-cell]');
  if (!cell) return;
  e.preventDefault();
  if (!home.classList.contains('jiggle') && menu.hidden) openMenu(cell);
});
pages.addEventListener('pointerdown', (e) => {
  const cell = (e.target as Element).closest<HTMLElement>('[data-cell]');
  if (!cell || e.button) return;
  if (home.classList.contains('jiggle')) return liftCell(cell, e);
  if (e.pointerType === 'mouse') return; // right-click covers it
  const t = window.setTimeout(() => {
    openMenu(cell);
    suppressClick = performance.now() + 1500;
    addEventListener('pointerup', () => (suppressClick = performance.now()), { once: true });
  }, 480);
  const stop = () => clearTimeout(t);
  drag(e, { move: stop, end: stop }, 8);
  pages.addEventListener('scroll', stop, { once: true });
});

function liftCell(cell: HTMLElement, e: PointerEvent) {
  const r = cell.getBoundingClientRect();
  const [gx, gy] = [e.clientX - r.left, e.clientY - r.top];
  let busy = 0;
  const follow = (ev: PointerEvent) => {
    cell.style.translate = 'none';
    const b = cell.getBoundingClientRect();
    cell.style.translate = `${ev.clientX - gx - b.left}px ${ev.clientY - gy - b.top}px`;
  };
  drag(e, {
    move: (d) => {
      cell.classList.add('held');
      cell.style.pointerEvents = 'none';
      follow(d.e);
      if (performance.now() < busy) return;
      const over = document.elementFromPoint(d.e.clientX, d.e.clientY)?.closest<HTMLElement>('[data-cell]');
      if (!over || over === cell) return;
      busy = performance.now() + 260;
      const before = new Map(cells().map((c) => [c, c.getBoundingClientRect()]));
      const order = cells().map((c) => c.dataset.cell!);
      const to = order.indexOf(over.dataset.cell!);
      order.splice(order.indexOf(cell.dataset.cell!), 1);
      order.splice(to, 0, cell.dataset.cell!);
      setOrder(order);
      for (const [c, a] of before) {
        if (c === cell) continue;
        const b = c.getBoundingClientRect();
        if (a.left !== b.left || a.top !== b.top)
          c.animate({ translate: [`${a.left - b.left}px ${a.top - b.top}px`, '0px 0px'] }, { duration: reduced() ? 0 : 260, easing: 'ease-out' });
      }
      follow(d.e);
    },
    end: () => {
      cell.classList.remove('held');
      cell.style.pointerEvents = '';
      const from = cell.style.translate;
      cell.style.translate = '';
      if (from) cell.animate({ translate: [from, '0px 0px'] }, { duration: reduced() ? 0 : 220, easing: 'ease-out' });
      save({ order: cells().map((c) => c.dataset.cell!) });
    },
  }, 3);
}

// ── Layers: folder, search, Control Center ─────
let returnFocus: HTMLElement | null = null;
function openLayer(id: 'folder' | 'spotlight' | 'control') {
  if (root.dataset.layer === id) return;
  if (root.dataset.switcher) leaveSwitcher(null);
  closeLayer();
  closeMenu();
  if (!bannerEl.hidden) dropBanner();
  returnFocus = document.activeElement as HTMLElement;
  const el = document.getElementById(id)!;
  el.classList.remove('leaving');
  el.hidden = false;
  root.dataset.layer = id;
  sync();
  if (id === 'spotlight') {
    spotInput.value = '';
    renderResults();
    spotInput.focus();
  } else $<HTMLElement>('button, a', el)?.focus({ preventScroll: true });
}
function closeLayer() {
  const id = root.dataset.layer;
  if (!id) return;
  const el = document.getElementById(id)!;
  delete root.dataset.layer;
  el.classList.add('leaving');
  setTimeout(() => {
    if (root.dataset.layer !== id) el.hidden = true;
  }, 200);
  sync();
  returnFocus?.focus({ preventScroll: true });
}
$$('.layer').forEach((l) =>
  l.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t === l || t.matches('.cc-grid, .folder-box')) closeLayer();
  }),
);

// ── Search ─────────────────────────────────────
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9.&]+/).filter(Boolean);
const prepared = index.map((e) => ({ e, t: words(e.t), s: words(e.s), k: words(e.k ?? ''), b: words(e.b) }));
export function search(q: string, all = true): Entry[] {
  const terms = words(q);
  if (!terms.length) return [];
  return prepared
    .map((p, i) => {
      let score = 0;
      for (const term of terms) {
        const hit = (list: string[], exact: number, start: number) =>
          list.includes(term) ? exact : term.length > 2 && list.some((w) => w.startsWith(term)) ? start : term.length <= 2 && all && list.some((w) => w.startsWith(term)) ? start : 0;
        const best = Math.max(hit(p.t, 12, 9), hit(p.k, 8, 5), hit(p.s, 5, 4), hit(p.b, 3, 2));
        if (!best && all) return { p, score: 0, i };
        score += best;
      }
      return { p, score, i };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.p.e);
}
const spotInput = $<HTMLInputElement>('#spotlight input');
const spotList = $('.spot-results');
let sel = 0;
export function entryLink(e: Entry): HTMLElement {
  const el = document.createElement(e.href ? 'a' : 'button');
  if (e.href) Object.assign(el, { href: e.href, target: '_blank', rel: 'noopener' });
  else el.addEventListener('click', (ev) => (ev.stopPropagation(), openApp(e.app!, { pane: e.pane })));
  const text = document.createElement('span');
  text.className = 'card-text';
  const t = document.createElement('strong');
  t.textContent = e.t;
  const s = document.createElement('small');
  s.textContent = e.s;
  text.append(t, s);
  el.append(icon(e.icon), text);
  return el;
}
function renderResults() {
  const q = spotInput.value.trim();
  const list = q ? search(q).slice(0, 8) : index.filter((e) => links[e.app ?? ''] && !e.pane);
  sel = 0;
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'spot-none';
    li.textContent = `Nothing here about “${q}”. Try “security”, “payments” or “offline”.`;
    return spotList.replaceChildren(li);
  }
  spotList.replaceChildren(
    ...list.map((e) => {
      const li = document.createElement('li');
      li.append(entryLink(e));
      return li;
    }),
  );
  mark();
}
const mark = () => $$('li > *', spotList).forEach((el, i) => el.classList.toggle('sel', i === sel));
spotInput.addEventListener('input', renderResults);
spotInput.addEventListener('keydown', (e) => {
  const items = $$('li > *', spotList);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    sel = clamp(sel + (e.key === 'ArrowDown' ? 1 : -1), 0, items.length - 1);
    mark();
    items[sel]?.scrollIntoView({ block: 'nearest' });
  }
  if (e.key === 'Enter') items[sel]?.click();
});

// ── Banner ─────────────────────────────────────
const bannerEl = $('#banner');
let bannerTimer = 0;
let bannerApp = '';
export function banner(title: string, text: string, app = '') {
  if ($('[data-cc="dnd"]').getAttribute('aria-pressed') === 'true') return;
  bannerApp = app;
  $('strong', bannerEl).textContent = title;
  $('.banner-text', bannerEl).textContent = text;
  $('.banner-ic', bannerEl).replaceChildren(...(app ? [icon(app)] : []));
  $('#live').textContent = `${title}. ${text}`;
  bannerEl.classList.remove('leaving');
  bannerEl.hidden = true;
  void bannerEl.offsetWidth;
  bannerEl.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(dropBanner, 5200);
}
function dropBanner() {
  clearTimeout(bannerTimer);
  bannerEl.classList.add('leaving');
  bannerTimer = window.setTimeout(() => (bannerEl.hidden = true), 350);
}
bannerEl.addEventListener('click', () => {
  dropBanner();
  if (bannerApp) openApp(bannerApp);
});
bannerEl.addEventListener('pointerdown', (e) => drag(e, { end: (d) => d.dy < -12 && dropBanner() }));

// ── Control Center and Settings ────────────────
function setForm(form: string) {
  for (const a of [...running]) {
    const w = winOf(a)!;
    clearTimeout(timers.get(w));
    w.hidden = true;
    w.classList.remove('max', 'as-icon', 'live');
    w.removeAttribute('style');
    w.style.setProperty('--accent', w.dataset.accent!);
  }
  $$('.lifting').forEach((l) => l.classList.remove('lifting'));
  delete root.dataset.switcher;
  running = [];
  state.clear();
  root.dataset.form = form;
  pages.scrollLeft = 0;
  setHash(' ', false);
  measure();
  sync();
}
$$('[data-cc]').forEach((b) =>
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    switch (b.dataset.cc) {
      case 'airplane':
        b.setAttribute('aria-pressed', String(on));
        root.dataset.airplane = on ? 'yes' : 'no';
        if (on) banner('Nearby still works', 'It connects phones directly, no internet required.', 'nearby');
        break;
      case 'dnd':
        b.setAttribute('aria-pressed', String(on));
        break;
      case 'dark':
        prefs.scheme = on ? 'dark' : 'light';
        applyScheme();
        save({});
        break;
      case 'wallpaper':
        setWallpaper(wallpaperIds[(wallpaperIds.indexOf(root.dataset.wallpaper!) + 1) % wallpaperIds.length]);
        break;
      case 'form':
        closeLayer();
        setForm(isPhone() ? 'pad' : 'phone');
        save({ form: root.dataset.form });
        break;
      case 'lock':
        setStage('lock');
    }
  }),
);
$('[data-cc-bright]').addEventListener('input', (e) => {
  const i = e.target as HTMLInputElement;
  $('#dim').style.opacity = String((100 - +i.value) / 100);
  fillSlider(i);
});
fillSlider($('[data-cc-bright]'));
$$<HTMLInputElement>('[data-set-text]').forEach((i) =>
  i.addEventListener('input', () => {
    root.style.setProperty('--ts', i.value);
    save({ text: i.value });
  }),
);
$$('[data-set-wp]').forEach((b) => b.addEventListener('click', () => setWallpaper(b.dataset.setWp!)));
$$('[data-set-scheme]').forEach((b) =>
  b.addEventListener('click', () => {
    prefs.scheme = b.dataset.setScheme;
    applyScheme();
    save({});
  }),
);
$$('[data-set-form]').forEach((b) =>
  b.addEventListener('click', () => {
    if (root.dataset.form === b.dataset.setForm) return;
    setForm(b.dataset.setForm!);
    save({ form: b.dataset.setForm });
    openApp('settings');
  }),
);
$('[data-set-motion]').addEventListener('change', (e) => {
  root.dataset.motion = (e.target as HTMLInputElement).checked ? 'reduced' : 'full';
  save({ motion: root.dataset.motion });
});
$('[data-set-jailbreak]').addEventListener('change', (e) => {
  root.dataset.jailbreak = (e.target as HTMLInputElement).checked ? 'yes' : 'no';
});
$('[data-reset]').addEventListener('click', () => {
  prefs = { hinted: true };
  try {
    localStorage.removeItem('ios');
  } catch {}
  setOrder(defaultOrder);
  root.style.removeProperty('--ts');
  root.dataset.wallpaper = 'carpati';
  root.dataset.motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
  applyScheme();
  syncSettings();
  banner('Settings', 'Everything is back to how it was.', 'settings');
});

// ── Opening apps from anywhere ─────────────────
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-open]');
  if (!b || home.classList.contains('jiggle')) return;
  openApp(b.dataset.open!, { pane: b.dataset.pane, from: b });
});

// ── Keyboard ───────────────────────────────────
addEventListener('keydown', (e) => {
  const typing = (e.target as Element).matches?.('input, textarea');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (root.dataset.stage === 'lock') setStage('home');
    return openLayer('spotlight');
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (root.dataset.stage === 'lock') {
    if (['Tab', 'Shift'].includes(e.key) || ((e.target as Element).closest?.('#lock button, #status button') && ['Enter', ' '].includes(e.key))) return;
    e.preventDefault();
    return setStage('home');
  }
  if (e.key === 'Escape') {
    if (!menu.hidden) return closeMenu();
    if (root.dataset.layer) return closeLayer();
    if (home.classList.contains('jiggle')) return endJiggle();
    if (root.dataset.switcher) return leaveSwitcher(null);
    const f = front();
    if (f) hideApp(f);
    return;
  }
  if (typing || root.dataset.active === 'yes' || root.dataset.layer || !menu.hidden || home.classList.contains('jiggle')) return;
  if (isPhone() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return toPage(e.key === 'ArrowRight' ? 1 : 0);
  if (/^[\p{L}\d]$/u.test(e.key)) openLayer('spotlight');
});

// ── Address bar ────────────────────────────────
export function setHash(h: string, push: boolean) {
  const url = h.trim() ? h : location.pathname;
  if (h.trim() ? location.hash === h : !location.hash) return;
  history[push ? 'pushState' : 'replaceState'](null, '', url);
}
function route() {
  const [app, pane] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (app && winOf(app)) {
    openApp(app, { pane, push: false });
    // Back from a note to the list.
    const split = $('[data-split]', winOf(app)!);
    if (split && !pane) split.dataset.view = 'list';
  } else if (isPhone()) goHome();
  else if (front()) hideApp(front()!);
}
addEventListener('popstate', route);

// ── Clock ──────────────────────────────────────
const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const fmtDate = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtBuc = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: 'numeric', minute: 'numeric', second: 'numeric' });
function tick() {
  const now = new Date();
  const time = fmtTime.formatToParts(now).filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  $$('[data-time]').forEach((el) => el.textContent !== time && (el.textContent = time));
  const date = fmtDate.format(now);
  $$('[data-date]').forEach((el) => el.textContent !== date && (el.textContent = date));
  const [h, m, s] = fmtBuc.format(now).split(':').map(Number);
  $('#hand-h').style.transform = `rotate(${(h % 12) * 30 + m / 2}deg)`;
  $('#hand-m').style.transform = `rotate(${m * 6 + s / 10}deg)`;
  $('#hand-s').style.transform = `rotate(${s * 6}deg)`;
}
tick();
setInterval(tick, 1000);

// ── Size changes ───────────────────────────────
function measure() {
  $$('.page').forEach((p) => p.classList.toggle('tall', p.scrollHeight > p.clientHeight + 4));
}
addEventListener('resize', () => {
  const small = Math.min(innerWidth, innerHeight) < 600 || innerWidth < 760;
  const real = small ? 'yes' : 'no';
  if (root.dataset.real !== real) {
    root.dataset.real = real;
    const form = small ? 'phone' : (prefs.form ?? 'pad');
    if (form !== root.dataset.form) setForm(form);
  }
  if (!isPhone())
    for (const a of running) {
      const w = winOf(a)!;
      if (w.classList.contains('max') || w.hidden) continue;
      w.style.width = `${Math.min(w.offsetWidth, device.clientWidth - 24)}px`;
      w.style.height = `${Math.min(w.offsetHeight, device.clientHeight - 60)}px`;
      w.style.left = `${clamp(w.offsetLeft, 0, Math.max(0, device.clientWidth - w.offsetWidth))}px`;
      w.style.top = `${clamp(w.offsetTop, 30, Math.max(30, device.clientHeight - w.offsetHeight))}px`;
    }
  measure();
  syncSettings();
});

// ── Start ──────────────────────────────────────
startApps();
syncSettings();
measure();
sync();
if (location.hash.length > 1) route();
