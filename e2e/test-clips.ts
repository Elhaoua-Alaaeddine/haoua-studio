/**
 * Test recordings for stage N: WAV files of a known length holding silence or a quiet tone.
 * Tests never make or use speech; a test with real recordings is in "Before team rollout".
 */

/** Node's Buffer, which Playwright's route bodies and base64 need; the e2e types leave Node out. */
interface NodeBytes extends Uint8Array {
  toString(encoding?: 'base64'): string;
}
const NodeBuffer = (globalThis as unknown as { Buffer: { from(bytes: Uint8Array): NodeBytes } })
  .Buffer;

export function testClip(seconds: number, kind: 'silence' | 'tone' = 'silence'): NodeBytes {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  if (kind === 'tone') {
    for (let i = 0; i < samples; i++) {
      // 440 Hz at a tenth of full scale.
      view.setInt16(44 + i * 2, Math.round(3276 * Math.sin((2 * Math.PI * 440 * i) / rate)), true);
    }
  }
  return NodeBuffer.from(bytes);
}

/**
 * Session 3 on 0.8.6 (ADR 0052): a test recording with known pauses: a quiet tone (the "voice")
 * and silence take turns, in the given lengths in milliseconds, starting with the tone.
 */
export function spokenClip(lengths: readonly number[]): NodeBytes {
  const rate = 8000;
  const counts = lengths.map((ms) => Math.round((ms / 1000) * rate));
  const samples = counts.reduce((sum, n) => sum + n, 0);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  let at = 0;
  counts.forEach((count, index) => {
    for (let i = 0; i < count; i++, at++) {
      const value =
        index % 2 === 0 ? Math.round(3276 * Math.sin((2 * Math.PI * 440 * at) / rate)) : 0;
      view.setInt16(44 + at * 2, value, true);
    }
  });
  return NodeBuffer.from(bytes);
}
