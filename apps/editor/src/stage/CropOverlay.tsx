import { type Box, HANDLES } from './geometry';

interface CropOverlayProps {
  /** The whole picture, in stage pixels. */
  full: Box;
  /** The part of it that stays visible. */
  window: Box;
  url: string;
  scale: number;
}

const px = (box: Box, scale: number) => ({
  left: box.x * scale,
  top: box.y * scale,
  width: box.width * scale,
  height: box.height * scale,
});

/**
 * Cropping a picture: the whole picture faded, the part that stays bright, and handles on
 * the bright part's edges and corners to change it.
 */
export function CropOverlay({ full, window, url, scale }: CropOverlayProps) {
  return (
    <>
      <img
        src={url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none opacity-35"
        style={px(full, scale)}
      />
      <div
        data-crop-window=""
        className="pointer-events-none absolute overflow-hidden outline-2 outline-primary outline-dashed"
        style={px(window, scale)}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{
            left: (full.x - window.x) * scale,
            top: (full.y - window.y) * scale,
            width: full.width * scale,
            height: full.height * scale,
          }}
        />
      </div>
      {HANDLES.map((handle) => {
        const x = handle.includes('w')
          ? window.x
          : handle.includes('e')
            ? window.x + window.width
            : window.x + window.width / 2;
        const y = handle.includes('n')
          ? window.y
          : handle.includes('s')
            ? window.y + window.height
            : window.y + window.height / 2;
        const corner = handle.length === 2;
        return (
          <div
            key={handle}
            data-crop-handle={handle}
            className="absolute -translate-x-1/2 -translate-y-1/2 bg-foreground"
            style={{
              left: x * scale,
              top: y * scale,
              width: corner || handle === 'n' || handle === 's' ? 14 : 5,
              height: corner || handle === 'e' || handle === 'w' ? 14 : 5,
              cursor: `${handle}-resize`,
            }}
          />
        );
      })}
    </>
  );
}
