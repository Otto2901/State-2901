// Static file server for website projects.
// usage: node serve.mjs [rootDir] [--port=3000]
//   rootDir defaults to the current directory. Serves index.html for "/".
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const portArg = process.argv.find(a => a.startsWith('--port='));
const port = portArg ? +portArg.slice(7) : 3000;
const root = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || '.');

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404 ' + p); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log(`port ${port} already in use, server probably running`); process.exit(0); }
  throw e;
}).listen(port, () => console.log(`serving ${root} at http://localhost:${port}`));
