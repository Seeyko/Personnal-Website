// Builds what the Worker serves:
//  - dist/: the static site (same files as the old frontend/Dockerfile) + config.js
//  - dist/__articles/<slug>/<image>: article images
//  - src/generated/articles.json: the blog, rendered by the Go markdown pipeline
// Usage: node scripts/build.mjs   (needs Go; reads ../frontend and ../blog/articles)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const cf = path.resolve(here, '..');
const dist = path.join(cf, 'dist');
const frontend = path.join(root, 'frontend');

const config = {
  API_URL: process.env.API_URL || 'https://api.tomandrieu.com',
  FRONTEND_URL: process.env.FRONTEND_URL || 'https://tomandrieu.com',
  ADMIN_SECRET_PATH: process.env.ADMIN_SECRET_PATH || 'admin-mxq98',
  ENVIRONMENT: process.env.ENVIRONMENT || 'production',
};

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

// Same list as the nginx image used to copy.
const dirs = ['assets', 'css', 'data', 'js', 'themes', 'i18n', 'experiments'];
const files = ['index.html', 'blog.html', 'things.html', 'content.html', 'admin.html', 'favicon.ico'];
for (const d of dirs) fs.cpSync(path.join(frontend, d), path.join(dist, d), { recursive: true });
for (const f of files) if (fs.existsSync(path.join(frontend, f))) fs.copyFileSync(path.join(frontend, f), path.join(dist, f));

let tpl = fs.readFileSync(path.join(frontend, 'config.template.js'), 'utf8');
for (const [k, v] of Object.entries(config)) tpl = tpl.split('${' + k + '}').join(v);
fs.writeFileSync(path.join(dist, 'config.js'), tpl);

// Never ship these in the public assets.
fs.writeFileSync(path.join(dist, '.assetsignore'), ['.assetsignore', '**/.DS_Store', '**/node_modules'].join('\n') + '\n');

execFileSync(
  'go',
  ['run', './cmd/export-articles', '-in', path.join(root, 'blog', 'articles'), '-out', path.join(cf, 'src', 'generated', 'articles.json'), '-assets', path.join(dist, '__articles')],
  { cwd: path.join(root, 'backend'), stdio: 'inherit' },
);

let count = 0;
let size = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else {
      count++;
      const s = fs.statSync(p).size;
      size += s;
      if (s > 25 * 1024 * 1024) throw new Error(`asset over 25 MiB: ${p}`);
    }
  }
};
walk(dist);
console.log(`build: ${count} assets, ${(size / 1024 / 1024).toFixed(1)} MiB in dist/`);
