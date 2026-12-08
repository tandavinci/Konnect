// Regression guard for the theme: no static Colors import and no hex colour literals
// under app/ and src/ outside src/constants/theme.ts. Run: npm run check:theme
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allowed = path.join(root, 'src', 'constants', 'theme.ts');
const problems = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name) && full !== allowed) check(full);
  }
}

function check(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const where = `${path.relative(root, file)}:${i + 1}`;
    if (/import\s*\{[^}]*\bColors\b[^}]*\}\s*from\s*['"][^'"]*constants\/theme['"]/.test(line)) problems.push(`${where} imports Colors`);
    if (/#[0-9a-fA-F]{3,8}\b/.test(line.replace(/\/\/.*$/, ''))) problems.push(`${where} has a hex colour: ${line.trim()}`);
  });
}

walk(path.join(root, 'app'));
walk(path.join(root, 'src'));
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} theme problems`);
  process.exit(1);
}
console.log('Theme guard: no Colors imports or hex literals outside src/constants/theme.ts');
