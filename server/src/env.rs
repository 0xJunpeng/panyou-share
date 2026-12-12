use anyhow::{anyhow, bail, Context, Result};
use base64::Engine;
use std::env;

#[derive(Clone, Debug)]
pub struct Env {
    pub database_url: String,
    pub migrate_database_url: Option<String>,
    pub api_port: u16,
    pub app_env: String,
    pub cors_origins: Vec<String>,
    pub jwt_access_secret: String,
    pub jwt_refresh_secret: String,
    pub jwt_access_ttl_min: i64,
    pub jwt_refresh_ttl_days: i64,
    pub argon2_m_cost: u32,
    pub argon2_t_cost: u32,
    pub argon2_p_cost: u32,
    pub secret_enc_key: [u8; 32],
    pub rate_limit_auth_max: u32,
    pub bootstrap_keeper_name: Option<String>,
    pub bootstrap_keeper_password: Option<String>,
    /// 是否灌入演示用户/演示资源：默认开发模式 true、生产模式 false，可用 SEED_DEMO 覆盖
    pub seed_demo: bool,
    /// 本地上传文件的根目录（头像等），容器内为 /app/uploads，本机默认 ./uploads
    pub upload_dir: String,
    // 邮箱验证码 / 人机验证
    pub smtp_host: Option<String>,
    pub smtp_port: u16,
    pub smtp_user: Option<String>,
    pub smtp_password: Option<String>,
    pub smtp_starttls: bool,
    pub mail_from: String,
    pub mail_from_name: String,
    pub mail_subject: String,
    pub mail_outbox_dir: Option<String>,
    pub email_code_ttl_sec: i64,
    pub email_code_cooldown_sec: i64,
    pub email_code_max_attempts: i32,
    /// IP 风控：同一 IP 每 ip_cooldown 秒最多发 1 条验证码
    pub email_code_ip_cooldown_sec: i64,
    /// IP 风控：ban_window 窗口内发送数达到 ban_max，该 IP 短暂禁用（滑动窗口自然解封）
    pub email_code_ip_ban_max: u32,
    pub email_code_ip_ban_window_sec: i64,
    pub captcha_ttl_sec: i64,
    pub captcha_max_attempts: i32,
    pub dev_return_code: bool,
    // 影视元数据填充（发布资源时按分类条件启用）
    pub douban_provider: String,
    pub douban_api_base: Option<String>,
    pub douban_api_key: Option<String>,
    pub metadata_rate_max: u32,
}

fn req(key: &str) -> Result<String> {
    env::var(key).map_err(|_| anyhow!("缺少必填环境变量 {key}"))
}

fn opt(key: &str) -> Option<String> {
    env::var(key).ok().filter(|s| !s.trim().is_empty())
}

fn num<T: std::str::FromStr>(key: &str, default: T) -> Result<T> {
    match opt(key) {
        Some(v) => v
            .parse::<T>()
            .map_err(|_| anyhow!("环境变量 {key} 值无效: {v}")),
        None => Ok(default),
    }
}

fn flag(key: &str, default: bool) -> Result<bool> {
    match opt(key) {
        Some(v) => match v.to_ascii_lowercase().as_str() {
            "1" | "true" | "yes" | "on" => Ok(true),
            "0" | "false" | "no" | "off" => Ok(false),
            _ => bail!("环境变量 {key} 值无效: {v}"),
        },
        None => Ok(default),
    }
}

