// What the individual apps do once they are open.
import type { Entry } from './registry';
import { banner, entryLink, openApp, search, setHash } from './shell';

const root = document.documentElement;
const $ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, el: ParentNode = document) => [...el.querySelectorAll(s)] as T[];
const reduced = () => root.dataset.motion === 'reduced';
const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 60) : ms));

export function showPane(win: HTMLElement, pane: string) {
  const target = $(`.app-body [data-pane="${CSS.escape(pane)}"]:not(button)`, win);
  if (!target) return;
  $$('[data-pane]:not(button)', target.parentElement!).forEach((p) => (p.hidden = p !== target));
  $$('[data-tab]', win).forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === pane)));
  $$('[data-goto]', win).forEach((t) => t.setAttribute('aria-current', String(t.dataset.goto === pane)));
  const split = $('[data-split]', win);
  if (split) split.dataset.view = 'detail';
}

export function enterApp(app: string, win: HTMLElement) {
  if (app === 'security') vault();
  if (app === 'browser') {
    const f = $<HTMLIFrameElement>('iframe', win);
    if (!f.src) f.src = f.dataset.src!;
  }
  if (app === 'messages') greet();
  if (app === 'experience' && !$('.note:not([hidden])', win)) {
    // Side by side on wide windows, so start with something to read.
    const first = $<HTMLElement>('[data-goto]', win).dataset.goto!;
    showPane(win, first);
    $('[data-split]', win).dataset.view = 'list';
  }
}

export function startApps() {
  tabs();
  signing();
  booking();
  filters();
  mesh();
  wallet();
  messages();
  mail();
  browser();
  game();
  $('[data-unlock]').addEventListener('click', scan);
  $('[data-unjailbreak]').addEventListener('click', () => {
    $<HTMLInputElement>('[data-set-jailbreak]').checked = false;
    root.dataset.jailbreak = 'no';
    banner('Security', 'Device restored.', 'security');
    vault();
  });
}

function tabs() {
  $$('[data-tab], [data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      const win = b.closest<HTMLElement>('.win')!;
      const pane = b.dataset.tab ?? b.dataset.goto!;
      showPane(win, pane);
      setHash(`#${win.dataset.app}/${pane}`, !!b.dataset.goto);
    }),
  );
  $$('[data-back]').forEach((b) =>
    b.addEventListener('click', () => {
      b.closest<HTMLElement>('[data-split]')!.dataset.view = 'list';
      setHash(`#${b.closest<HTMLElement>('.win')!.dataset.app}`, false);
    }),
  );
  $$('[role="tablist"]').forEach((list) =>
    list.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const all = $$('[role="tab"]', list);
      const next = all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length];
      next.focus();
      next.click();
    }),
  );
}

// ── Security: Face ID, and what a jailbreak does ──
let scanning = false;
const vaultEl = $('.vault');
export function relock() {
  vaultEl.dataset.locked = 'yes';
}
function vault() {
  const broken = root.dataset.jailbreak === 'yes';
  $('.vault-alarm').hidden = !broken;
  if (broken) relock();
  else if (vaultEl.dataset.locked === 'yes') setTimeout(scan, reduced() ? 0 : 450);
}
async function scan() {
  if (scanning || root.dataset.jailbreak === 'yes' || vaultEl.dataset.locked === 'no') return;
  scanning = true;
  const island = $('#island');
  island.classList.add('scan');
  await wait(1050);
  island.classList.add('ok');
  await wait(480);
  vaultEl.dataset.locked = 'no';
  island.classList.remove('scan');
  await wait(400);
  island.classList.remove('ok');
  scanning = false;
}

