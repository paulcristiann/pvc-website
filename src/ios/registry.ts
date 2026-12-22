// ─────────────────────────────────────────────────────────────
//  /ios/ experiment: which apps exist, where their icons sit and
//  what Search knows. All wording about Paul comes from src/data;
//  nothing here makes a claim of its own.
// ─────────────────────────────────────────────────────────────
import { profile, experience, clientApps, education, certifications, security } from '../data/portfolio';
import { caseStudies, process } from '../data/work';

export type App = {
  id: string;
  name: string;
  title: string;
  accent: string;
  /** Default window size on iPad */
  size: [number, number];
};

const caseMeta: Record<string, { name: string; accent: string }> = {
  'cursuri-ici': { name: 'Cursuri', accent: '#2563c9' },
  wecare: { name: 'WeCare', accent: '#0b8a72' },
  'ai-filter': { name: 'AI Filter', accent: '#c2527a' },
  nearby: { name: 'Nearby', accent: '#0a78f0' },
};

export const caseApps = caseStudies.map((c) => ({
  c,
  app: {
    id: c.slug,
    name: caseMeta[c.slug]?.name ?? c.name,
    title: c.name,
    accent: caseMeta[c.slug]?.accent ?? '#2563c9',
    size: [760, 640] as [number, number],
  } satisfies App,
}));

export const apps: App[] = [
  ...caseApps.map((x) => x.app),
  { id: 'projects', name: 'Projects', title: 'Projects', accent: '#0a6fe8', size: [860, 640] },
  { id: 'about', name: 'About', title: profile.name, accent: '#0a6fe8', size: [460, 660] },
  { id: 'experience', name: 'Experience', title: 'Experience', accent: '#b27700', size: [860, 600] },
  { id: 'security', name: 'Security', title: 'Security', accent: '#16915a', size: [720, 620] },
  { id: 'writing', name: 'Writing', title: 'Writing', accent: '#c65a11', size: [820, 620] },
  { id: 'credentials', name: 'Wallet', title: 'Wallet', accent: '#0a6fe8', size: [440, 640] },
  { id: 'messages', name: 'Messages', title: 'Messages', accent: '#0a78f0', size: [460, 640] },
  { id: 'mail', name: 'Mail', title: 'New Message', accent: '#0a6fe8', size: [600, 520] },
  { id: 'browser', name: 'Browser', title: 'paulcristian.ro', accent: '#0a6fe8', size: [980, 660] },
  { id: 'tictactoe', name: 'Tic Tac Toe', title: 'Tic Tac Toe', accent: '#d6455d', size: [420, 620] },
  { id: 'settings', name: 'Settings', title: 'Settings', accent: '#0a6fe8', size: [520, 660] },
];

export const appById = (id: string) => apps.find((a) => a.id === id)!;

export const pageOne = ['cursuri-ici', 'wecare', 'ai-filter', 'nearby', 'experience', 'security', 'writing', 'credentials'];
export const pageTwo = ['clients', 'browser', 'tictactoe', 'settings'];
export const dock = ['about', 'messages', 'mail', 'projects'];

export const publications = experience.flatMap((job) => job.publications ?? []);
export const year = (venue: string) => venue.match(/\d{4}/)?.[0] ?? '';
export const venueName = (venue: string) => venue.replace(/\s*·\s*\d{4}$/, '');

const slugify = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const jobs = experience.map((job) => {
  const company = job.company
    .replace('National Institute for Research & Development in Informatics (ICI)', 'ICI Bucharest')
    .replace(' · client platforms', '');
  return { ...job, short: company, id: slugify(company) };
});

export const clients = clientApps.map((a) => ({ ...a, label: a.name === 'M&S' ? 'Marks & Spencer' : a.name }));

export type Entry = {
  /** title */ t: string;
  /** subtitle */ s: string;
  /** body, searched and used for Messages replies */ b: string;
  /** hidden keywords: the visible site deliberately shows no tech stacks */ k?: string;
  app?: string;
  pane?: string;
  href?: string;
  icon: string;
};

export const searchIndex: Entry[] = [
  { t: profile.name, s: profile.role, b: profile.intro.join(' '), k: 'about who bio paul location bucharest toptal profile', app: 'about', icon: 'about' },
  ...caseApps.flatMap(({ c, app }) => [
    { t: app.name, s: c.headline, b: c.pitch, k: `${c.name} ${c.tags.join(' ')} ${c.sector} ${c.kind} project case study`, app: app.id, icon: app.id },
    ...c.howIBuild.map((h) => ({ t: h.title, s: `${app.name} · How it holds up`, b: h.body, app: app.id, pane: 'outcome', icon: app.id })),
    ...c.results.map((r) => ({ t: r.title, s: `${app.name} · Outcome`, b: r.body, app: app.id, pane: 'outcome', icon: app.id })),
  ]),
  ...jobs.map((j) => ({ t: j.short, s: j.role, b: [j.summary, ...j.highlights].join(' '), k: `${j.company} experience job work career`, app: 'experience', pane: j.id, icon: 'experience' })),
  { t: 'Process', s: 'How I work', b: process, k: 'ai workflow tests review release how do you work', app: 'experience', pane: 'process', icon: 'experience' },
  ...security.map((s) => ({ t: s.name, s: s.where, b: s.description, k: 'security pentest hacking owasp masvs', app: 'security', icon: 'security' })),
  ...publications.map((p) => ({ t: p.title, s: p.venue, b: `${p.title}. ${p.venue}.`, k: 'paper article research publication writing', app: 'writing', icon: 'writing' })),
  ...certifications.map((c) => ({ t: c, s: 'Certification', b: `${c}.`, k: 'ceh certificate certified credential', app: 'credentials', icon: 'credentials' })),
  ...education.map((e) => ({ t: `${e.degree}, ${e.field}`, s: e.school, b: `${e.degree} in ${e.field}, ${e.school}.`, k: 'education university school study studied degree', app: 'credentials', icon: 'credentials' })),
  ...clients.map((a) => ({ t: a.label, s: a.descriptor, b: a.descriptor, k: 'client team app', href: a.href, icon: a.name })),
  { t: 'Email', s: profile.email, b: `Write to ${profile.email}.`, k: 'contact hire mail reach available price rate', app: 'mail', icon: 'mail' },
  { t: 'WhatsApp', s: 'Contact', b: 'WhatsApp works too.', k: 'contact phone number call chat', href: `https://wa.me/${profile.whatsappNumber}`, icon: 'messages' },
  ...profile.socials.map((s) => ({ t: s.label, s: 'Profile', b: s.href, k: 'contact social profile', href: s.href, icon: 'about' })),
  { t: 'Browser', s: 'The regular website', b: 'The regular version of this site.', k: 'classic plain website', app: 'browser', icon: 'browser' },
  { t: 'Tic Tac Toe', s: 'Game', b: 'You can’t win.', k: 'game play', app: 'tictactoe', icon: 'tictactoe' },
  { t: 'Settings', s: 'Wallpaper, appearance, text size', b: 'Wallpaper, appearance and text size.', k: 'dark mode light wallpaper jailbreak iphone ipad', app: 'settings', icon: 'settings' },
];
