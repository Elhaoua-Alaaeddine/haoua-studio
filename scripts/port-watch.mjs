// Which processes hold the most TCP and UDP ports, sampled while `pnpm verify` and the pre-push
// hook run (user, 12 Dec 2026). Windows ran out of ephemeral ports at times (System log, Tcpip
// events 4231 and 4266), and a test then failed with ERR_NO_BUFFER_SPACE. Our tests hold under
// a thousand sockets, so something else takes them in bursts: when it happens again, the report
// names what held the ports at that moment. Read only: netstat, tasklist and the System log,
// with no admin rights; no setting is changed.
import { execFile, spawn } from 'node:child_process';

/** How Windows says it couldn't give a socket a port: Chromium's name for WSAENOBUFS. */
export const PORTS_RAN_OUT = 'ERR_NO_BUFFER_SPACE';

/** Windows' own record of running out: 4227 and 4231 for TCP, 4266 for UDP. */
const EVENTS = { 4227: 'TCP', 4231: 'TCP', 4266: 'UDP' };

const exec = (command, args) =>
  new Promise((done) =>
    execFile(
      command,
      args,
      { encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true },
      (error, out) => done(error ? '' : out),
    ),
  );

/** Windows' dynamic ports start here; a port below it is a service's (or a fixed one). */
const DYNAMIC = 49152;

const portOf = (address) => Number(address?.slice(address.lastIndexOf(':') + 1));

/**
 * The port a TCP connection serves: the side below the dynamic range, as our test servers'
 * are, else the far end's (14 Dec 2026). A socket in TIME_WAIT belongs to no process (netstat
 * shows 0), so its service port is what tells whose connection it was.
 */
export function servicePort(local, remote) {
  const near = portOf(local);
  const far = portOf(remote);
  if (near > 0 && near < DYNAMIC) return near;
  if (far > 0) return far;
  return near;
}

/**
 * netstat -anoq's sockets, as how many each process holds, TCP and UDP; and the TCP ones by
 * state, and by state and service port.
 */
export function parseNetstat(text) {
  const holders = new Map();
  const states = new Map();
  const services = new Map();
  let tcp = 0;
  let udp = 0;
  for (const line of text.split('\n')) {
    const parts = line.trim().split(/\s+/);
    const proto = parts[0];
    if (proto !== 'TCP' && proto !== 'UDP') continue;
    const pid = parts.at(-1) ?? '';
    const held = holders.get(pid) ?? { tcp: 0, udp: 0 };
    if (proto === 'TCP') {
      held.tcp++;
      tcp++;
      const state = parts[3] ?? '?';
      states.set(state, (states.get(state) ?? 0) + 1);
      if (state !== 'LISTENING' && state !== 'BOUND') {
        const key = `${state} ${servicePort(parts[1], parts[2])}`;
        services.set(key, (services.get(key) ?? 0) + 1);
      }
    } else {
      held.udp++;
      udp++;
    }
    holders.set(pid, held);
  }
  return { tcp, udp, holders, states, services };
}

/** The largest counts in a map, most first, as [key, count]. */
export function largest(counts, count = 5) {
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, count);
}