// ── cursuri.ici.ro: sign on screen ─────────────
function signing() {
  const demo = $('[data-demo="sign"]');
  const pad = $<HTMLCanvasElement>('canvas', demo);
  const done = $<HTMLButtonElement>('[data-sign-done]', demo);
  const note = $('[role="status"]', demo);
  const ctx = pad.getContext('2d')!;
  let ink = 0;
  const reset = () => {
    const r = devicePixelRatio || 1;
    pad.width = pad.clientWidth * r;
    pad.height = pad.clientHeight * r;
    ctx.scale(r, r);
    Object.assign(ctx, { lineWidth: 2.6, lineCap: 'round', lineJoin: 'round', strokeStyle: '#17324f' });
    ink = 0;
    done.disabled = true;
    demo.classList.remove('signed');
  };
  pad.addEventListener('pointerdown', (e) => {
    if (!ink) reset();
    pad.setPointerCapture(e.pointerId);
    let last = [e.offsetX, e.offsetY];
    let mid = last;
    const move = (ev: PointerEvent) => {
      const p = [ev.offsetX, ev.offsetY];
      const m = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
      ctx.beginPath();
      ctx.moveTo(mid[0], mid[1]);
      ctx.quadraticCurveTo(last[0], last[1], m[0], m[1]);
      ctx.stroke();
      ink += Math.hypot(p[0] - last[0], p[1] - last[1]);
      last = p;
      mid = m;
      done.disabled = ink < 60;
    };
    pad.addEventListener('pointermove', move);
    const up = () => pad.removeEventListener('pointermove', move);
    pad.addEventListener('pointerup', up, { once: true });
    pad.addEventListener('pointercancel', up, { once: true });
  });
  done.addEventListener('click', () => {
    demo.classList.add('signed');
    done.disabled = true;
    note.textContent = 'Signed, no paper involved. Your signature stays in this page.';
  });
  $('[data-sign-clear]', demo).addEventListener('click', () => {
    reset();
    note.textContent = 'Your signature stays in this page.';
  });
}

// ── WeCare: two people, one slot ───────────────
function booking() {
  const demo = $('[data-demo="booking"]');
  const row = (who: string) => $(`[data-racer="${who}"]`, demo);
  const set = (who: string, text: string, cls = '') => {
    row(who).classList.remove('won', 'lost');
    if (cls) row(who).classList.add(cls);
    $('.race-state', row(who)).textContent = text;
  };
  let run = 0;
  $$('[data-slot]', demo).forEach((b) =>
    b.addEventListener('click', async () => {
      const me = ++run;
      const t = b.dataset.slot!;
      $$('[data-slot]', demo).forEach((x) => x.classList.toggle('taken', x === b));
      set('you', `Booking ${t}…`);
      set('other', `Booking ${t}…`);
      await wait(850);
      if (me !== run) return;
      // Either side may get there first; never both.
      const youWin = Math.random() < 0.6;
      set('you', youWin ? `${t} confirmed` : `${t} just went`, youWin ? 'won' : 'lost');
      set('other', youWin ? `${t} refused` : `${t} confirmed`, youWin ? 'lost' : 'won');
    }),
  );
}

// ── AI Filter ──────────────────────────────────
function filters() {
  const demo = $('[data-demo="filter"]');
  const photo = $('.photo', demo);
  let run = 0;
  $$('button[data-look]', demo).forEach((b) =>
    b.addEventListener('click', async () => {
      const me = ++run;
      $$('button[data-look]', demo).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (b.dataset.look !== 'none') {
        photo.classList.add('busy');
        await wait(1000);
        if (me !== run) return;
      }
      photo.dataset.look = b.dataset.look;
      photo.classList.remove('busy');
    }),
  );
}

// ── Nearby ─────────────────────────────────────
function mesh() {
  const demo = $('[data-demo="mesh"]');
  const list = (s: string) => $(`[data-side="${s}"] ul`, demo);
  const hop = $('.hop', demo);
  const replies = ['Got it, two rows back!', 'No signal here either', 'Want to play a game?', 'See you at baggage claim'];
  let n = 0;
  const add = (side: string, text: string, me: boolean) => {
    const li = document.createElement('li');
    li.textContent = text;
    if (me) li.className = 'me';
    list(side).append(li);
    while (list(side).children.length > 5) list(side).firstElementChild!.remove();
  };
  const send = async (from: string, to: string, text: string) => {
    add(from, text, true);
    hop.classList.toggle('rev', from === 'b');
    hop.classList.remove('go');
    void hop.offsetWidth;
    hop.classList.add('go');
    await wait(480);
    add(to, text, false);
  };
  $('form', demo).addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>('input', demo);
    const text = input.value.trim() || 'Hello from 12A';
    input.value = '';
    await send('a', 'b', text);
    await wait(1100);
    await send('b', 'a', replies[n++ % replies.length]);
  });
}

