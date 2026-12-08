// Checks design/tokens.json: WCAG AA 4.5:1 for text pairs, 3:1 for icons and input borders.
// Also checks that globals.css (web) and theme.ts (mobile) carry every token value.
// Run: npm run check:contrast
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tokens = JSON.parse(fs.readFileSync(path.join(root, 'design', 'tokens.json'), 'utf8'));

function parse(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(value.replace(/\s/g, ''));
  if (rgba) return { r: +rgba[1], g: +rgba[2], b: +rgba[3], a: +rgba[4] };
  throw new Error(`Unsupported colour: ${value}`);
}

function over(fg, bg) {
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
}

function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const failures = [];
let checked = 0;

function resolve(mode, name, base) {
  const colour = parse(tokens[mode][name]);
  // A translucent colour is judged as it renders: composed over the canvas it sits on.
  return colour.a < 1 ? over(colour, base) : colour;
}

function run(mode, list, min, kind) {
  const canvas = parse(tokens[mode].bg);
  for (const [fgName, bgName] of list) {
    const bg = resolve(mode, bgName, canvas);
    const fg = over(resolve(mode, fgName, canvas), bg);
    const got = ratio(fg, bg);
    checked += 1;
    const ok = got >= min;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${mode.padEnd(5)} ${kind.padEnd(8)} ${fgName} on ${bgName}: ${got.toFixed(2)} (need ${min})`);
    if (!ok) failures.push(`${mode} ${fgName} on ${bgName}: ${got.toFixed(2)} < ${min}`);
  }
}

for (const mode of ['dark', 'light']) {
  run(mode, tokens.pairs.text, 4.5, 'text');
  run(mode, tokens.pairs[`${mode}Only`], 4.5, 'text');
  run(mode, tokens.pairs.nonText, 3, 'non-text');
}

// Both copies of the palette must carry every value (CSS keeps hex and rgba as written).
const copies = [
  ['web', path.join(root, 'frontend', 'src', 'app', 'globals.css')],
  ['mobile', path.join(root, 'mobile', 'src', 'constants', 'theme.ts')],
];
for (const [label, file] of copies) {
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8').toLowerCase().replace(/\s/g, '');
  for (const mode of ['dark', 'light']) {
    for (const [name, value] of Object.entries(tokens[mode])) {
      checked += 1;
      if (!text.includes(value.toLowerCase().replace(/\s/g, ''))) {
        failures.push(`${label}: ${mode} ${name} ${value} not found in ${path.relative(root, file)}`);
      }
    }
  }
}

console.log(`\n${checked} checks, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
