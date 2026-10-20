//! Excel's ways of naming a font colour, turned into `#RRGGBB`.

/// Excel's legacy palette for `indexed` colours. 64 is the system text colour: automatic.
const INDEXED: [u32; 64] = [
    0x000000, 0xFFFFFF, 0xFF0000, 0x00FF00, 0x0000FF, 0xFFFF00, 0xFF00FF, 0x00FFFF, //
    0x000000, 0xFFFFFF, 0xFF0000, 0x00FF00, 0x0000FF, 0xFFFF00, 0xFF00FF, 0x00FFFF, //
    0x800000, 0x008000, 0x000080, 0x808000, 0x800080, 0x008080, 0xC0C0C0, 0x808080, //
    0x9999FF, 0x993366, 0xFFFFCC, 0xCCFFFF, 0x660066, 0xFF8080, 0x0066CC, 0xCCCCFF, //
    0x000080, 0xFF00FF, 0xFFFF00, 0x00FFFF, 0x800080, 0x800000, 0x008080, 0x0000FF, //
    0x00CCFF, 0xCCFFFF, 0xCCFFCC, 0xFFFF99, 0x99CCFF, 0xFF99CC, 0xCC99FF, 0xFFCC99, //
    0x3366FF, 0x33CCCC, 0x99CC00, 0xFFCC00, 0xFF9900, 0xFF6600, 0x666699, 0x969696, //
    0x003366, 0x339966, 0x003300, 0x333300, 0x993300, 0x993366, 0x333399, 0x333333, //
];

pub fn hex(rgb: u32) -> String {
    format!("#{rgb:06X}")
}

/// `rgb="FF1F2937"` (alpha first) or `rgb="1F2937"`.
pub fn from_argb(value: &str) -> Option<u32> {
    let digits = if value.len() == 8 { &value[2..] } else { value };
    if digits.len() != 6 {
        return None;
    }
    u32::from_str_radix(digits, 16).ok()
}

pub fn from_indexed(index: usize) -> Option<u32> {
    INDEXED.get(index).copied()
}

/// A theme colour: `theme` indexes the workbook's colour scheme, where Excel swaps the first
/// two pairs (0 is light 1, 1 is dark 1, 2 is light 2, 3 is dark 2), and `tint` lightens
/// (above 0) or darkens (below 0) it.
pub fn from_theme(scheme: &[u32], theme: usize, tint: f64) -> Option<u32> {
    let slot = match theme {
        0 => 1,
        1 => 0,
        2 => 3,
        3 => 2,
        other => other,
    };
    let base = *scheme.get(slot)?;
    Some(if tint == 0.0 {
        base
    } else {
        apply_tint(base, tint)
    })
}

/// Excel's tint: the colour's lightness moves toward black or white in HSL.
fn apply_tint(rgb: u32, tint: f64) -> u32 {
    let (h, s, l) = to_hsl(rgb);
    let l = if tint < 0.0 {
        l * (1.0 + tint)
    } else {
        l * (1.0 - tint) + tint
    };
    from_hsl(h, s, l.clamp(0.0, 1.0))
}

fn channels(rgb: u32) -> [f64; 3] {
    [rgb >> 16, (rgb >> 8) & 0xFF, rgb & 0xFF].map(|c| f64::from(c) / 255.0)
}

fn to_hsl(rgb: u32) -> (f64, f64, f64) {
    let [r, g, b] = channels(rgb);
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if max == min {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };
    let h = if max == r {
        ((g - b) / d).rem_euclid(6.0)
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    } / 6.0;
    (h, s, l)
}

fn from_hsl(h: f64, s: f64, l: f64) -> u32 {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h * 6.0).rem_euclid(2.0) - 1.0).abs());
    let m = l - c / 2.0;
    let (r, g, b) = match (h * 6.0).floor() as i32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let byte = |v: f64| ((v + m) * 255.0).round().clamp(0.0, 255.0) as u32;
    (byte(r) << 16) | (byte(g) << 8) | byte(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_argb_indexed_and_theme_colours() {
        assert_eq!(from_argb("FFC00000"), Some(0xC00000));
        assert_eq!(from_argb("1F2937"), Some(0x1F2937));
        assert_eq!(from_argb("bad"), None);
        assert_eq!(from_indexed(10), Some(0xFF0000));
        assert_eq!(from_indexed(64), None);
        // Office's scheme: dark 1, light 1, dark 2, light 2, accent 1, …
        let scheme = [0x000000, 0xFFFFFF, 0x44546A, 0xE7E6E6, 0x4472C4];
        assert_eq!(from_theme(&scheme, 1, 0.0), Some(0x000000));
        assert_eq!(from_theme(&scheme, 0, 0.0), Some(0xFFFFFF));
        assert_eq!(from_theme(&scheme, 4, 0.0), Some(0x4472C4));
        // Accent 1, darker 25% and lighter 40%, as Excel's colour picker shows them.
        assert_eq!(
            from_theme(&scheme, 4, -0.249_977_111_117_893),
            Some(0x2F5597)
        );
        assert_eq!(
            from_theme(&scheme, 4, 0.399_975_585_192_419_2),
            Some(0x8FAADC)
        );
        assert_eq!(hex(0x2F5597), "#2F5597");
    }
}
