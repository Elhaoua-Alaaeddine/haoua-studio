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

/** netstat -anoq's sockets, as how many each process holds, TCP and UDP. */
export function parseNetstat(text) {
  const holders = new Map();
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
    } else {
      held.udp++;
      udp++;
    }
    holders.set(pid, held);
  }
  return { tcp, udp, holders };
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

/** A sample in words: the totals, then who holds the most. */
export function describeSample(sample) {
  const who = sample.top
    .map((p) => `${p.name} (process ${p.pid}) ${number(p.tcp)} TCP and ${number(p.udp)} UDP`)
    .join('; ');
  return `at ${clock(sample.at)}, ${number(sample.tcp)} TCP and ${number(sample.udp)} UDP sockets in all. Most held by: ${who}.`;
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
