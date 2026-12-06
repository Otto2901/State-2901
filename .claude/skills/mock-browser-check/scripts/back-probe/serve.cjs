// Tiny static server for the back-skip experiment: http://localhost:8765/
const http = require('http'), fs = require('fs'), path = require('path');
http.createServer((req, res) => {
  const f = path.join(__dirname, (req.url.split('?')[0].split('#')[0] || '/').replace(/^\/$/, '/start.html'));
  if(!f.startsWith(__dirname) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
}).listen(8765, '127.0.0.1', () => console.log('serving on 8765'));
