pub mod admin;
pub mod auth;
pub mod catalog;
pub mod engagement;
pub mod links;
pub mod me;
pub mod metadata;
pub mod moderator;
pub mod notifications;
pub mod points;
pub mod requests;
pub mod resources;
pub mod uploads;

use crate::{
    error::{AppError, AppResult},
    middleware::{auth_mw, rate_limit_mw, require_admin_mw, require_moderator_mw, CurrentUser},
    models::PointReason,
    state::AppState,
};
use axum::{
    http::{header, HeaderValue, Method, StatusCode},
    middleware,
    routing::{delete, get, patch, post},
    Json, Router,
};
use axum::extract::DefaultBodyLimit;
use chrono::Utc;
use serde_json::{json, Value};
use sqlx::{PgPool, Postgres, Transaction};
use std::time::Duration;
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    limit::RequestBodyLimitLayer,
    timeout::TimeoutLayer,
    trace::TraceLayer,
};
use uuid::Uuid;

pub fn router(st: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
        .allow_credentials(true)
        .allow_origin(allow_origins(&st.env.cors_origins));

    let admin = Router::new()
        .route("/stats", get(admin::stats))
        .route("/online-users", get(admin::online_users))
        .route("/users", get(admin::list_users))
        .route("/users/{id}", get(admin::get_user).patch(admin::update_user))
        .route("/users/{id}/role", patch(admin::set_role))
        .route("/users/{id}/permissions", get(admin::get_permissions).put(admin::set_permissions))
        .route("/users/{id}/vip", post(admin::grant_vip))
        .route("/vip/grants", get(admin::list_vip_grants))
        .route("/resources", get(admin::list_resources))
        .route("/resources/{id}", patch(admin::update_resource).delete(admin::delete_resource))
        .route("/resources/{id}/review", post(admin::review_resource))
        .route("/resources/{id}/restore", post(admin::restore_resource))
        .route("/settings", get(admin::get_settings).put(admin::update_settings))
        .route("/notifications", get(notifications::admin_list).post(notifications::admin_create))
        .route("/notifications/{id}", axum::routing::patch(notifications::admin_update).delete(notifications::admin_delete))
        .route("/requests", get(admin::list_requests))
        .route("/requests/{id}", patch(admin::update_request).delete(admin::delete_request))
        .route("/requests/{id}/close", post(admin::close_request))
        .route("/requests/{id}/restore", post(admin::restore_request))
        .route("/replies/{id}", delete(admin::delete_reply))
        .route("/reports", get(admin::list_reports))
        .route("/reports/{id}/resolve", post(admin::resolve_report))
        .route("/audit-logs", get(admin::list_audit_logs))
        .route("/bulk/vip", post(admin::bulk_vip))
        .layer(middleware::from_fn(require_admin_mw));

    let moderator = Router::new()
        .route("/resources/pending", get(moderator::pending_resources))
        .route("/resources/{id}/review", post(moderator::review_resource))
        .route("/reports", get(moderator::list_reports))
        .route("/reports/{id}/resolve", post(moderator::resolve_report))
        .layer(middleware::from_fn(require_moderator_mw));

    let api = Router::new()
        .route("/health", get(health))
        .route("/auth/captcha", get(auth::captcha))
        .route("/auth/email/send-code", post(auth::send_code))
        .route("/auth/register", post(auth::register))
        .route("/auth/login", post(auth::login))
        .route("/auth/refresh", post(auth::refresh))
        .route("/auth/logout", post(auth::logout))
        .route("/auth/change-password", post(auth::change_password))
        .route("/auth/delete-account/send-code", post(auth::delete_account_send_code))
        .route("/auth/delete-account", post(auth::delete_account))
        .route("/me", get(me::get_me).patch(me::update_me))
        .route("/me/avatar", post(uploads::upload_avatar).delete(uploads::delete_avatar))
        .route("/uploads/avatars/{file}", get(uploads::serve_avatar))
        .route("/me/points/ledger", get(me::ledger))
        .route("/me/stats", get(me::stats))
        .route("/me/favorites", get(me::favorites))
        .route("/me/resources", get(me::my_resources))
        .route("/me/resources/{id}", get(me::my_resource_detail))
        .route("/me/requests", get(me::my_requests))
        .route("/me/redemptions", get(me::redemptions))
        .route("/me/invite", get(me::invite))
        .route("/me/notifications", get(notifications::my_list))
        .route("/me/notifications/unread", get(notifications::my_unread_count))
        .route("/me/notifications/read-all", axum::routing::post(notifications::my_mark_all_read))
        .route("/me/notifications/{id}/read", axum::routing::post(notifications::my_mark_read))
        .route("/categories", get(catalog::categories))
        .route("/vip/plans", get(catalog::plans))
        .route("/tasks", get(catalog::tasks))
        .route("/leaderboard", get(catalog::leaderboard))
        .route("/stats", get(catalog::stats))
        .route("/metadata/config", get(metadata::config))
        .route("/metadata/search", get(metadata::search))
        .route("/metadata/image", get(metadata::image))
        .route("/metadata/{id}", get(metadata::detail))
        .route("/notifications/public", get(notifications::public_list))
        .route("/notifications", get(notifications::list))
        .route("/notifications/unread", get(notifications::unread_count))
        .route("/notifications/read-all", axum::routing::post(notifications::mark_all_read))
        .route("/notifications/{id}", get(notifications::public_detail))
        .route("/notifications/{id}/read", axum::routing::post(notifications::mark_read))
        .route("/resources", get(resources::list).post(resources::create))
        .route("/resources/{id}", get(resources::detail).put(resources::update).delete(resources::delete_own))
        .route("/resources/{id}/favorite", post(resources::favorite).delete(resources::unfavorite))
        .route("/resources/{id}/redeem", post(resources::redeem))
        .route("/resources/{id}/report", post(resources::report))
        .route("/resources/{id}/view", post(engagement::record_view))
        .route("/resources/{id}/comments", get(engagement::comments).post(engagement::create_comment))
        .route("/comments/{id}", axum::routing::delete(engagement::delete_comment))
        .route("/comments/{id}/like", axum::routing::post(engagement::toggle_comment_like))
        .route("/search/trending", get(engagement::trending))
        .route("/rank/views", get(engagement::view_rank))
        .route("/requests", get(requests::list).post(requests::create))
        .route("/requests/{id}", get(requests::detail).delete(requests::delete_own))
        .route("/requests/{id}/replies", post(requests::reply))
        .route("/requests/{id}/adopt", post(requests::adopt))
        .route("/replies/{id}/like", post(requests::like_reply))
        .route("/links/categories", get(links::categories))
        .route("/links", get(links::list).post(links::create))
        .route("/links/{id}", get(links::detail).patch(links::update).delete(links::delete))
        .route("/links/{id}/click", post(links::click))
        .route("/me/links", get(links::my_links))
        .route("/checkins/calendar", get(points::calendar))
        .route("/checkins", post(points::checkin))
        .nest("/admin", admin)
        .nest("/moderator", moderator);

    let st_for_layers = st.clone();
    Router::new()
        .nest("/api/v1", api)
        .layer(middleware::from_fn_with_state(st.clone(), auth_mw))
        .layer(middleware::from_fn_with_state(st.clone(), rate_limit_mw))
        // Json extractor 自带 2 MB 默认上限，必须用 DefaultBodyLimit 显式覆盖；
        // 24 MB：给 20 MB 富文本正文留 JSON 转义/表单开销。
        .layer(DefaultBodyLimit::max(24 * 1024 * 1024))
        .layer(RequestBodyLimitLayer::new(25 * 1024 * 1024))
        .layer(TimeoutLayer::with_status_code(StatusCode::REQUEST_TIMEOUT, Duration::from_secs(20)))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(st_for_layers)
}

