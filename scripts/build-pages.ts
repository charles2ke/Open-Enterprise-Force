/**
 * Prepares the GitHub Pages site (see .github/workflows/pages.yml): the README becomes the home page, together with the
 * screenshots it shows. Links to other files of the repository point at them on GitHub. Jekyll then renders the site.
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
console.log(`Pages site source written to ${out}`);
