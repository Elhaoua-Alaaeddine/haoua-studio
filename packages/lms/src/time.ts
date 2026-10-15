/** SCORM 2004 timeinterval: ISO 8601 duration such as PT1H2M3.5S. */
export function isoDuration(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds / 100)) / 10;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = Math.round((total % 60) * 10) / 10;
  return `PT${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}${seconds}S`;
}

/** SCORM 1.2 CMITimespan: HHHH:MM:SS.SS. */
export function scorm12Duration(milliseconds: number): string {
  const total = Math.max(0, milliseconds) / 1000;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number, width: number) => String(value).padStart(width, '0');
  return `${pad(hours, 4)}:${pad(minutes, 2)}:${seconds.toFixed(2).padStart(5, '0')}`;
}

/**
 * SCORM 2004 time(second,10,0) in UTC, e.g. 2026-10-15T09:30:00.2Z. The spec only allows the
 * time zone after fractional seconds (YYYY-MM-DDThh:mm:ss.s[TZD]), so "…:00Z" is invalid and
 * strict LMSs drop it.
 */
export function isoTimestamp(date: Date): string {
  return `${date.toISOString().slice(0, 21)}Z`;
}