fn allow_origins(origins: &[String]) -> AllowOrigin {
    let values: Vec<HeaderValue> = origins.iter().filter_map(|o| o.parse().ok()).collect();
    if values.is_empty() {
        AllowOrigin::any()
    } else {
        AllowOrigin::list(values)
    }
}

async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "time": Utc::now().to_rfc3339(), "service": "panyou-server" }))
}

// ---------------------------------------------------------------- 公共助手
pub async fn record_audit(
    pool: &PgPool,
    actor: Option<Uuid>,
    action: &str,
    target_type: Option<&str>,
    target_id: Option<Uuid>,
    ip: Option<String>,
    meta: Value,
) {
    let r = sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip, meta) \
         VALUES ($1,$2,$3,$4,$5,$6)",
    )
    .bind(actor)
    .bind(action)
    .bind(target_type)
    .bind(target_id)
    .bind(ip)
    .bind(meta)
    .execute(pool)
    .await;
    if let Err(e) = r {
        tracing::warn!(error = %e, "写入审计日志失败");
    }
}

/// 唯一的积分变更入口：改余额 + 重算等级 + 写流水，必须在同一事务内调用。
pub async fn change_points(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    delta: i32,
    reason: PointReason,
    ref_type: Option<&str>,
    ref_id: Option<Uuid>,
    memo: Option<&str>,
) -> AppResult<i32> {
    let (balance,): (i32,) = sqlx::query_as(
        "UPDATE users SET points = points + $1, updated_at = now() \
         WHERE id = $2 RETURNING points",
    )
    .bind(delta)
    .bind(user_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.constraint().is_some() => {
            AppError::BadRequest("积分余额不足或操作非法".into())
        }
        _ => AppError::Db(e),
    })?;

    let (level, title) = level_from_points(balance);
    sqlx::query("UPDATE users SET level = $1, title = $2 WHERE id = $3")
        .bind(level)
        .bind(title)
        .bind(user_id)
        .execute(&mut **tx)
        .await?;

    sqlx::query(
        "INSERT INTO point_ledger (user_id, delta, reason, balance_after, ref_type, ref_id, memo) \
         VALUES ($1,$2,$3,$4,$5,$6,$7)",
    )
    .bind(user_id)
    .bind(delta)
    .bind(reason)
    .bind(balance)
    .bind(ref_type)
    .bind(ref_id)
    .bind(memo)
    .execute(&mut **tx)
    .await?;

    Ok(balance)
}

