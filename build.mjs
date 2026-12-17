import { readFile, mkdir, writeFile } from 'node:fs/promises';

const [html, css, model, app] = await Promise.all(
  ['index.html', 'styles.css', 'model.js', 'app.js']
    .map(name => readFile(new URL(name, import.meta.url), 'utf8')),
);
const script = model.replace(/^export /gm, '') + '\n' + app.replace(/^import .*?;\r?\n/, '');
const standalone = html
  .replace('<link rel="stylesheet" href="/styles.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="/app.js"></script>', () => `<script type="module">\n${script}</script>`);
const output = new URL('./dist/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('tochka.html', output), standalone);
