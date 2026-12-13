import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Local preview only. Fixed upstream and loopback binding; no arbitrary proxy targets.
const root = fileURLToPath(new URL('../build/web/', import.meta.url));
const types = {'.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.wasm':'application/wasm', '.png':'image/png', '.ico':'image/x-icon', '.css':'text/css', '.ttf':'font/ttf'};
http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    const headers = {...req.headers, host: 'localhost:3000'};
    delete headers.connection;
    const upstream = http.request({hostname:'127.0.0.1', port:3000, path:req.url, method:req.method, headers}, reply => {
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    upstream.setTimeout(20000, () => upstream.destroy());
    upstream.on('error', () => {if (!res.headersSent) res.writeHead(502); res.end('Gateway unavailable');});
    req.pipe(upstream);
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = resolve(root, '.' + pathname);
    if (!file.startsWith(resolve(root) + sep) && file !== resolve(root)) {res.writeHead(403); res.end(); return;}
    try {if (!(await stat(file)).isFile()) file = resolve(root, 'index.html');}
    catch {file = resolve(root, 'index.html');}
    await stat(file);
    res.writeHead(200, {'content-type':types[extname(file)] ?? 'application/octet-stream', 'cache-control':'no-store'});
    createReadStream(file).pipe(res);
  } catch {res.writeHead(404); res.end('Build the Flutter web app first.');}
}).listen(3010, '127.0.0.1', () => console.log('Flutter preview: http://localhost:3010'));