// ── Wallet ─────────────────────────────────────
function wallet() {
  $$('[data-passes] .pass').forEach((p) =>
    p.addEventListener('click', () => {
      const li = p.parentElement!;
      const up = !li.classList.contains('up');
      $$('[data-passes] li').forEach((x) => {
        x.classList.toggle('up', x === li && up);
        x.firstElementChild!.setAttribute('aria-expanded', String(x === li && up));
      });
    }),
  );
}

// ── Messages: answers come from the search index ──
const log = $('.chat-log');
let greeted = false;
const entries: Entry[] = JSON.parse($('#index').textContent!);
const find = (t: string) => entries.find((e) => e.t === t)!;
const caseEntries = entries.filter((e) => e.k?.includes('case study'));

function bubble(text: string, me = false) {
  const li = document.createElement('li');
  li.textContent = text;
  if (me) li.className = 'me';
  log.append(li);
  log.scrollTo({ top: log.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' });
}
function linkBubble(e: Entry) {
  const li = document.createElement('li');
  li.className = 'link';
  li.append(entryLink(e));
  log.append(li);
  log.scrollTo({ top: log.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' });
}
async function typing(ms: number) {
  const li = document.createElement('li');
  li.className = 'typing';
  li.setAttribute('aria-hidden', 'true');
  li.append(...[0, 1, 2].map(() => document.createElement('i')));
  log.append(li);
  log.scrollTo({ top: log.scrollHeight });
  await wait(ms);
  li.remove();
}
async function greet() {
  if (greeted) return;
  greeted = true;
  await wait(500);
  await typing(800);
  bubble('Hi! Tap a question or type your own. These answers are automatic and come from what’s on this site.');
}
function clip(s: string, n = 290) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const stop = cut.lastIndexOf('. ');
  return stop > 60 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}
const stop = new Set('a an and are about any at can could did do does for from have how i in is it know me my of on or tell that the this to was what whats when where which who why with you your much ever'.split(' '));
function answer(q: string): { text: string; links: Entry[] } {
  const about = entries[0];
  const canned: [RegExp, () => { text: string; links: Entry[] }][] = [
    [/^(hi|hey|hello|salut|buna|bună)\b/i, () => ({ text: 'Hello! What would you like to know?', links: [] })],
    [/what do you do|who are you|about (you|paul)/i, () => ({ text: about.b, links: [about] })],
    [/how do you (work|build)|process/i, () => ({ text: find('Process').b, links: [find('Process')] })],
    [/security (background|experience|work)|do you do security/i, () => {
      const s = entries.filter((e) => e.app === 'security');
      return { text: `In short: ${s.map((e, i) => (i ? e.t[0].toLowerCase() + e.t.slice(1) : e.t)).join('; ')}.`, links: [s[0]] };
    }],
    [/what have you (built|made)|projects|portfolio/i, () => ({ text: 'Four to start with:', links: caseEntries })],
    [/reach|contact|hire|email|talk|available/i, () => ({ text: `Email is best: ${find('Email').s}.`, links: [find('Email'), find('WhatsApp')] })],
  ];
  for (const [re, fn] of canned) if (re.test(q)) return fn();
  const terms = q.toLowerCase().split(/[^\p{L}\d.&]+/u).filter((w) => w && !stop.has(w));
  const hit = terms.length ? search(terms.join(' '), false)[0] : undefined;
  if (hit) return { text: clip(hit.b), links: [hit] };
  return { text: 'I can only answer from what’s on this site, and that isn’t. An email will get you a real answer.', links: [find('Email')] };
}
async function ask(q: string) {
  bubble(q, true);
  const { text, links } = answer(q);
  await wait(350);
  await typing(Math.min(1500, 500 + text.length * 4));
  bubble(text);
  for (const l of links) {
    await wait(160);
    linkBubble(l);
  }
}
function messages() {
  $$('[data-ask]').forEach((b) => b.addEventListener('click', () => ask(b.dataset.ask!)));
  const form = $<HTMLFormElement>('.chat-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>('input', form);
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    ask(q);
  });
}

// ── Mail: hands over to the visitor's own mail app ──
function mail() {
  const form = $<HTMLFormElement>('.mail');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const enc = (k: string) => encodeURIComponent(String(data.get(k) ?? ''));
    location.href = `mailto:${form.dataset.mail}?subject=${enc('subject')}&body=${enc('body')}`;
  });
}

