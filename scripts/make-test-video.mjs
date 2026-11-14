// Makes the end-to-end tests' video (stage Y): a short synthetic MP4 (H.264 and AAC) of a moving
// bar, a counter and a quiet tone, recorded with the installed Chrome, written into
// e2e/test-video.ts as base64. It then reports which browsers can play it. Nothing in it is
// real course content. Run from the repo root when the test video must change:
//
//   node scripts/make-test-video.mjs [seconds]
//
// Playwright's WebKit on Windows can't decode MP4, so video tests skip it there.
import { writeFileSync } from 'node:fs';
import { chromium, firefox, webkit } from '@playwright/test';

const out = 'e2e/test-video.ts';
const seconds = Number(process.argv[2] ?? 3);

const recorder = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await recorder.newPage();
const result = await page.evaluate(async (seconds) => {
  const types = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ].filter((type) => MediaRecorder.isTypeSupported(type));
  if (!types.length) return { error: 'no mp4 recording' };
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 90;
  const context = canvas.getContext('2d');
  const started = performance.now();
  const draw = () => {
    const at = (performance.now() - started) / 1000;
    context.fillStyle = '#1e3a8a';
    context.fillRect(0, 0, 160, 90);
    context.fillStyle = '#fbbf24';
    context.fillRect((at / seconds) * 150, 35, 10, 20);
    context.fillStyle = '#ffffff';
    context.font = '12px sans-serif';
    context.fillText(`Sample ${at.toFixed(1)}`, 8, 18);
    if (at < seconds + 0.5) requestAnimationFrame(draw);
  };
  draw();
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  gain.gain.value = 0.05;
  const sink = audio.createMediaStreamDestination();
  tone.connect(gain).connect(sink);
  tone.start();
  const stream = new MediaStream([
    ...canvas.captureStream(25).getVideoTracks(),
    ...sink.stream.getAudioTracks(),
  ]);
  const media = new MediaRecorder(stream, {
    mimeType: types[0],
    videoBitsPerSecond: 40_000,
    audioBitsPerSecond: 16_000,
  });
  const chunks = [];
  media.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise((resolve) => (media.onstop = resolve));
  media.start();
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  media.stop();
  await done;
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return { type: types[0], base64: btoa(binary), size: bytes.length };
}, seconds);
await recorder.close();
if (result.error) throw new Error(result.error);
const bytes = Buffer.from(result.base64, 'base64');
const rows = result.base64.match(/.{1,96}/g) ?? [];
writeFileSync(
  out,
  `/**
 * The end-to-end tests' video (stage Y): ${seconds} seconds of a moving bar, a counter and a quiet
 * tone, 160 by 90, as MP4 (H.264 and AAC). Synthetic, made by scripts/make-test-video.mjs; never
 * edit it by hand.
 */
export const TEST_VIDEO_SECONDS = ${seconds};

export const TEST_VIDEO_BASE64 = [
${rows.map((row) => `  '${row}',`).join('\n')}
].join('');

/** Node's Buffer, which Playwright's route bodies need; the e2e types leave Node out. */
interface NodeBytes extends Uint8Array {
  toString(encoding?: 'base64'): string;
}

export function testVideo(): NodeBytes {
  const NodeBuffer = (
    globalThis as unknown as { Buffer: { from(text: string, encoding: 'base64'): NodeBytes } }
  ).Buffer;
  return NodeBuffer.from(TEST_VIDEO_BASE64, 'base64');
}
`,
);
console.log(`recorded ${result.type}, ${result.size} bytes`);

const probe = async (name, launch) => {
  try {
    const browser = await launch();
    const page = await browser.newPage();
    await page.route('**/video.mp4', (route) =>
      route.fulfill({ body: bytes, contentType: 'video/mp4' }),
    );
    await page.route('**/page.html', (route) =>
      route.fulfill({ body: '<video src="video.mp4" muted></video>', contentType: 'text/html' }),
    );
    await page.goto('http://probe.test/page.html');
    const found = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const video = document.querySelector('video');
          const report = (status) =>
            resolve({
              status,
              duration: video.duration,
              width: video.videoWidth,
              height: video.videoHeight,
            });
          video.addEventListener('error', () => report(`error ${video.error?.code}`));
          video.addEventListener('loadeddata', () => report('loaded'));
          setTimeout(() => report('timeout'), 8000);
          video.load();
        }),
    );
    console.log(name, JSON.stringify(found));
    await browser.close();
  } catch (error) {
    console.log(name, 'failed:', String(error).split('\n')[0]);
  }
};
await probe('chrome', () => chromium.launch({ channel: 'chrome' }));
await probe('msedge', () => chromium.launch({ channel: 'msedge' }));
await probe('chromium', () => chromium.launch());
await probe('firefox', () => firefox.launch());
await probe('webkit', () => webkit.launch());
