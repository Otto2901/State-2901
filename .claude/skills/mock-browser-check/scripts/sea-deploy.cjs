// SEA Seyir Defteri production deploy to Vercel (team sea-fam1, own CLI config). Reads build env from .env.local,
// never prints the values. Ask the user before every run. usage: node sea-deploy.cjs
const fs = require('fs');
const { spawnSync } = require('child_process');

const PROJ = 'C:/Users/dark/Desktop/AI Workspace/projects/sea-seyir-defteri';
const env = Object.fromEntries(fs.readFileSync(PROJ + '/.env.local', 'utf8')
  .split(/\r?\n/).filter((l) => l.includes('=') && !l.trim().startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const keys = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_VAPID_PUBLIC_KEY'];
for (const k of keys) if (!env[k]) { console.error('missing ' + k); process.exit(1); }

const args = ['vercel', 'deploy', '--prod', '--yes', '--scope', 'sea-fam1', '--cwd', PROJ,
  '--global-config', 'C:/Users/dark/.vercel-sea'];
for (const k of keys) args.push('-b', k + '=' + env[k]);
// shell:true splits on spaces ("AI Workspace"), so quote every argument
const q = (a) => '"' + a.replace(/"/g, '\\"') + '"';
const r = spawnSync('npx', args.map(q), { shell: true, encoding: 'utf8' });
const hide = (s) => keys.reduce((t, k) => t.split(env[k]).join('<' + k + '>'), s || '');
process.stdout.write(hide(r.stdout));
process.stderr.write(hide(r.stderr));
process.exit(r.status ?? 1);
