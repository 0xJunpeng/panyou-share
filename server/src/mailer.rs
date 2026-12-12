//! 邮箱验证码发送适配器。
//!
//! - 配置了 `SMTP_HOST`：通过 lettre 异步 SMTP（STARTTLS / 隐式 TLS）真实发信。
//! - 未配置：进入**开发模式**，把邮件写入 outbox 目录并打日志，接口可返回 devCode，
//!   这样直接 `docker compose up -d` 无需任何外部服务就能跑通完整注册流程。
//! - 生产模式在 `Env::from_env()` 已强制要求 SMTP_HOST，不会走到开发分支。

use crate::{
    env::Env,
    error::{AppError, AppResult},
};
use lettre::{
    message::{header::ContentType, Mailbox},
    transport::smtp::{
        authentication::Credentials,
        client::{Tls, TlsParameters},
    },
    Address, AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
};
use std::{fs, path::PathBuf};
use tracing::{info, warn};

#[derive(Clone, Debug)]
pub struct Mailer {
    pub smtp_host: Option<String>,
    pub smtp_port: u16,
    pub smtp_user: Option<String>,
    pub smtp_password: Option<String>,
    pub smtp_starttls: bool,
    pub from: String,
    pub from_name: String,
    pub subject: String,
    pub outbox_dir: Option<PathBuf>,
}

impl Mailer {
    pub fn from_env(env: &Env) -> Self {
        Self {
            smtp_host: env.smtp_host.clone(),
            smtp_port: env.smtp_port,
            smtp_user: env.smtp_user.clone(),
            smtp_password: env.smtp_password.clone(),
            smtp_starttls: env.smtp_starttls,
            from: env.mail_from.clone(),
            from_name: env.mail_from_name.clone(),
            subject: env.mail_subject.clone(),
            outbox_dir: env.mail_outbox_dir.as_ref().map(PathBuf::from),
        }
    }

    pub fn is_dev_mode(&self) -> bool {
        self.smtp_host.is_none()
    }

    fn build_message(&self, email: &str, code: &str, ttl_min: i64, scene: &str) -> AppResult<Message> {
        let from_addr: Address = self
            .from
            .parse()
            .map_err(|_| AppError::Internal("MAIL_FROM 不是合法邮箱地址".into()))?;
        let to_addr: Address = email
            .parse()
            .map_err(|_| AppError::Validation("邮箱格式不正确".into()))?;
        let body = format!(
            "你好，\n\n你正在{scene}，邮箱验证码是：{code}\n\n验证码 {ttl_min} 分钟内有效，请勿转发给他人。\n如果不是本人操作，请忽略这封邮件。\n\n—— 盘友圈"
        );
        Message::builder()
            .from(Mailbox::new(Some(self.from_name.clone()), from_addr))
            .to(Mailbox::new(None, to_addr))
            .subject(self.subject.clone())
            .header(ContentType::TEXT_PLAIN)
            .body(body)
            .map_err(|e| AppError::Internal(format!("构建邮件失败: {e}")))
    }

    /// 注册验证码（保持原有调用点不变）
    pub async fn send_code(&self, email: &str, code: &str, ttl_sec: i64) -> AppResult<()> {
        self.send_code_scene(email, code, ttl_sec, "注册盘友圈").await
    }

    /// 发送指定场景的验证码。开发模式不依赖任何外部服务，永远不会因网络失败而阻断流程。
    pub async fn send_code_scene(&self, email: &str, code: &str, ttl_sec: i64, scene: &str) -> AppResult<()> {
        let ttl_min = (ttl_sec / 60).max(1);
        let msg = self.build_message(email, code, ttl_min, scene)?;

        let Some(host) = self.smtp_host.clone() else {
            // 开发模式：日志 + outbox 文件；接口由 handler 决定是否在响应中带 devCode
            info!(target: "panyou::mail", to = %email, code = %code, "开发模式邮件验证码（未配置 SMTP_HOST）");
            self.write_outbox(email, code, ttl_min);
            return Ok(());
        };

        let mut builder =
            AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(host.clone()).port(self.smtp_port);
        let params = TlsParameters::new_rustls(host.clone())
            .map_err(|e| AppError::Internal(format!("SMTP TLS 参数错误: {e}")))?;
        builder = builder.tls(if self.smtp_starttls {
            Tls::Required(params) // STARTTLS
        } else {
            Tls::Wrapper(params) // 隐式 TLS（常见 465 端口）
        });
        if let (Some(u), Some(p)) = (&self.smtp_user, &self.smtp_password) {
            builder = builder.credentials(Credentials::new(u.clone(), p.clone()));
        }
        let transport = builder.build();
        transport
            .send(msg)
            .await
            .map_err(|e| AppError::Internal(format!("邮件发送失败: {e}")))?;
        info!(target: "panyou::mail", to = %email, "验证码邮件已发送");
        Ok(())
    }

    fn write_outbox(&self, email: &str, code: &str, ttl_min: i64) {
        let Some(dir) = &self.outbox_dir else { return };
        if let Err(e) = fs::create_dir_all(dir) {
            warn!(error = %e, "outbox 目录创建失败（不影响开发模式发码）");
            return;
        }
        let file = dir.join(format!(
            "{}-{}.eml",
            chrono::Utc::now().format("%Y%m%dT%H%M%S"),
            email.replace(['@', '.'], "_")
        ));
        let content = format!(
            "From: {} <{}>\r\nTo: <{}>\r\nSubject: {}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n盘友圈邮箱验证码：{}（{} 分钟内有效）\r\n",
            self.from_name, self.from, email, self.subject, code, ttl_min
        );
        if let Err(e) = fs::write(&file, content) {
            warn!(error = %e, path = %file.display(), "outbox 写入失败（不影响开发模式发码）");
        }
    }
}
