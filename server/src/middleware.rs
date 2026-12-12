use crate::{
    error::{AppError, AppResult},
    jwt,
    models::{Role, UserRow, UserStatus},
    state::AppState,
};
use axum::{
    extract::{FromRequestParts, Request, State},
    http::{header, request::Parts},
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::time::Duration;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct CurrentUser {
    pub id: Uuid,
    pub username: String,
    pub role: Role,
    pub status: UserStatus,
    pub must_change_password: bool,
}

impl<S> FromRequestParts<S> for CurrentUser
where
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        parts
            .extensions
            .get::<CurrentUser>()
            .cloned()
            .ok_or(AppError::Unauthorized)
    }
}

/// 可选登录提取：游客时得到 None（用于浏览上报等公开接口感知登录态）
impl<S> axum::extract::OptionalFromRequestParts<S> for CurrentUser
where
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        _state: &S,
    ) -> Result<Option<Self>, Self::Rejection> {
        Ok(parts.extensions.get::<CurrentUser>().cloned())
    }
}

/// 可选认证中间件：有有效 access token 就注入 CurrentUser，没有也放行。
/// 需要登录的接口通过 CurrentUser extractor 自行拒绝；这样公开接口也能感知 VIP。
pub async fn auth_mw(State(st): State<AppState>, mut req: Request, next: Next) -> Response {
    let token = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.to_string());

    if let Some(tok) = token {
        match jwt::verify(&tok, &st.env.jwt_access_secret) {
            Ok(claims) if claims.typ == "access" => {
                if let Ok(uid) = Uuid::parse_str(&claims.sub) {
                    match sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
                        .bind(uid)
                        .fetch_one(&st.pool)
                        .await
                    {
                        Ok(u) => {
                            if u.deleted_at.is_some() {
                                return AppError::Unauthorized.into_response();
                            }
                            if u.status != UserStatus::Active {
                                return AppError::AccountSuspended.into_response();
                            }
                            // 在线心跳：每 30 秒最多写一次，避免每个请求都更新
                            let _ = sqlx::query(
                                "INSERT INTO active_sessions (user_id, last_seen) VALUES ($1, now()) \
                                 ON CONFLICT (user_id) DO UPDATE SET last_seen = now() \
                                 WHERE active_sessions.last_seen < now() - interval '30 seconds'",
                            )
                            .bind(u.id)
                            .execute(&st.pool)
                            .await;
                            // 每次从库里读，保证降级 / 封禁即时生效，不信任 token 里的 role
                            req.extensions_mut().insert(CurrentUser {
                                id: u.id,
                                username: u.username,
                                role: u.role,
                                status: u.status,
                                must_change_password: u.must_change_password,
                            });
                        }
                        Err(_) => return AppError::Unauthorized.into_response(),
                    }
                }
            }
            Err(AppError::TokenExpired) => return AppError::TokenExpired.into_response(),
            _ => { /* 无效 token 视为游客 */ }
        }
    }
    next.run(req).await
}

pub async fn require_admin_mw(req: Request, next: Next) -> Response {
    match req.extensions().get::<CurrentUser>() {
        Some(u) if u.role == Role::Admin => next.run(req).await,
        Some(_) => AppError::Forbidden.into_response(),
        None => AppError::Unauthorized.into_response(),
    }
}

pub async fn require_moderator_mw(req: Request, next: Next) -> Response {
    match req.extensions().get::<CurrentUser>() {
        Some(u) if u.role == Role::Admin || u.role == Role::Moderator => next.run(req).await,
        Some(_) => AppError::Forbidden.into_response(),
        None => AppError::Unauthorized.into_response(),
    }
}

pub fn client_ip(req: &Request) -> Option<String> {
    req.headers()
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

pub async fn rate_limit_mw(State(st): State<AppState>, req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let is_auth = path.ends_with("/auth/login")
        || path.ends_with("/auth/register")
        || path.ends_with("/auth/refresh")
        || path.ends_with("/auth/email/send-code")
        || path.ends_with("/auth/captcha");
    let is_sensitive = path.contains("/redeem") || path.ends_with("/checkins");
    let is_admin = path.contains("/admin/");

    let (max, window) = if is_auth {
        (st.env.rate_limit_auth_max, Duration::from_secs(60))
    } else if is_sensitive {
        (30, Duration::from_secs(60))
    } else if is_admin {
        (180, Duration::from_secs(60))
    } else {
        return next.run(req).await;
    };

    let ip = client_ip(&req).unwrap_or_else(|| "local".into());
    let key = format!("{ip}:{path}");
    if !st.limiter.check(&key, max, window) {
        return AppError::RateLimited.into_response();
    }
    next.run(req).await
}

/// 登录后强制改密守卫：未改密的管理员只能访问改密 / 登出 / me。
pub fn guard_password_changed(user: &CurrentUser, path: &str) -> AppResult<()> {
    if !user.must_change_password {
        return Ok(());
    }
    let allowed = path.contains("/auth/change-password")
        || path.contains("/auth/logout")
        || path.ends_with("/me")
        || path.contains("/auth/refresh");
    if allowed {
        Ok(())
    } else {
        Err(AppError::PasswordChangeRequired)
    }
}