impl Env {
    pub fn from_env() -> Result<Self> {
        let app_env = opt("APP_ENV").unwrap_or_else(|| "development".into());
        let production = app_env == "production";

        let database_url = req("DATABASE_URL").context("DATABASE_URL 指向应用运行时账号（panyou_app_*）")?;
        let jwt_access_secret = req("JWT_ACCESS_SECRET")?;
        let jwt_refresh_secret = req("JWT_REFRESH_SECRET")?;
        let secret_raw = req("SECRET_ENC_KEY")?;

        if production {
            for (k, v) in [
                ("JWT_ACCESS_SECRET", &jwt_access_secret),
                ("JWT_REFRESH_SECRET", &jwt_refresh_secret),
                ("SECRET_ENC_KEY", &secret_raw),
                ("DATABASE_URL", &database_url),
            ] {
                if v.contains("CHANGE_ME") || v.len() < 16 {
                    bail!("生产模式下 {k} 仍为示例值，拒绝启动");
                }
            }
        }

        let decoded = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(secret_raw.trim())
            .or_else(|_| base64::engine::general_purpose::STANDARD_NO_PAD.decode(secret_raw.trim()))
            .ok();
        let key_bytes: Vec<u8> = match decoded {
            Some(b) if b.len() == 32 => b,
            _ if secret_raw.len() == 32 => secret_raw.as_bytes().to_vec(),
            _ => bail!("SECRET_ENC_KEY 必须是 32 字节 base64 或 32 字符的密钥"),
        };
        let mut secret_enc_key = [0u8; 32];
        secret_enc_key.copy_from_slice(&key_bytes);

        let cors_origins = opt("CORS_ORIGINS")
            .unwrap_or_else(|| "http://localhost:5173,http://localhost:5181,http://localhost:8080".into())
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let smtp_host = opt("SMTP_HOST");
        if production && smtp_host.is_none() {
            bail!("生产模式必须配置 SMTP_HOST，否则无法发送邮箱验证码");
        }
        let smtp_starttls = flag("SMTP_STARTTLS", true)?;
        let dev_return_code = !production && flag("DEV_RETURN_CODE", true)?;

        let douban_provider = opt("DOUBAN_PROVIDER")
            .unwrap_or_else(|| "builtin".into())
            .to_ascii_lowercase();
        if !["builtin", "mobile", "custom"].contains(&douban_provider.as_str()) {
            bail!("DOUBAN_PROVIDER 只能是 builtin / mobile / custom");
        }
        let douban_api_base = opt("DOUBAN_API_BASE");
        if douban_provider == "custom" && douban_api_base.is_none() {
            bail!("DOUBAN_PROVIDER=custom 时必须配置 DOUBAN_API_BASE");
        }
        // 演示数据开关：生产模式默认关闭，避免演示账号/演示资源进入线上库
        let seed_demo = flag("SEED_DEMO", !production)?;
        // mobile 直连豆瓣移动端内部接口，需显式声明已知悉合规风险
        if production && douban_provider == "mobile" {
            bail!("生产模式禁止 DOUBAN_PROVIDER=mobile（豆瓣禁止爬虫采集，请改用自建服务或商务授权）");
        }

        Ok(Self {
            database_url,
            migrate_database_url: opt("MIGRATE_DATABASE_URL"),
            api_port: num("API_PORT", 3001u16)?,
            app_env,
            cors_origins,
            jwt_access_secret,
            jwt_refresh_secret,
            jwt_access_ttl_min: num("JWT_ACCESS_TTL_MIN", 15i64)?,
            jwt_refresh_ttl_days: num("JWT_REFRESH_TTL_DAYS", 7i64)?,
            argon2_m_cost: num("ARGON2_M_COST", 19456u32)?,
            argon2_t_cost: num("ARGON2_T_COST", 2u32)?,
            argon2_p_cost: num("ARGON2_P_COST", 1u32)?,
            secret_enc_key,
            rate_limit_auth_max: num("RATE_LIMIT_AUTH_MAX", 30u32)?,
            bootstrap_keeper_name: opt("BOOTSTRAP_KEEPER_NAME"),
            bootstrap_keeper_password: opt("BOOTSTRAP_KEEPER_PASSWORD"),
            seed_demo,
            upload_dir: opt("UPLOAD_DIR").unwrap_or_else(|| "./uploads".into()),
            smtp_host,
            smtp_port: num("SMTP_PORT", 587u16)?,
            smtp_user: opt("SMTP_USER"),
            smtp_password: opt("SMTP_PASSWORD"),
            smtp_starttls,
            mail_from: opt("MAIL_FROM").unwrap_or_else(|| "no-reply@panyou.local".into()),
            mail_from_name: opt("MAIL_FROM_NAME").unwrap_or_else(|| "盘友圈".into()),
            mail_subject: opt("MAIL_SUBJECT").unwrap_or_else(|| "盘友圈邮箱验证码".into()),
            mail_outbox_dir: opt("MAIL_OUTBOX_DIR"),
            email_code_ttl_sec: num("EMAIL_CODE_TTL_SEC", 600i64)?,
            email_code_cooldown_sec: num("EMAIL_CODE_COOLDOWN_SEC", 60i64)?,
            email_code_max_attempts: num("EMAIL_CODE_MAX_ATTEMPTS", 5i32)?,
            email_code_ip_cooldown_sec: num("EMAIL_CODE_IP_COOLDOWN_SEC", 60i64)?,
            email_code_ip_ban_max: num("EMAIL_CODE_IP_BAN_MAX", 5u32)?,
            email_code_ip_ban_window_sec: num("EMAIL_CODE_IP_BAN_WINDOW_SEC", 900i64)?,
            captcha_ttl_sec: num("CAPTCHA_TTL_SEC", 120i64)?,
            captcha_max_attempts: num("CAPTCHA_MAX_ATTEMPTS", 5i32)?,
            dev_return_code,
            douban_provider,
            douban_api_base,
            douban_api_key: opt("DOUBAN_API_KEY"),
            metadata_rate_max: num("METADATA_RATE_MAX", 30u32)?,
        })
    }

    pub fn is_production(&self) -> bool {
        self.app_env == "production"
    }
}
