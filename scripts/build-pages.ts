/**
 * Prepares the GitHub Pages site (see .github/workflows/pages.yml): the README becomes the home page, together with the
 * screenshots it shows. Links to other files of the repository point at them on GitHub. Jekyll then renders the site.
 * demo/index.html is a guided tour of the demo company, built from the README's screenshots and their captions.
 *
 *   node scripts/build-pages.ts [output directory, default _site_src]
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, process.argv[2] ?? '_site_src');
const repo = process.env.GITHUB_REPOSITORY || 'charles2ke/titoForce';
const branch = process.env.GITHUB_REF_NAME || 'main';

const readme = readFileSync(join(root, 'README.md'), 'utf8');
const title = /^# (.+)$/m.exec(readme)?.[1]?.trim() ?? 'titoForce';
const tagline = /^\*\*(.+?)\*\*/m.exec(readme)?.[1]?.trim() ?? '';

const body = readme
  // The theme's header shows the title.
  .replace(/^# .+\n+/, '')
  // Links to files of the repository (not images, which are copied, anchors or other sites) open them on GitHub.
  .replace(/(?<!!)\[([^\]]*)\]\((?![a-z][a-z0-9+.-]*:|#|\/)([^)\s]+)\)/gi, (_m, text: string, path: string) => {
    return `[${text}](https://github.com/${repo}/blob/${branch}/${path.replace(/^\.\//, '')})`;
  });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const yaml = (s: string) => JSON.stringify(s);
writeFileSync(
  join(out, '_config.yml'),
  [
    `title: ${yaml(title)}`,
    `description: ${yaml(tagline)}`,
    'theme: jekyll-theme-cayman',
    'markdown: kramdown',
    'kramdown:',
    '  input: GFM',
    // The README wraps its paragraphs; line breaks inside them are not meant as breaks.
    '  hard_wrap: false',
    '',
  ].join('\n'),
);
// "raw" keeps Liquid away from examples such as {{record.name}}.
writeFileSync(join(out, 'index.md'), `---\nlayout: default\n---\n\n{% raw %}\n${body.trimEnd()}\n{% endraw %}\n`);
const screenshots = join(root, 'docs', 'screenshots');
if (existsSync(screenshots)) cpSync(screenshots, join(out, 'docs', 'screenshots'), { recursive: true });
const steps = demoSteps(readme);
mkdirSync(join(out, 'demo'), { recursive: true });
writeFileSync(join(out, 'demo', 'index.html'), demoPage(title, tagline, steps));
console.log(`Demo tour: ${steps.length} screenshots`);
console.log(`Pages site source written to ${out}`);

interface DemoStep {
  id: string;
  section: string;
  title: string;
  caption: string;
  alt: string;
  src: string;
}

/** The screenshots of the README's "Screenshots" section, in order, with their section, title and caption. */
function demoSteps(markdown: string): DemoStep[] {
  const start = markdown.search(/^## Screenshots\s*$/m);
  if (start < 0) return [];
  const rest = markdown.slice(start).replace(/^## Screenshots\s*$/m, '');
  const end = rest.search(/^## /m);
  const section = end < 0 ? rest : rest.slice(0, end);
  const text = (html: string) =>
    html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  const steps: DemoStep[] = [];
  const ids = new Set<string>();
  for (const part of section.split(/^### /m).slice(1)) {
    const heading = part.slice(0, part.indexOf('\n')).trim();
    for (const cell of part.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)) {
      const html = cell[1]!;
      const img = /<img\b[^>]*>/.exec(html)?.[0];
      const src = img && /\ssrc="([^"]+)"/.exec(img)?.[1];
      if (!img || !src || /^[a-z][a-z0-9+.-]*:/i.test(src)) continue;
      const alt = text(/\salt="([^"]*)"/.exec(img)?.[1] ?? '');
      const bold = /<b>([\s\S]*?)<\/b>/.exec(html)?.[1];
      const title = bold ? text(bold) : alt;
      const caption = text(html.replace(/<a\b[\s\S]*?<\/a>/g, '').replace(/<b>[\s\S]*?<\/b>\s*:?/, (b) => (b.trimEnd().endsWith(':') ? '' : b)));
      const sentence = caption.charAt(0).toUpperCase() + caption.slice(1);
      let id = src.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      for (let n = 2; ids.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
      ids.add(id);
      steps.push({ id, section: heading, title, caption: sentence, alt, src: `../${src.replace(/^\.\//, '')}` });
    }
  }
  return steps;
}

function demoPage(siteTitle: string, tagline: string, steps: DemoStep[]): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Inside <script>, "<" is escaped so no caption can close the element.
  const data = JSON.stringify(steps).replace(/</g, '\\u003c');
  const github = `https://github.com/${repo}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Demo tour · ${esc(siteTitle)}</title>
<meta name="description" content="${esc(tagline)}">
<style>
  :root { color-scheme: light; --accent: #4f46e5; --muted: #64748b; --line: #e2e8f0; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; }
  a { color: var(--accent); }
  header { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; justify-content: space-between; padding: 12px 20px;
    background: linear-gradient(120deg, #4f46e5, #0369a1); color: #fff; }
  header h1 { margin: 0; font-size: 18px; }
  header p { margin: 0; font-size: 13px; opacity: .9; }
  header nav a { color: #fff; margin-left: 14px; font-weight: 600; }
  .layout { display: grid; grid-template-columns: 280px 1fr; min-height: calc(100vh - 64px); }
  aside { border-right: 1px solid var(--line); background: #fff; padding: 12px 0; overflow-y: auto; max-height: calc(100vh - 64px); position: sticky; top: 0; }
  aside h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 14px 16px 4px; }
  aside button { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 5px 16px; font: inherit; font-size: 14px; color: inherit; cursor: pointer; }
  aside button:hover { background: #eef2ff; }
  aside button[aria-current="step"] { background: #e0e7ff; color: #3730a3; font-weight: 600; box-shadow: inset 3px 0 0 var(--accent); }
  main { padding: 20px; min-width: 0; }
  .meta { color: var(--muted); font-size: 13px; }
  main h2 { margin: 2px 0 4px; font-size: 22px; }
  main p.caption { margin: 0 0 14px; max-width: 70ch; }
  figure { margin: 0; }
  figure img { display: block; max-width: 100%; max-height: calc(100vh - 260px); margin: 0 auto; border: 1px solid var(--line); border-radius: 8px;
    background: #fff; box-shadow: 0 4px 16px rgba(15, 23, 42, .08); }
  .controls { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin: 0 0 14px; }
  .controls button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid var(--accent); background: var(--accent); color: #fff; cursor: pointer; }
  .controls button:disabled { opacity: .4; cursor: default; }
  .controls button.secondary { background: #fff; color: var(--accent); }
  .note { margin-top: 18px; font-size: 13px; color: var(--muted); }
  @media (max-width: 760px) {
    .layout { grid-template-columns: 1fr; }
    aside { position: static; max-height: 220px; border-right: 0; border-bottom: 1px solid var(--line); }
  }
</style>
</head>
<body>
<header>
  <div>
    <h1>${esc(siteTitle)} demo tour</h1>
    <p>${esc(tagline)}</p>
  </div>
  <nav><a href="../">Documentation</a><a href="${esc(github)}">GitHub</a></nav>
</header>
<div class="layout">
  <aside aria-label="Screens"></aside>
  <main>
    <noscript><p>The tour needs JavaScript. The <a href="../#screenshots">documentation</a> shows the same screenshots.</p></noscript>
    <div class="controls">
      <button type="button" class="secondary" id="prev">&larr; Previous</button>
      <span class="meta" id="position" aria-live="polite"></span>
      <button type="button" id="next">Next &rarr;</button>
    </div>
    <div class="meta" id="section"></div>
    <h2 id="title"></h2>
    <p class="caption" id="caption"></p>
    <figure><a id="full" target="_blank" rel="noopener"><img id="shot" alt=""></a></figure>
    <p class="note">These are screenshots of the demo company, so nothing here changes data. To use titoForce yourself, follow the
      <a href="../#quick-start">quick start</a>: the demo company loads on first start. Use the arrow keys to move through the tour.</p>
  </main>
</div>
<script>
const steps = ${data};
const $ = (id) => document.getElementById(id);
const aside = document.querySelector('aside');
const buttons = [];
let lastSection = null;
steps.forEach((step, i) => {
  if (step.section !== lastSection) {
    const h = document.createElement('h2');
    h.textContent = lastSection = step.section;
    aside.append(h);
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = step.title;
  b.addEventListener('click', () => go(i));
  aside.append(b);
  buttons.push(b);
});
let current = 0;
function go(i, replace) {
  if (!steps.length) return;
  current = Math.max(0, Math.min(steps.length - 1, i));
  const step = steps[current];
  $('section').textContent = step.section;
  $('title').textContent = step.title;
  $('caption').textContent = step.caption;
  // A new image, so the previous screenshot doesn't stay on screen while this one loads.
  const img = new Image();
  img.id = 'shot';
  img.alt = step.alt;
  img.src = step.src;
  $('shot').replaceWith(img);
  if (steps[current + 1]) new Image().src = steps[current + 1].src;
  $('full').href = step.src;
  $('position').textContent = (current + 1) + ' of ' + steps.length;
  $('prev').disabled = current === 0;
  $('next').disabled = current === steps.length - 1;
  buttons.forEach((b, j) => (j === current ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  const buttonRect = buttons[current].getBoundingClientRect();
  const asideRect = aside.getBoundingClientRect();
  const top = asideRect.top + aside.clientTop;
  const bottom = top + aside.clientHeight;
  if (buttonRect.top < top) aside.scrollTop += buttonRect.top - top;
  else if (buttonRect.bottom > bottom) aside.scrollTop += buttonRect.bottom - bottom;
  document.title = step.title + ' · Demo tour · ' + ${JSON.stringify(siteTitle).replace(/</g, '\\u003c')};
  const hash = '#' + step.id;
  if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState'](null, '', hash);
}
const fromHash = () => Math.max(0, steps.findIndex((s) => '#' + s.id === location.hash));
$('prev').addEventListener('click', () => go(current - 1));
$('next').addEventListener('click', () => go(current + 1));
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowRight') go(current + 1);
  else if (e.key === 'ArrowLeft') go(current - 1);
});
window.addEventListener('popstate', () => go(fromHash(), true));
go(fromHash(), true);
</script>
</body>
</html>
`;
}
