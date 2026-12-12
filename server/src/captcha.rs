//! 内置人机验证：点阵图形验证码。
//!
//! 设计目标：零外部依赖、零配置、容器内离线可用。
//! SVG 中只有 <rect> / <path>，没有任何 <text> 节点，脚本无法直接从 DOM 读出答案；
//! 答案只以 SHA-256(+服务端 pepper) 哈希形式落库，2 分钟过期、一次性、限尝试次数。

use rand::Rng;

/// 去掉易混淆字符（0/O、1/I/L 等）后的字母表
const ALPHABET: &[u8] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/// 5x7 点阵字模，每行低 5 位表示 5 个像素（bit4 为最左）
fn glyph(c: u8) -> [u8; 7] {
    match c {
        b'2' => [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
        b'3' => [0x0E, 0x11, 0x01, 0x06, 0x01, 0x11, 0x0E],
        b'4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        b'5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        b'6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        b'7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        b'8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        b'9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        b'A' => [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        b'B' => [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
        b'C' => [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
        b'D' => [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
        b'E' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        b'F' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
        b'G' => [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
        b'H' => [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        b'J' => [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C],
        b'K' => [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
        b'L' => [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
        b'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        b'N' => [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
        b'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        b'Q' => [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
        b'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        b'S' => [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
        b'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        b'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        b'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        b'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11],
        b'X' => [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
        b'Y' => [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
        b'Z' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
        _ => [0x1F, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1F],
    }
}

const COLORS: &[&str] = &["#14121c", "#5b3df5", "#c93136", "#0f7b5f", "#8a4b0f"];
const NOISE_COLORS: &[&str] = &["#e7dfc6", "#d8e8c8", "#e3d6f5", "#f2d9da"];

/// 生成 `(答案, SVG 字符串)`。答案统一为大写字母数字。
pub fn generate() -> (String, String) {
    let mut rng = rand::thread_rng();
    let answer: String = (0..5)
        .map(|_| ALPHABET[rng.gen_range(0..ALPHABET.len())] as char)
        .collect();
    let svg = render(&answer, &mut rng);
    (answer, svg)
}

pub fn normalize_answer(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(char::to_uppercase)
        .collect()
}

fn render(answer: &str, rng: &mut impl Rng) -> String {
    const CELL: i32 = 6;
    const GAP: i32 = 8;
    const PAD_X: i32 = 14;
    const PAD_Y: i32 = 12;
    let width = PAD_X * 2 + 5 * (5 * CELL + GAP) - GAP;
    let height = PAD_Y * 2 + 7 * CELL;

    let mut out = String::with_capacity(6000);
    out.push_str(&format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {width} {height}\" width=\"{width}\" height=\"{height}\" role=\"img\" aria-label=\"人机验证码\">"
    ));
    out.push_str(&format!(
        "<rect width=\"{width}\" height=\"{height}\" fill=\"#fff9e6\"/>"
    ));

    // 背景干扰网格（浅色，不影响识读）
    for i in 0..7 {
        let y = PAD_Y + i * CELL;
        out.push_str(&format!(
            "<path d=\"M0 {y} H{width}\" stroke=\"#efe6c8\" stroke-width=\"1\"/>"
        ));
    }

    // 干扰线
    for _ in 0..4 {
        let x1 = rng.gen_range(0..width);
        let y1 = rng.gen_range(0..height);
        let x2 = rng.gen_range(0..width);
        let y2 = rng.gen_range(0..height);
        let c = NOISE_COLORS[rng.gen_range(0..NOISE_COLORS.len())];
        out.push_str(&format!(
            "<path d=\"M{x1} {y1} Q{} {} {x2} {y2}\" fill=\"none\" stroke=\"{c}\" stroke-width=\"2\"/>",
            rng.gen_range(0..width),
            rng.gen_range(0..height)
        ));
    }

    // 干扰点
    for _ in 0..46 {
        let x = rng.gen_range(0..width);
        let y = rng.gen_range(0..height);
        let c = NOISE_COLORS[rng.gen_range(0..NOISE_COLORS.len())];
        out.push_str(&format!(
            "<rect x=\"{x}\" y=\"{y}\" width=\"3\" height=\"3\" rx=\"1\" fill=\"{c}\"/>"
        ));
    }

    // 逐字符绘制点阵
    for (i, ch) in answer.bytes().enumerate() {
        let g = glyph(ch);
        let base_x = PAD_X + (i as i32) * (5 * CELL + GAP);
        let dy = rng.gen_range(-2..=2);
        let skew = rng.gen_range(-1..=1);
        let color = COLORS[rng.gen_range(0..COLORS.len())];
        for (r, row) in g.iter().enumerate() {
            for c in 0..5 {
                if row & (1 << (4 - c)) != 0 {
                    let x = base_x + c * CELL + (r as i32) * skew + rng.gen_range(-1..=1);
                    let y = PAD_Y + (r as i32) * CELL + dy + rng.gen_range(-1..=1);
                    out.push_str(&format!(
                        "<rect x=\"{x}\" y=\"{y}\" width=\"{}\" height=\"{}\" rx=\"1\" fill=\"{color}\"/>",
                        CELL - 1,
                        CELL - 1
                    ));
                }
            }
        }
    }

    out.push_str(&format!(
        "<rect x=\"0.5\" y=\"0.5\" width=\"{}\" height=\"{}\" fill=\"none\" stroke=\"#14121c\" stroke-width=\"1\"/>",
        width - 1,
        height - 1
    ));
    out.push_str("</svg>");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn svg_has_no_plain_text() {
        let (answer, svg) = generate();
        assert_eq!(answer.len(), 5);
        assert!(!svg.contains("<text"), "SVG 不能包含可解析文本节点");
        assert!(!svg.contains(&answer), "SVG 不能泄露答案明文");
        assert!(svg.starts_with("<svg"));
        assert!(svg.ends_with("</svg>"));
    }

    #[test]
    fn normalize_is_case_insensitive() {
        assert_eq!(normalize_answer(" a b 3 c "), "AB3C");
    }
}
