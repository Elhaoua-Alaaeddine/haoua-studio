import type { IllustrationObject, IllustrationPart, LocalizedText } from '@haoua/course-format';
import type { StringKey } from '../i18n';
import ideaSvg from './placeholders/placeholder-idea.svg?raw';
import processSvg from './placeholders/placeholder-process.svg?raw';
import altText from './starter/alt-text.json';
import bossUrgentEmailSvg from './starter/boss-urgent-email.svg?raw';
import fileFromStrangerSvg from './starter/file-from-stranger.svg?raw';
import filesLeavingDeviceSvg from './starter/files-leaving-device.svg?raw';
import headphonesPairingSvg from './starter/headphones-pairing.svg?raw';
import laptopShieldSvg from './starter/laptop-shield.svg?raw';
import malwareDeviceSvg from './starter/malware-device.svg?raw';
import passwordLockSvg from './starter/password-lock.svg?raw';
import phishingEmailSvg from './starter/phishing-email.svg?raw';
import publicWifiSvg from './starter/public-wifi.svg?raw';
import qrCodeScanSvg from './starter/qr-code-scan.svg?raw';
import signInCodeSvg from './starter/sign-in-code.svg?raw';
import softwareUpdateSvg from './starter/software-update.svg?raw';
import strangerNearbySvg from './starter/stranger-nearby.svg?raw';
import suspiciousCallSvg from './starter/suspicious-call.svg?raw';
import suspiciousNotificationSvg from './starter/suspicious-notification.svg?raw';
import usbOnFloorSvg from './starter/usb-on-floor.svg?raw';
import { parseIllustration } from './svg-drawing';

/**
 * The illustration library (stage M, ADR 0019). Session 3 on 0.8.3 (ADR 0050): our own starter
 * set, made to docs/guides/illustration-spec.md so the designer's work slots in beside it, then
 * our two first placeholders, kept for the courses that use them.
 */
export interface LibraryIllustration {
  id: string;
  title: StringKey;
  /** What to use it for: in the picker, and for AI assistants in the guide. */
  use?: StringKey;
  placeholder: boolean;
  svg: string;
  /** One sentence for screen readers, ready for when an author makes it meaningful. */
  alt?: LocalizedText;
}

/**
 * Each starter illustration's alt text, by ID, in a file of its own so the Arabic can be
 * reviewed with the player's labels (`pnpm labels:arabic`).
 */
const ALT = altText as Record<string, LocalizedText>;

const starter = (
  id: string,
  svg: string,
): Pick<LibraryIllustration, 'id' | 'svg' | 'alt' | 'placeholder'> => {
  const alt = ALT[id];
  if (!alt) throw new Error(`The illustration "${id}" has no alt text in starter/alt-text.json.`);
  return { id, svg, alt, placeholder: false };
};

export const ILLUSTRATIONS: readonly LibraryIllustration[] = [
  {
    ...starter('file-from-stranger', fileFromStrangerSvg),
    title: 'illustrations.fileFromStranger',
    use: 'illustrations.fileFromStrangerUse',
  },
  {
    ...starter('headphones-pairing', headphonesPairingSvg),
    title: 'illustrations.headphonesPairing',
    use: 'illustrations.headphonesPairingUse',
  },
  {
    ...starter('phishing-email', phishingEmailSvg),
    title: 'illustrations.phishingEmail',
    use: 'illustrations.phishingEmailUse',
  },
  {
    ...starter('password-lock', passwordLockSvg),
    title: 'illustrations.passwordLock',
    use: 'illustrations.passwordLockUse',
  },
  {
    ...starter('laptop-shield', laptopShieldSvg),
    title: 'illustrations.laptopShield',
    use: 'illustrations.laptopShieldUse',
  },
  {
    ...starter('malware-device', malwareDeviceSvg),
    title: 'illustrations.malwareDevice',
    use: 'illustrations.malwareDeviceUse',
  },
  {
    ...starter('public-wifi', publicWifiSvg),
    title: 'illustrations.publicWifi',
    use: 'illustrations.publicWifiUse',
  },
  {
    ...starter('usb-on-floor', usbOnFloorSvg),
    title: 'illustrations.usbOnFloor',
    use: 'illustrations.usbOnFloorUse',
  },
  {
    ...starter('qr-code-scan', qrCodeScanSvg),
    title: 'illustrations.qrCodeScan',
    use: 'illustrations.qrCodeScanUse',
  },
  {
    ...starter('suspicious-notification', suspiciousNotificationSvg),
    title: 'illustrations.suspiciousNotification',
    use: 'illustrations.suspiciousNotificationUse',
  },
  {
    ...starter('boss-urgent-email', bossUrgentEmailSvg),
    title: 'illustrations.bossUrgentEmail',
    use: 'illustrations.bossUrgentEmailUse',
  },
  {
    ...starter('files-leaving-device', filesLeavingDeviceSvg),
    title: 'illustrations.filesLeavingDevice',
    use: 'illustrations.filesLeavingDeviceUse',
  },
  {
    ...starter('stranger-nearby', strangerNearbySvg),
    title: 'illustrations.strangerNearby',
    use: 'illustrations.strangerNearbyUse',
  },
  {
    ...starter('suspicious-call', suspiciousCallSvg),
    title: 'illustrations.suspiciousCall',
    use: 'illustrations.suspiciousCallUse',
  },
  {
    ...starter('software-update', softwareUpdateSvg),
    title: 'illustrations.softwareUpdate',
    use: 'illustrations.softwareUpdateUse',
  },
  {
    ...starter('sign-in-code', signInCodeSvg),
    title: 'illustrations.signInCode',
    use: 'illustrations.signInCodeUse',
  },
  {
    id: 'placeholder-idea',
    title: 'illustrations.placeholderIdea',
    placeholder: true,
    svg: ideaSvg,
  },
  {
    id: 'placeholder-process',
    title: 'illustrations.placeholderProcess',
    placeholder: true,
    svg: processSvg,
  },
];

/** A library illustration as a course keeps it: its drawing and parts, and its alt text. */
export function illustrationContent(entry: LibraryIllustration): {
  illustration: IllustrationObject['illustration'];
  parts: IllustrationPart[];
  altText?: LocalizedText;
} {
  const { drawing, parts } = parseIllustration(entry.svg);
  return {
    illustration: { id: entry.id, placeholder: entry.placeholder, drawing },
    parts,
    ...(entry.alt ? { altText: { ...entry.alt } } : {}),
  };
}
