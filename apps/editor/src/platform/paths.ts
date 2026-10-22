/** Windows paths, written with either slash, as the dialogs and Explorer hand them over. */

const SEPARATOR = /[\\/]/;

export function joinPath(...parts: string[]): string {
  return parts
    .filter((part) => part !== '')
    .map((part, index) =>
      index === 0 ? part.replace(/[\\/]+$/, '') : part.replace(/^[\\/]+|[\\/]+$/g, ''),
    )
    .join('\\');
}

/** The folder a file is in: `C:\Courses\Phishing` for `C:\Courses\Phishing\Phishing.haoua`. */
export function parentFolder(path: string): string {
  const parts = path.replace(/[\\/]+$/, '').split(SEPARATOR);
  parts.pop();
  return parts.join('\\');
}

/** The last part of a path, without the extension when `dropExtension` is set. */
export function fileName(path: string, dropExtension = false): string {
  const name =
    path
      .replace(/[\\/]+$/, '')
      .split(SEPARATOR)
      .pop() ?? '';
  return dropExtension ? name.replace(/\.[^.]+$/, '') : name;
}

export function extension(path: string): string {
  const match = /\.([^.\\/]+)$/.exec(path);
  return match?.[1]?.toLowerCase() ?? '';
}

/** Windows paths ignore case and slash direction. */
export function samePath(a: string, b: string): boolean {
  const normal = (path: string) => path.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  return normal(a) === normal(b);
}

/** A single-file export's path, with `.haouapkg` added when the name has no such extension. */
export function singleFileName(path: string): string {
  return path.toLowerCase().endsWith('.haouapkg') ? path : `${path}.haouapkg`;
}