// ── Browser ────────────────────────────────────
function browser() {
  const frame = $<HTMLIFrameElement>('.browser iframe');
  const url = $('[data-url]');
  const out = $<HTMLAnchorElement>('[data-browser="out"]');
  let depth = 0;
  frame.addEventListener('load', () => {
    try {
      const path = frame.contentWindow!.location.pathname;
      url.textContent = `paulcristian.ro${path === '/' ? '' : path}`;
      out.href = path;
      depth++;
    } catch {}
  });
  $('[data-browser="reload"]').addEventListener('click', () => frame.contentWindow?.location.reload());
  $('[data-browser="back"]').addEventListener('click', () => {
    if (depth > 1) frame.contentWindow?.location.replace('/');
  });
}

// ── Tic Tac Toe: plays a perfect game ──────────
function game() {
  const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const squares = $$('[data-sq]');
  const status = $('.game-state');
  const score: Record<string, number> = { x: 0, o: 0, d: 0 };
  let board: string[] = [];
  let busy = false;
  let round = 0;
  const winner = (b: string[]) => lines.find(([a, c, d]) => b[a] && b[a] === b[c] && b[a] === b[d]);
  const free = (b: string[]) => b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const value = (b: string[], turn: string, depth: number): number => {
    if (winner(b)) return turn === 'o' ? depth - 10 : 10 - depth;
    const open = free(b);
    if (!open.length) return 0;
    const all = open.map((i) => {
      b[i] = turn;
      const v = value(b, turn === 'o' ? 'x' : 'o', depth + 1);
      b[i] = '';
      return v;
    });
    return turn === 'o' ? Math.max(...all) : Math.min(...all);
  };
  const put = (i: number, who: string) => {
    board[i] = who;
    const s = document.createElement('span');
    s.className = who;
    s.textContent = who === 'x' ? '×' : '○';
    squares[i].replaceChildren(s);
    squares[i].setAttribute('aria-label', `Square ${i + 1}, ${who.toUpperCase()}`);
  };
  const finished = () => {
    const w = winner(board);
    if (!w && free(board).length) return false;
    const who = w ? board[w[0]] : 'd';
    w?.forEach((i) => squares[i].classList.add('win-line'));
    score[who]++;
    $(`[data-score="${who}"]`).textContent = String(score[who]);
    status.textContent = who === 'o' ? 'The computer wins.' : who === 'x' ? 'You win?!' : 'A draw. That’s the best you can get.';
    busy = true;
    return true;
  };
  const start = () => {
    round++;
    board = Array(9).fill('');
    busy = false;
    squares.forEach((s, i) => {
      s.replaceChildren();
      s.classList.remove('win-line');
      s.setAttribute('aria-label', `Square ${i + 1}`);
    });
    status.textContent = 'Your move. You’re X.';
  };
  squares.forEach((s, i) =>
    s.addEventListener('click', async () => {
      if (busy || board[i]) return;
      put(i, 'x');
      if (finished()) return;
      busy = true;
      const r = round;
      status.textContent = 'Thinking…';
      await wait(480);
      if (r !== round) return;
      const moves = free(board).map((m) => {
        board[m] = 'o';
        const v = value(board, 'x', 1);
        board[m] = '';
        return { m, v };
      });
      const best = Math.max(...moves.map((x) => x.v));
      const top = moves.filter((x) => x.v === best);
      put(top[Math.floor(Math.random() * top.length)].m, 'o');
      busy = false;
      if (!finished()) status.textContent = 'Your move.';
    }),
  );
  $('[data-again]').addEventListener('click', start);
  start();
}
