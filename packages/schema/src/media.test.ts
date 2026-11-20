import type { Asset } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { readDate } from './media';
import { applyProfile, parseProfile } from './profile';
import { newTestCourse } from './test-utils';

// The course's music, seekbar setting and expiry date (stage U, ADR 0025).

describe('music, the seekbar and expiry in the course settings', () => {
  it('keeps one music track, packed with the course, and the seekbar’s mode', () => {
    const { doc, course } = newTestCourse();
    course.registerAsset({
      key: 'music.mp3',
      sha256: 'a'.repeat(64),
      ext: 'mp3',
      name: 'Theme.mp3',
      mime: 'audio/mpeg',
      bytes: 10,
    });
    course.setMusic({ asset: 'music.mp3', volume: 0.3, duck: true });
    course.updateSettings({ player: { seekbar: 'free' } });
    const json = toCourseJson(doc);
    expect(json.settings.music).toEqual({ asset: 'music.mp3', volume: 0.3, duck: true });
    expect(json.settings.player.seekbar).toBe('free');
    expect(json.assets.map((asset) => asset.key)).toContain('music.mp3');
    course.setMusic(null);
    expect(toCourseJson(doc).settings.music).toBeUndefined();
  });

  it('keeps a real date as the last day, and refuses anything else', () => {
    const { doc, course } = newTestCourse();
    course.setExpiresOn('2027-03-31');
    expect(toCourseJson(doc).settings.expiresOn).toBe('2027-03-31');
    course.setExpiresOn('2027-02-30');
    expect(toCourseJson(doc).settings.expiresOn).toBeUndefined();
    expect(readDate('31/03/2027')).toBeNull();
    expect(readDate('2028-02-29')).toBe('2028-02-29');
  });

  it('takes the client’s contract end from its profile', () => {
    const { doc, course } = newTestCourse();
    const profile = parseProfile({ id: 'p1', name: 'Contoso', expiresOn: '2027-06-30' });
    expect(profile.expiresOn).toBe('2027-06-30');
    applyProfile(course, profile, {});
    expect(toCourseJson(doc).settings.expiresOn).toBe('2027-06-30');
    // A profile without one leaves the course's own date.
    course.setExpiresOn('2027-01-31');
    applyProfile(course, parseProfile({ id: 'p2', name: 'Other' }), {});
    expect(toCourseJson(doc).settings.expiresOn).toBe('2027-01-31');
  });
});

describe('sound that went in unconverted (decision 58)', () => {
  const asset = (key: string, extra: Partial<Asset> = {}): Asset => ({
    key,
    sha256: key,
    ext: 'wav',
    mime: 'audio/wav',
    bytes: 3 * 1024 * 1024,
    name: 'S01_01_en.wav',
    durationMs: 2000,
    ...extra,
  });

  it('is marked, warned about, and replaced everywhere by its converted file', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    course.registerAsset(asset('old.wav', { unconverted: true }));
    course.registerAsset(asset('song.wav', { unconverted: true, name: 'Theme.wav' }));
    const clip = course.addClip({
      slideId,
      layerId: course.baseLayerId(slideId),
      language: 'en',
      asset: 'old.wav',
      name: 'S01_01_en.wav',
      startMs: 0,
      durationMs: 2000,
      codes: [],
      marks: null,
    });
    course.setMusic({ asset: 'song.wav', volume: 0.4, duck: true });
    expect(course.unconvertedAssets().map((a) => a.key)).toEqual(['old.wav', 'song.wav']);
    const warnings = checkCourse(toCourseJson(doc)).filter((i) => i.code === 'unconvertedSound');
    expect(warnings.map((w) => w.detail)).toEqual([
      `Theme.wav|${3 * 1024 * 1024}`,
      `S01_01_en.wav|${3 * 1024 * 1024}`,
    ]);

    course.replaceSoundAsset(
      'old.wav',
      asset('new.m4a', { ext: 'm4a', mime: 'audio/mp4', name: 'S01_01_en.m4a', bytes: 12000 }),
    );
    course.replaceSoundAsset(
      'song.wav',
      asset('song.m4a', { ext: 'm4a', mime: 'audio/mp4', name: 'Theme.m4a' }),
    );
    expect(course.clip(clip)).toMatchObject({ asset: 'new.m4a', name: 'S01_01_en.m4a' });
    expect(course.musicAsset()).toBe('song.m4a');
    expect(course.unconvertedAssets()).toEqual([]);
    expect(checkCourse(toCourseJson(doc)).map((i) => i.code)).not.toContain('unconvertedSound');
  });
});
