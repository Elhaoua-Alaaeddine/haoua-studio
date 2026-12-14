import { describe, expect, it } from 'vitest';
import {
  describeSample,
  largest,
  parseNetstat,
  parseTasklist,
  portReport,
  servicePort,
  topHolders,
} from './port-watch.mjs';

// Naming what holds the ports when they run out (user, 12 Dec 2026).

const NETSTAT = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1284
  TCP    127.0.0.1:50122        127.0.0.1:5176         TIME_WAIT       0
  TCP    127.0.0.1:50123        0.0.0.0:0              BOUND           4321
  TCP    127.0.0.1:50124        0.0.0.0:0              BOUND           4321
  UDP    0.0.0.0:5353           *:*                                    4321
  UDP    0.0.0.0:5355           *:*                                    1284
`;

const TASKS = `"svchost.exe","1284","Services","0","12,000 K"
"leaky.exe","4321","Console","1","40,000 K"`;

describe('the ports each process holds', () => {
  it('counts TCP, bound sockets included, and UDP, by process', () => {
    const { tcp, udp, holders } = parseNetstat(NETSTAT);
    expect([tcp, udp]).toEqual([4, 2]);
    expect(holders.get('4321')).toEqual({ tcp: 2, udp: 1 });
    expect(topHolders(holders, parseTasklist(TASKS), 2)).toEqual([
      { pid: '4321', name: 'leaky.exe', tcp: 2, udp: 1 },
      { pid: '1284', name: 'svchost.exe', tcp: 1, udp: 1 },
    ]);
  });
});

describe('whose connections the sockets are (14 Dec 2026)', () => {
  it('counts TCP by state, and connections by the port they serve', () => {
    const { states, services } = parseNetstat(`${NETSTAT}
  TCP    127.0.0.1:5175         127.0.0.1:61001        TIME_WAIT       0
  TCP    127.0.0.1:61002        127.0.0.1:5175         TIME_WAIT       0
  TCP    10.0.0.5:61003         20.1.2.3:443           ESTABLISHED     4321`);
    expect(Object.fromEntries(states)).toEqual({
      LISTENING: 1,
      TIME_WAIT: 3,
      BOUND: 2,
      ESTABLISHED: 1,
    });
    expect(largest(services)).toEqual([
      ['TIME_WAIT 5175', 2],
      ['TIME_WAIT 5176', 1],
      ['ESTABLISHED 443', 1],
    ]);
    expect(servicePort('127.0.0.1:61002', '127.0.0.1:61009')).toBe(61009);
  });

  it('says them in words', () => {
    const text = describeSample({
      at: new Date(Date.UTC(2026, 11, 14, 9, 0, 0)),
      tcp: 700,
      udp: 30,
      top: [{ pid: '0', name: 'System Idle Process', tcp: 600, udp: 0 }],
      states: [['TIME_WAIT', 600]],
      services: [['TIME_WAIT 5175', 412]],
    });
    expect(text).toContain('TCP by state: TIME_WAIT 600.');
    expect(text).toContain('Most connections: 412 TIME_WAIT with port 5175.');
  });
});

describe('the report when ports run out', () => {
  const at = (seconds) => new Date(Date.UTC(2026, 11, 12, 13, 0, seconds));
  const sample = (seconds, tcp, top) => ({ at: at(seconds), tcp, udp: 10, top });
  const samples = [
    sample(0, 900, [{ pid: '9', name: 'chrome.exe', tcp: 40, udp: 2 }]),
    sample(3, 16_100, [{ pid: '4321', name: 'leaky.exe', tcp: 15_800, udp: 0 }]),
    sample(6, 1_200, [{ pid: '9', name: 'chrome.exe', tcp: 60, udp: 2 }]),
  ];

  it('says nothing when ports never ran out', () => {
    expect(
      portReport({ failedForPorts: false, events: [], samples, from: at(0), to: at(9) }),
    ).toBeNull();
  });

  it('names who held the most at the moment Windows logged it', () => {
    const report = portReport({
      failedForPorts: true,
      events: [{ at: at(4), kind: 'TCP' }],
      samples,
      from: at(0),
      to: at(9),
    });
    expect(report).toContain('Ports ran out: a test failed with ERR_NO_BUFFER_SPACE');
    expect(report).toContain('Windows logged that all its TCP ports were in use');
    expect(report).toContain('16,100 TCP and 10 UDP sockets in all');
    expect(report).toContain('leaky.exe (process 4321) 15,800 TCP and 0 UDP');
  });

  it('without Windows’ record, names them at the fullest moment', () => {
    const report = portReport({
      failedForPorts: true,
      events: [],
      samples,
      from: at(0),
      to: at(9),
    });
    expect(report).toContain('At the fullest moment sampled');
    expect(report).toContain('leaky.exe');
  });

  it('tells of a shortage Windows logged even when no test failed for it', () => {
    const report = portReport({
      failedForPorts: false,
      events: [{ at: at(5), kind: 'UDP' }],
      samples,
      from: at(0),
      to: at(9),
    });
    expect(report).toMatch(/^Ports ran out on this PC while this ran/);
  });
});
