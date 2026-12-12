import type { IllustrationObject, IllustrationPart, LocalizedText } from '@haoua/course-format';
import type { StringKey } from '../i18n';
import ideaSvg from './placeholders/placeholder-idea.svg?raw';
import processSvg from './placeholders/placeholder-process.svg?raw';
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

const starter = (
  id: string,
  svg: string,
  alt: LocalizedText,
): Pick<LibraryIllustration, 'id' | 'svg' | 'alt' | 'placeholder'> => ({
  id,
  svg,
  alt,
  placeholder: false,
});

export const ILLUSTRATIONS: readonly LibraryIllustration[] = [
  {
    ...starter('file-from-stranger', fileFromStrangerSvg, {
      en: 'A stranger’s phone sends a file to yours, with a warning on your screen.',
      ar: 'هاتف شخص غريب يرسل ملفاً إلى هاتفك، مع تحذير على شاشتك.',
    }),
    title: 'illustrations.fileFromStranger',
    use: 'illustrations.fileFromStrangerUse',
  },
  {
    ...starter('headphones-pairing', headphonesPairingSvg, {
      en: 'A phone sends signals to wireless headphones to pair with them.',
      ar: 'هاتف يرسل إشارات إلى سماعات لاسلكية ليقترن بها.',
    }),
    title: 'illustrations.headphonesPairing',
    use: 'illustrations.headphonesPairingUse',
  },
  {
    ...starter('phishing-email', phishingEmailSvg, {
      en: 'A fishing hook pulls a letter out of its envelope, with a warning beside it.',
      ar: 'صنارة صيد تسحب رسالة من مغلّفها، وبجانبها تحذير.',
    }),
    title: 'illustrations.phishingEmail',
    use: 'illustrations.phishingEmailUse',
  },
  {
    ...starter('password-lock', passwordLockSvg, {
      en: 'A padlock clicks shut above a hidden password.',
      ar: 'قفل يُغلق فوق كلمة مرور مخفية.',
    }),
    title: 'illustrations.passwordLock',
    use: 'illustrations.passwordLockUse',
  },
  {
    ...starter('laptop-shield', laptopShieldSvg, {
      en: 'A shield with a tick on a laptop’s screen.',
      ar: 'درع عليه علامة صح على شاشة حاسوب محمول.',
    }),
    title: 'illustrations.laptopShield',
    use: 'illustrations.laptopShieldUse',
  },
  {
    ...starter('malware-device', malwareDeviceSvg, {
      en: 'A bug on a phone’s screen among its apps, and a warning sign.',
      ar: 'حشرة على شاشة هاتف بين تطبيقاته، وعلامة تحذير.',
    }),
    title: 'illustrations.malwareDevice',
    use: 'illustrations.malwareDeviceUse',
  },
  {
    ...starter('public-wifi', publicWifiSvg, {
      en: 'A cup of coffee beside a Wi-Fi signal, with an open padlock.',
      ar: 'فنجان قهوة بجانب إشارة واي فاي، مع قفل مفتوح.',
    }),
    title: 'illustrations.publicWifi',
    use: 'illustrations.publicWifiUse',
  },
  {
    ...starter('usb-on-floor', usbOnFloorSvg, {
      en: 'A USB stick lying on the floor, with a warning.',
      ar: 'ذاكرة USB ملقاة على الأرض، مع تحذير.',
    }),
    title: 'illustrations.usbOnFloor',
    use: 'illustrations.usbOnFloorUse',
  },
  {
    ...starter('qr-code-scan', qrCodeScanSvg, {
      en: 'A phone beside a sign with a QR code, scanning it, with a warning.',
      ar: 'هاتف بجانب لافتة عليها رمز QR يمسحه، مع تحذير.',
    }),
    title: 'illustrations.qrCodeScan',
    use: 'illustrations.qrCodeScanUse',
  },
  {
    ...starter('suspicious-notification', suspiciousNotificationSvg, {
      en: 'A phone showing a notification, and a ringing bell.',
      ar: 'هاتف يعرض إشعاراً، وجرس يرن.',
    }),
    title: 'illustrations.suspiciousNotification',
    use: 'illustrations.suspiciousNotificationUse',
  },
  {
    ...starter('boss-urgent-email', bossUrgentEmailSvg, {
      en: 'A manager beside an email with money coming out of it, and a warning.',
      ar: 'مدير بجانب رسالة بريد إلكتروني يخرج منها مال، مع تحذير.',
    }),
    title: 'illustrations.bossUrgentEmail',
    use: 'illustrations.bossUrgentEmailUse',
  },
  {
    ...starter('files-leaving-device', filesLeavingDeviceSvg, {
      en: 'Documents rising out of a laptop.',
      ar: 'مستندات تخرج من حاسوب محمول.',
    }),
    title: 'illustrations.filesLeavingDevice',
    use: 'illustrations.filesLeavingDeviceUse',
  },
  {
    ...starter('stranger-nearby', strangerNearbySvg, {
      en: 'A woman works on a laptop while a stranger’s phone points at her screen.',
      ar: 'امرأة تعمل على حاسوب محمول بينما يتجه هاتف شخص غريب نحو شاشتها.',
    }),
    title: 'illustrations.strangerNearby',
    use: 'illustrations.strangerNearbyUse',
  },
  {
    ...starter('suspicious-call', suspiciousCallSvg, {
      en: 'A phone ringing with a call from an unknown caller, and a warning.',
      ar: 'هاتف يرن بمكالمة من متصل مجهول، مع تحذير.',
    }),
    title: 'illustrations.suspiciousCall',
    use: 'illustrations.suspiciousCallUse',
  },
  {
    ...starter('software-update', softwareUpdateSvg, {
      en: 'Turning arrows on a laptop’s screen, and a tick.',
      ar: 'أسهم دائرية على شاشة حاسوب محمول، وعلامة صح.',
    }),
    title: 'illustrations.softwareUpdate',
    use: 'illustrations.softwareUpdateUse',
  },
  {
    ...starter('sign-in-code', signInCodeSvg, {
      en: 'A message with a hidden sign-in code arrives on a phone, beside a key.',
      ar: 'رسالة فيها رمز دخول مخفي تصل إلى هاتف، بجانب مفتاح.',
    }),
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
