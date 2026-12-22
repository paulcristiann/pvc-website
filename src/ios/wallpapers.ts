// Wallpapers are generated at build time as layered ridgelines, so there
// are no image files to download. Colours come from CSS variables in ios.css
// (one light and one dark set per wallpaper).

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Midpoint-displacement ridge across the full width. */
function ridge(seed: number, base: number, amp: number, rough: number) {
  const r = rng(seed);
  let pts = [0, (r() - 0.5) * amp, (r() - 0.5) * amp, (r() - 0.5) * amp, 0];
  let a = amp;
  while (pts.length < 200) {
    a *= rough;
    pts = pts.flatMap((p, i) => (i === pts.length - 1 ? [p] : [p, (p + pts[i + 1]) / 2 + (r() - 0.5) * a]));
  }
  const step = 1600 / (pts.length - 1);
  return `M0 1000 ${pts.map((p, i) => `L${(i * step).toFixed(1)} ${(base + p).toFixed(1)}`).join(' ')} L1600 1000Z`;
}

/** Smooth swell for the sea and dune wallpapers. */
function swell(seed: number, base: number, amp: number, waves: number) {
  const r = rng(seed);
  const [p1, p2] = [r() * 6.28, r() * 6.28];
  let d = 'M0 1000';
  for (let x = 0; x <= 1600; x += 20) {
    const t = (x / 1600) * 6.28 * waves;
    d += ` L${x} ${(base + Math.sin(t + p1) * amp + Math.sin(t * 2.3 + p2) * amp * 0.35).toFixed(1)}`;
  }
  return `${d} L1600 1000Z`;
}

/** The foreground peak. Its tip sits at the top of its own viewBox so the
    lock screen can tuck it over the bottom edge of the clock. */
const peakPaths = (() => {
  const r = rng(41);
  const side = (dir: 1 | -1) => {
    const out: string[] = [];
    let [x, y] = [560, 0];
    while (y < 620 && x > -400 && x < 2000) {
      const steep = y < 130 ? 1.05 : 0.62;
      const dx = 10 + r() * 26;
      x += dir * dx;
      y += dx * steep * (0.45 + r() * 1.05);
      out.push(`L${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return { out, x };
  };
  const right = side(1);
  const left = side(-1);
  // The side facing the sun: down a wandering ridge line, back up the right flank.
  const crest: string[] = [];
  let [cx, cy, dir] = [560, 0, -1];
  while (cy < 1400) {
    const dy = 18 + r() * 60;
    cy += dy;
    cx += dir * dy * (0.25 + r() * 0.6);
    dir = -dir;
    crest.push(`L${cx.toFixed(1)} ${cy.toFixed(1)}`);
  }
  const lit = `M560 0 ${right.out.join(' ')} L${right.x.toFixed(1)} 1400 ${crest.reverse().join(' ')}Z`;
  const pts = left.out.reverse().map((p) => p.slice(1));
  return { peak: `M${left.x.toFixed(1)} 1400 L${pts.join(' L')} L560 0 ${right.out.join(' ')} L${right.x.toFixed(1)} 1400Z`, lit };
})();
export const { peak, lit } = peakPaths;

export const stars = (() => {
  const r = rng(7);
  return Array.from({ length: 90 }, () => ({ x: Math.round(r() * 1600), y: Math.round(r() * 520), r: +(0.6 + r() * 1.5).toFixed(1) }));
})();

export type Wallpaper = {
  id: string;
  name: string;
  layers: string[];
  stars?: boolean;
  sun?: { x: number; y: number; r: number };
  peak?: boolean;
};

export const wallpapers: Wallpaper[] = [
  {
    id: 'carpati',
    name: 'Carpați',
    layers: [ridge(11, 400, 190, 0.52), ridge(23, 500, 210, 0.52), ridge(5, 610, 200, 0.5), ridge(38, 730, 170, 0.48)],
    stars: true,
    sun: { x: 1190, y: 350, r: 56 },
    peak: true,
  },
  {
    id: 'marea-neagra',
    name: 'Marea Neagră',
    layers: [swell(3, 560, 5, 3), swell(9, 640, 12, 2.5), swell(14, 740, 20, 2), swell(21, 860, 28, 1.4)],
    stars: true,
    sun: { x: 800, y: 470, r: 120 },
  },
  {
    id: 'delta',
    name: 'Delta',
    layers: [swell(31, 330, 90, 1.1), swell(33, 470, 100, 1.3), swell(36, 620, 90, 1.5), swell(44, 770, 80, 1.2)],
  },
];
