//! Picture compression for packages: JPEG photos at quality 80, as the current Storyline
//! courses publish them (checklist, Phase 1f).

use std::io::Cursor;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageReader};

/// The JPEG quality the current courses use.
pub const JPEG_QUALITY: u8 = 80;

/// The JPEG re-encoded at quality 80, upright as its camera meant it, when that is smaller;
/// otherwise, or if it can't be read, the original bytes unchanged. A file already saved at
/// a lower quality is never made worse for nothing.
pub fn compress_jpeg(original: &[u8]) -> Vec<u8> {
    reencode(original)
        .filter(|smaller| smaller.len() < original.len())
        .unwrap_or_else(|| original.to_vec())
}

fn reencode(original: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = ImageReader::new(Cursor::new(original))
        .with_guessed_format()
        .ok()?
        .into_decoder()
        .ok()?;
    // The EXIF orientation is lost on re-encoding, so it is applied to the pixels instead.
    let orientation = decoder.orientation().ok()?;
    let mut picture = DynamicImage::from_decoder(decoder).ok()?;
    picture.apply_orientation(orientation);
    // JPEG has no alpha and 8-bit channels only.
    let picture = DynamicImage::ImageRgb8(picture.to_rgb8());
    let mut out = Vec::new();
    picture
        .write_with_encoder(JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY))
        .ok()?;
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgb, RgbImage};

    /// A noisy photo-like picture, saved at the given JPEG quality.
    fn photo(quality: u8) -> Vec<u8> {
        let picture = RgbImage::from_fn(320, 200, |x, y| {
            let n = (x * 7919 + y * 104729) % 251;
            Rgb([n as u8, ((x + n) % 256) as u8, ((y * 3 + n) % 256) as u8])
        });
        let mut bytes = Vec::new();
        DynamicImage::ImageRgb8(picture)
            .write_with_encoder(JpegEncoder::new_with_quality(&mut bytes, quality))
            .unwrap();
        bytes
    }

    #[test]
    fn makes_a_high_quality_photo_smaller_and_keeps_it_a_jpeg() {
        let original = photo(98);
        let compressed = compress_jpeg(&original);
        assert!(compressed.len() < original.len());
        assert_eq!(image::guess_format(&compressed).unwrap(), ImageFormat::Jpeg);
        let picture = image::load_from_memory(&compressed).unwrap();
        assert_eq!((picture.width(), picture.height()), (320, 200));
    }

    #[test]
    fn leaves_a_smaller_file_and_unreadable_bytes_alone() {
        let low = photo(40);
        assert_eq!(compress_jpeg(&low), low);
        let broken = b"not a jpeg".to_vec();
        assert_eq!(compress_jpeg(&broken), broken);
    }
}
