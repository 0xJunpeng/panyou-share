use crate::error::{AppError, AppResult};

/// 精确黑名单（大小写折叠后比较）
const RESERVED: &[&str] = &[
    "admin", "root", "postgres", "administrator", "sysadmin", "superuser", "sa", "test", "guest",
    "operator", "system", "support", "webmaster", "moderator", "keeper", "null", "undefined",
    "adm1n", "r00t", "4dmin", "panyou", "owner", "backup",
];

const CONTAINS: &[&str] = &["admin", "root", "administrator", "sysadmin", "superuser"];

pub fn is_allowed_char(c: char) -> bool {
    c.is_ascii_alphanumeric()
        || c == '_'
        || ('\u{4e00}'..='\u{9fff}').contains(&c)
}

/// 返回归一化后的用户名（小写折叠）。未做 NFKC（不引入额外 crate），
/// 但大小写折叠 + 字符集白名单 + 黑名单已覆盖主要绕过方式。
pub fn validate_username(raw: &str) -> AppResult<(String, String)> {
    let name = raw.trim();
    let lower = name.to_lowercase();
    let chars: Vec<char> = name.chars().collect();

    if chars.len() < 3 || chars.len() > 20 {
        return Err(AppError::Validation("用户名长度需为 3–20 个字符".into()));
    }
    if !chars.iter().all(|c| is_allowed_char(*c)) {
        return Err(AppError::Validation(
            "用户名仅支持中英文、数字与下划线".into(),
        ));
    }
    if name.starts_with('_') || name.ends_with('_') {
        return Err(AppError::Validation("用户名首尾不能是下划线".into()));
    }
    if RESERVED.contains(&lower.as_str())
        || lower.starts_with("keeper") // keeper_* 仅由 bootstrap 创建
        || CONTAINS.iter().any(|p| lower.contains(p))
    {
        return Err(AppError::ReservedUsername);
    }
    Ok((name.to_string(), lower))
}

pub fn validate_password(pw: &str) -> AppResult<()> {
    if pw.len() < 8 || pw.len() > 128 {
        return Err(AppError::Validation("密码长度需为 8–128 位".into()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_default_names() {
        for n in ["admin", "root", "AdMiN", "administrator", "adm1n", "r00t", "my_admin_x"] {
            assert!(validate_username(n).is_err(), "{n} 应被拒绝");
        }
        assert!(validate_username("豆浆不加糖").is_ok());
        assert!(validate_username("keeper_7f3a").is_err()); // keeper 前缀保留
    }
}
