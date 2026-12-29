// A loopback-only development server with HTTP byte ranges for ThreeRT virtual mesh packs.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
const address = '127.0.0.1';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.csv': 'text/csv; charset=utf-8',
};
export async function staticSite(root) {
  const base = await realpath(root);
  return createServer(async (req, res) => {
    const fail = (status) => {
      res.writeHead(status);
      res.end();
    };
    try {
      if (!['GET', 'HEAD'].includes(req.method)) return fail(405);
      const route = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = resolve(base, '.' + (route === '/' ? '/index.html' : route));
      if (!file.startsWith(base + sep)) return fail(403);
      const target = await realpath(file);
      if (!target.startsWith(base + sep)) return fail(403);
      const info = await stat(target);
      if (!info.isFile()) return fail(404);
      const size = info.size;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache');
      let start = 0,
        end = size - 1;
      if (req.headers.range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (!m || !(m[1] || m[2])) {
          res.setHeader('Content-Range', 'bytes */' + size);
          return fail(416);
        }
        if (m[1]) {
          start = Number(m[1]);
          if (m[2]) end = Math.min(end, Number(m[2]));
        } else start = Math.max(0, size - Number(m[2]));
        if (start > end) {
          res.setHeader('Content-Range', 'bytes */' + size);
          return fail(416);
        }
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
        res.statusCode = 206;
      }
      res.setHeader('Content-Length', end - start + 1);
      if (req.method === 'HEAD' || !size) return res.end();
      const stream = createReadStream(target, { start, end });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (e) {
      fail(e.code === 'ENOENT' ? 404 : 400);
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await staticSite(process.argv[2] || 'web');
  server.listen(Number(process.env.PORT || 4287), address, () =>
    console.log('CoveRT http://' + address + ':' + server.address().port + '/')
  );
}
