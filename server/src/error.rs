use axum::{http::StatusCode, response::{IntoResponse, Response}, Json};
use serde_json::{json, Value};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("未登录或令牌无效")]
    Unauthorized,
    #[error("登录已过期，请重新登录")]
    TokenExpired,
    #[error("没有权限执行此操作")]
    Forbidden,
    #[error("资源不存在")]
    NotFound,
    #[error("{0}")]
    Validation(String),
    #[error("{0}")]
    BadRequest(String),
    #[error("{0}")]
    Conflict(String),
    #[error("积分不足")]
    InsufficientPoints { shortfall: i32 },
    #[error("该资源需要 VIP 才能解锁")]
    VipRequired,
    #[error("资源尚未通过审核")]
    ResourceNotApproved,
    #[error("到期时间必须晚于当前时间")]
    InvalidVipUntil,
    #[error("今天已经签到过了")]
    AlreadyCheckedIn,
    #[error("用户名已被占用")]
    DuplicateUsername,
    #[error("该用户名为系统保留名，不可使用")]
    ReservedUsername,
    #[error("账号已被封禁")]
    AccountSuspended,
    #[error("请求过于频繁，请稍后再试")]
    RateLimited,
    /// 带自定义文案的限流（如 IP 发码风控），HTTP 429
    #[error("{0}")]
    TooManyRequests(String),
    #[error("系统必须保留至少一名有效管理员")]
    LastAdminProtected,
    #[error("首次登录需要修改密码")]
    PasswordChangeRequired,
    #[error("数据库错误")]
    Db(#[source] sqlx::Error),
    #[error("内部错误: {0}")]
    Internal(String),
}

impl AppError {
    fn parts(&self) -> (StatusCode, &'static str, String, Value) {
        match self {
            Self::Unauthorized => (StatusCode::UNAUTHORIZED, "UNAUTHORIZED", self.to_string(), json!({})),
            Self::TokenExpired => (StatusCode::UNAUTHORIZED, "TOKEN_EXPIRED", self.to_string(), json!({})),
            Self::Forbidden => (StatusCode::FORBIDDEN, "FORBIDDEN", self.to_string(), json!({})),
            Self::NotFound => (StatusCode::NOT_FOUND, "NOT_FOUND", self.to_string(), json!({})),
            Self::Validation(m) => (StatusCode::BAD_REQUEST, "VALIDATION_FAILED", m.clone(), json!({})),
            Self::BadRequest(m) => (StatusCode::BAD_REQUEST, "BAD_REQUEST", m.clone(), json!({})),
            Self::Conflict(m) => (StatusCode::CONFLICT, "CONFLICT", m.clone(), json!({})),
            Self::InsufficientPoints { shortfall } => (
                StatusCode::PAYMENT_REQUIRED,
                "INSUFFICIENT_POINTS",
                self.to_string(),
                json!({ "shortfall": shortfall }),
            ),
            Self::VipRequired => (StatusCode::UNPROCESSABLE_ENTITY, "VIP_REQUIRED", self.to_string(), json!({})),
            Self::ResourceNotApproved => (StatusCode::UNPROCESSABLE_ENTITY, "RESOURCE_NOT_APPROVED", self.to_string(), json!({})),
            Self::InvalidVipUntil => (StatusCode::UNPROCESSABLE_ENTITY, "INVALID_VIP_UNTIL", self.to_string(), json!({})),
            Self::AlreadyCheckedIn => (StatusCode::CONFLICT, "ALREADY_CHECKED_IN", self.to_string(), json!({})),
            Self::DuplicateUsername => (StatusCode::CONFLICT, "DUPLICATE_USERNAME", self.to_string(), json!({})),
            Self::ReservedUsername => (StatusCode::FORBIDDEN, "RESERVED_USERNAME", self.to_string(), json!({})),
            Self::AccountSuspended => (StatusCode::FORBIDDEN, "ACCOUNT_SUSPENDED", self.to_string(), json!({})),
            Self::RateLimited => (StatusCode::TOO_MANY_REQUESTS, "RATE_LIMITED", self.to_string(), json!({})),
            Self::TooManyRequests(m) => (StatusCode::TOO_MANY_REQUESTS, "RATE_LIMITED", m.clone(), json!({})),
            Self::LastAdminProtected => (StatusCode::UNPROCESSABLE_ENTITY, "LAST_ADMIN_PROTECTED", self.to_string(), json!({})),
            Self::PasswordChangeRequired => (StatusCode::FORBIDDEN, "PASSWORD_CHANGE_REQUIRED", self.to_string(), json!({})),
            Self::Db(e) => {
                tracing::error!(error = %e, "database error");
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL", "服务暂时不可用".into(), json!({}))
            }
            Self::Internal(m) => {
                tracing::error!(error = %m, "internal error");
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL", "服务暂时不可用".into(), json!({}))
            }
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message, details) = self.parts();
        (
            status,
            Json(json!({ "error": { "code": code, "message": message, "details": details } })),
        )
            .into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        Self::Db(e)
    }
}

impl From<anyhow::Error> for AppError {
    fn from(e: anyhow::Error) -> Self {
        Self::Internal(e.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;

/// 判断是否为唯一约束冲突，用于把 DB 约束翻译成业务错误码。
pub fn is_unique_violation(e: &sqlx::Error, constraint: &str) -> bool {
    match e {
        sqlx::Error::Database(db) => db.is_unique_violation() && db.constraint() == Some(constraint),
        _ => false,
    }
}

/// 读取约束名（自由函数，避免给外部类型加 inherent impl）。
pub fn constraint_name(e: &sqlx::Error) -> Option<&str> {
    match e {
        sqlx::Error::Database(db) => db.constraint(),
        _ => None,
    }
}
