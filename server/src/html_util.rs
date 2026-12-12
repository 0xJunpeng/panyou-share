//! 富文本 HTML 安全清洗（通知、软件资源简介等用户可编辑 HTML 的场景共用）。
//! 采用白名单思路：保留常见排版标签与 http(s)/data:image 图片，剔除脚本标签、
//! 事件属性与危险协议，防止前端 dangerouslySetInnerHTML 渲染时造成 XSS。

/// 清洗富文本 HTML。注意全程按 UTF-8 字符边界切片，绝不逐字节转 char，
/// 否则会破坏中文等多字节字符（历史上踩过这个坑）。
pub fn sanitize_html(input: &str) -> String {
    let mut s = input.to_string();
    // 1) 移除危险标签（含内容）
    for tag in ["script", "style", "iframe", "object", "embed", "form", "svg", "math"] {
        let open = format!("<{tag}");
        let close = format!("</{tag}>");
        loop {
            let Some(start) = s.to_lowercase().find(&open) else { break };
            let Some(rel_end) = s.to_lowercase()[start..].find(&close) else {
                s.truncate(start);
                break;
            };
            let end = start + rel_end + close.len();
            s.replace_range(start..end, "");
        }
    }
    // 2) 移除注释
    while let Some(start) = s.find("<!--") {
        let Some(rel) = s[start..].find("-->") else { break };
        s.replace_range(start..start + rel + 3, "");
    }
    // 3) 移除 on* 事件属性
    let lower = s.to_lowercase();
    let bytes = s.as_bytes();
    let low = lower.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut cursor = 0usize; // 上一个已保留片段的起点
    let mut i = 0usize;
    while i < bytes.len() {
        let is_event = low[i] == b'o' && i + 2 < low.len() && low[i + 1] == b'n'
            && low[i + 2].is_ascii_lowercase();
        if is_event {
            let mut j = i + 2;
            while j < low.len() && low[j].is_ascii_lowercase() { j += 1; }
            let mut k = j;
            while k < low.len() && (low[k] == b' ' || low[k] == b'\t') { k += 1; }
            if k < low.len() && low[k] == b'=' {
                k += 1;
                while k < low.len() && (low[k] == b' ' || low[k] == b'\t') { k += 1; }
                if k < low.len() && (low[k] == b'"' || low[k] == b'\'') {
                    let q = low[k];
                    k += 1;
                    while k < low.len() && low[k] != q { k += 1; }
                    if k < low.len() { k += 1; }
                } else {
                    while k < low.len() && low[k] != b' ' && low[k] != b'>' { k += 1; }
                }
                let mut end = k.min(s.len());
                // end 可能落在多字节字符中间，向前回退到边界
                while end < s.len() && !s.is_char_boundary(end) { end += 1; }
                out.push_str(&s[cursor..i]);
                i = end;
                cursor = end;
                continue;
            }
        }
        let ch = s[i..].chars().next().unwrap_or(' ');
        i += ch.len_utf8();
    }
    out.push_str(&s[cursor..]);
    // 4) 移除 javascript: / vbscript: 链接（data:image 用于插图，保留）
    let mut result = out;
    for proto in ["javascript:", "vbscript:", "data:text/html"] {
        loop {
            let Some(pos) = result.to_lowercase().find(proto) else { break };
            let before = &result[..pos];
            let Some(qpos) = before.rfind(['"', '\'']) else {
                result.replace_range(pos..pos + proto.len(), "");
                continue;
            };
            let q = result.as_bytes()[qpos] as char;
            let tail = &result[qpos + 1..];
            let Some(endrel) = tail.find(q) else { break };
            let end = qpos + 1 + endrel + 1;
            result.replace_range(qpos..end, "");
        }
    }
    result
}

/// 提取纯文本（用于列表卡片摘要、非空校验），并做基础实体还原。
pub fn plain_text(html: &str) -> String {
    let mut s = html.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n");
    // 去掉全部标签
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for ch in s.chars() {
        if ch == '<' { in_tag = true; continue }
        if ch == '>' { in_tag = false; continue }
        if !in_tag { out.push(ch) }
    }
    s = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'");
    s.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_scripts_but_keeps_cjk_and_images() {
        let input = "<p>欢迎使用盘友圈<img src=\"data:image/png;base64,iVBOR\"></p>\
                     <script>alert(1)</script><a href=\"javascript:alert(2)\" onclick=\"bad()\">链接</a><b>加粗</b>";
        let out = sanitize_html(input);
        assert!(out.contains("欢迎使用盘友圈"));
        assert!(out.contains("加粗"));
        assert!(out.contains("data:image/png;base64"));
        assert!(!out.contains("<script"));
        assert!(!out.contains("onclick"));
        assert!(!out.contains("javascript:"));
    }

    #[test]
    fn plain_text_extracts_readable_summary() {
        assert_eq!(plain_text("<p>软件简介</p><p>第二行</p>"), "软件简介第二行");
        assert_eq!(plain_text("  <b>加粗</b> &amp; 说明  "), "加粗 & 说明");
    }
}
