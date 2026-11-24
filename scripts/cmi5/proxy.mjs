// One address for ADL's cmi5 player and Content Test Suite (stage 4D), as ADL's own setup puts
// both behind one web server: a course served by the player then reports to the suite on the
// same origin, which browsers allow. Node's own http only, no dependency.
//
//   node scripts/cmi5/proxy.mjs [port]     (63390 by default)
//
// /cmi5/player/… goes to the player (which serves under that root in this setup); everything
// else goes to the test suite, with the Host header kept so the suite builds its launch
// addresses on this one.
import { createServer, request as httpRequest } from 'node:http';

const port = Number(process.argv[2] ?? 63390);
/** "host:port" of each, from the environment (inside Docker, by service name). */
const upstream = (value, fallback) => {
  const [host, number] = (value ?? fallback).split(':');
  return { host, port: Number(number) };
};
const PLAYER = upstream(process.env.HAOUA_PROXY_PLAYER, '127.0.0.1:63398');
const SUITE = upstream(process.env.HAOUA_PROXY_SUITE, '127.0.0.1:63399');
const LISTEN = process.env.HAOUA_PROXY_LISTEN ?? '127.0.0.1';

createServer((incoming, outgoing) => {
  const target = incoming.url?.startsWith('/cmi5/player') ? PLAYER : SUITE;
  const request = httpRequest(
    { ...target, path: incoming.url, method: incoming.method, headers: incoming.headers },
    (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    },
  );
  request.on('error', (error) => {
    outgoing.writeHead(502, { 'Content-Type': 'text/plain' });
    outgoing.end(`Proxy: ${error.message}`);
  });
  incoming.pipe(request);
}).listen(port, LISTEN, () => {
  console.log(`cmi5 proxy on http://localhost:${port}`);
});
