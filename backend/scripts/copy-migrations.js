// Copies SQL migrations next to the compiled migrate.js (tsc does not copy non-TS files).
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src', 'database', 'migrations');
const dest = path.join(__dirname, '..', 'dist', 'database', 'migrations');

fs.mkdirSync(dest, { recursive: true });
let count = 0;
for (const file of fs.readdirSync(src)) {
  if (file.endsWith('.sql')) {
    fs.copyFileSync(path.join(src, file), path.join(dest, file));
    count += 1;
  }
}
console.log(`Copied ${count} migration files to ${dest}`);

// The demo showreel clip, so DEMO_MODE=true also works from dist/.
const assets = path.join(__dirname, '..', 'src', 'demo', 'assets');
const assetsDest = path.join(__dirname, '..', 'dist', 'demo', 'assets');
fs.mkdirSync(assetsDest, { recursive: true });
for (const file of fs.readdirSync(assets)) fs.copyFileSync(path.join(assets, file), path.join(assetsDest, file));
