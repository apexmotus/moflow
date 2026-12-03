/**
 * Class selectors in client-ui/src/styles/global.css that no source file names
 * (client portal plan, phase 6 §2.5).
 *
 *   node client-ui/scripts/find-unused-css.mjs          # list unused classes
 *   node client-ui/scripts/find-unused-css.mjs --check  # exit 1 if any
 *
 * A class counts as used when its name appears as a whole word in the code of
 * client-ui/src, packages/ui-kit or index.html (comments stripped; a CSS file
 * naming a class doesn't use it).
 * Names built at runtime (`chip--${x}`) would show up as unused, so a class is
 * also kept when a source file holds a template prefix of it ("chip--${").
 * Classes in KEEP are set by something this scan can't see.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.join(here, '..');
const cssPath = path.join(clientRoot, 'src/styles/global.css');
const roots = [path.join(clientRoot, 'src'), path.join(clientRoot, '../packages/ui-kit'), path.join(clientRoot, 'index.html')];

/** Set outside the React tree, or by a library. */
const KEEP = new Set([]);

function walk(p, out = []) {
  const stat = fs.statSync(p);
  if (stat.isFile()) {
    if (/\.(tsx?|html)$/.test(p)) out.push(p);
    return out;
  }
  for (const name of fs.readdirSync(p)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    walk(path.join(p, name), out);
  }
  return out;
}

const css = fs.readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const classes = new Set();
// Selectors only: the text before each `{` that isn't an @-rule's own body.
for (const m of css.matchAll(/([^{}]+)\{/g)) {
  const selector = m[1].trim();
  if (selector.startsWith('@')) continue;
  for (const c of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(c[1]);
}

const source = walk(roots[0]).concat(walk(roots[1]), walk(roots[2])).map((f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$|<!--[\s\S]*?-->/gm, '')).join('\n');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function used(name) {
  if (KEEP.has(name)) return true;
  if (new RegExp(`(^|[^\\w-])${escape(name)}($|[^\\w-])`).test(source)) return true;
  // A dynamic name: some prefix of it ending in - or -- followed by ${ in source.
  for (let i = name.length - 1; i > 0; i--) {
    if (name[i - 1] === '-' && source.includes(`${name.slice(0, i)}\${`)) return true;
  }
  return false;
}

const unused = [...classes].filter((c) => !used(c)).sort();
for (const c of unused) console.log(c);
console.error(`${classes.size} classes, ${unused.length} unused`);
if (process.argv.includes('--check') && unused.length) process.exit(1);