pub fn level_from_points(points: i32) -> (i16, &'static str) {
    match points {
        0..=99 => (1, "新朋友"),
        100..=499 => (2, "资源探索者"),
        500..=1499 => (3, "分享爱好者"),
        1500..=4999 => (4, "分享达人"),
        _ => (5, "盘友圈元老"),
    }
}

pub fn require_login(user: &Option<CurrentUser>) -> AppResult<CurrentUser> {
    user.clone().ok_or(AppError::Unauthorized)
}

/// 读取用户对某项功能的权限；无记录时默认全部允许。
/// 管理员/版主不受限制。
pub async fn user_can(
    st: &AppState,
    user: &CurrentUser,
    key: &str,
) -> AppResult<bool> {
    if user.role != crate::models::Role::User {
        return Ok(true);
    }
    let sql = format!("SELECT {key} FROM user_permissions WHERE user_id = $1");
    let allowed: Option<bool> = sqlx::query_scalar(&sql)
        .bind(user.id)
        .fetch_optional(&st.pool)
        .await?;
    Ok(allowed.unwrap_or(true))
}

/// 功能被禁用时返回统一错误。
pub fn permission_denied(feature: &str) -> AppError {
    AppError::Validation(format!("你的账号已被限制「{feature}」功能，请联系管理员"))
}

pub fn ip_from_headers(headers: &axum::http::HeaderMap) -> Option<String> {
    headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// 动态 SQL 中按对外 id（legacy_key 或 uuid）过滤
pub fn push_public_id<'a>(
    qb: &mut sqlx::QueryBuilder<'a, Postgres>,
    alias: &str,
    id: &str,
) {
    qb.push(" (");
    qb.push(alias);
    qb.push(".legacy_key = ");
    qb.push_bind(id.to_string());
    qb.push(" OR ");
    qb.push(alias);
    qb.push(".id::text = ");
    qb.push_bind(id.to_string());
    qb.push(") ");
}