/** tasklist /FO CSV /NH: each process's name by its ID. */
export function parseTasklist(text) {
  const names = new Map();
  for (const line of text.split('\n')) {
    const cells = [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
    if (cells.length >= 2) names.set(cells[1], cells[0]);
  }
  return names;
}

/** The processes holding the most ports, most first. */
export function topHolders(holders, names, count = 5) {
  return [...holders]
    .map(([pid, held]) => ({ pid, name: names.get(pid) ?? (pid === '0' ? 'Idle' : '?'), ...held }))
    .sort((a, b) => b.tcp + b.udp - (a.tcp + a.udp))
    .slice(0, count);
}

const clock = (date) => date.toTimeString().slice(0, 8);
const number = (n) => n.toLocaleString('en-GB');

/** A sample in words: the totals, who holds the most, and the TCP sockets by state and port. */
export function describeSample(sample) {
  const who = sample.top
    .map((p) => `${p.name} (process ${p.pid}) ${number(p.tcp)} TCP and ${number(p.udp)} UDP`)
    .join('; ');
  const states = (sample.states ?? []).map(([state, n]) => `${state} ${number(n)}`).join(', ');
  const services = (sample.services ?? [])
    .map(([key, n]) => {
      const [state, port] = key.split(' ');
      return `${number(n)} ${state} with port ${port}`;
    })
    .join('; ');
  return `at ${clock(sample.at)}, ${number(sample.tcp)} TCP and ${number(sample.udp)} UDP sockets in all. Most held by: ${who}.${states ? ` TCP by state: ${states}.` : ''}${services ? ` Most connections: ${services}.` : ''}`;
}

/**
 * What to say about a command that ran from `from` to `to`: null when ports never ran out;
 * else that they did, when Windows logged it, and who held the most at that moment (the sample
 * nearest Windows' record, or the fullest one in the window).
 */
export function portReport({ failedForPorts, events, samples, from, to }) {
  const inside = samples.filter((sample) => sample.at >= from && sample.at <= to);
  const logged = events.filter((event) => event.at >= from && event.at <= to);
  if (!failedForPorts && logged.length === 0) return null;
  const lines = [
    failedForPorts
      ? `Ports ran out: a test failed with ${PORTS_RAN_OUT}, Windows' sign that it had no port left to give a new connection. This is the PC, not the test.`
      : 'Ports ran out on this PC while this ran, though no test failed for it.',
  ];
  for (const event of logged) {
    lines.push(
      `Windows logged that all its ${event.kind} ports were in use at ${clock(event.at)}.`,
    );
  }
  const at = logged[0]?.at;
  const moment = at
    ? inside.reduce(
        (best, sample) =>
          !best || Math.abs(sample.at - at) < Math.abs(best.at - at) ? sample : best,
        null,
      )
    : inside.reduce(
        (best, sample) => (!best || sample.tcp + sample.udp > best.tcp + best.udp ? sample : best),
        null,
      );
  lines.push(
    moment
      ? `${at ? 'Nearest that moment' : 'At the fullest moment sampled'}, ${describeSample(moment)}`
      : 'No sample of the ports was taken in that time.',
  );
  return lines.join('\n');
}

/** Windows' records of running out of ports since `from`, read from the System log. */
export async function windowsPortEvents(from) {
  if (process.platform !== 'win32') return [];
  const since = from.toISOString();
  const out = await exec('powershell', [
    '-NoProfile',
    '-Command',
    `Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Tcpip'; Id=4227,4231,4266; StartTime=[datetime]'${since}'} -ErrorAction SilentlyContinue | ForEach-Object { $_.TimeCreated.ToUniversalTime().ToString('o') + ' ' + $_.Id }`,
  ]);
  return out
    .split('\n')
    .map((line) => line.trim().split(' '))
    .filter(([time, id]) => time && id in EVENTS)
    .map(([time, id]) => ({ at: new Date(time), kind: EVENTS[id] }));
}

/** Samples the ports every `everyMs` until stopped; keeps about the last two hours. */
export function watchPorts(everyMs = 3000) {
  const samples = [];
  let running = process.platform === 'win32';
  let peak = null;
  const loop = async () => {
    while (running) {
      const [tcp, udp, tasks] = await Promise.all([
        exec('netstat', ['-anoq', '-p', 'tcp']),
        exec('netstat', ['-ano', '-p', 'udp']),
        exec('tasklist', ['/FO', 'CSV', '/NH']),
      ]);
      const counted = parseNetstat(`${tcp}\n${udp}`);
      const sample = {
        at: new Date(),
        tcp: counted.tcp,
        udp: counted.udp,
        top: topHolders(counted.holders, parseTasklist(tasks)),
        states: largest(counted.states),
        services: largest(counted.services),
      };
      samples.push(sample);
      if (samples.length > 2400) samples.shift();
      if (!peak || sample.tcp + sample.udp > peak.tcp + peak.udp) peak = sample;
      await new Promise((done) => setTimeout(done, everyMs));
    }
  };
  const done = loop();
  return {
    samples,
    peak: () => peak,
    async stop() {
      running = false;
      await done;
    },
  };
}

/**
 * Runs a command with its output shown as it comes, and watched for ERR_NO_BUFFER_SPACE. When
 * ports ran out while it ran, by its output or Windows' log, says so and who held them.
 * Resolves with whether the command passed.
 */
export async function runWatched(watch, command, args, options = {}) {
  const from = new Date();
  let tail = '';
  let failedForPorts = false;
  const status = await new Promise((done) => {
    const child = spawn(command, args, {
      ...options,
      // The output is piped through here, so tools that colour only a terminal still do.
      env: {
        ...(options.env ?? process.env),
        ...(process.stdout.isTTY ? { FORCE_COLOR: '1' } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const watchText = (chunk, to) => {
      to.write(chunk);
      const text = tail + chunk.toString();
      if (text.includes(PORTS_RAN_OUT)) failedForPorts = true;
      tail = text.slice(-PORTS_RAN_OUT.length);
    };
    child.stdout.on('data', (chunk) => watchText(chunk, process.stdout));
    child.stderr.on('data', (chunk) => watchText(chunk, process.stderr));
    child.on('error', () => done(1));
    child.on('close', (code) => done(code ?? 1));
  });
  const to = new Date();
  const report = portReport({
    failedForPorts,
    events: await windowsPortEvents(from),
    samples: watch.samples,
    from,
    to,
  });
  if (report) console.error(`\n${report}\n`);
  return status === 0;
}
