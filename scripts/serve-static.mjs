// A tiny static file server for end-to-end tests: no dependencies, read-only, localhost only.
// Usage: node scripts/serve-static.mjs <port> <name>=<folder> [...]   serves <folder> at /<name>/
// (No leading slash in the arguments: Git Bash would rewrite it into a Windows path.)
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const [port, ...mounts] = process.argv.slice(2);
const routes = mounts.map((mount) => {
  const [name, folder] = mount.split('=');
  return { prefix: `/${name}/`, folder: resolve(folder) };
});

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  const route = routes.find(({ prefix }) => path.startsWith(prefix));
  if (route) {
    const file = normalize(join(route.folder, path.slice(route.prefix.length)));
    if (file.startsWith(route.folder + sep)) {
      try {
        if (statSync(file).isFile()) {
          response.writeHead(200, {
            'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
            'Cache-Control': 'no-store',
          });
          createReadStream(file).pipe(response);
          return;
        }
      } catch {
        // Falls through to 404.
      }
    }
  }
  response.writeHead(404, { 'Content-Type': 'text/plain' });
  response.end('Not found');
}).listen(Number(port), '127.0.0.1');
