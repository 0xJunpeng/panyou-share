//! 消息通知：管理员发布，全员可查看；置顶优先；已读状态按用户记录。
use crate::{
    error::{AppError, AppResult},
    html_util::sanitize_html,
    middleware::CurrentUser,
    state::AppState,
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationDto {
    pub id: String,
    pub title: String,
    pub body: String,
    pub pinned: bool,
    pub read: bool,
    pub author: String,
    pub time: String,
}

#[derive(Debug, FromRow)]
struct NotificationRow {
    id: Uuid,
    title: String,
    body: String,
    pinned: bool,
    author_nickname: String,
    created_at: chrono::DateTime<chrono::Utc>,
    read_at: Option<chrono::DateTime<chrono::Utc>>,
}

fn to_dto(r: NotificationRow) -> NotificationDto {
    NotificationDto {
        id: r.id.to_string(),
        title: r.title,
        body: r.body,
        pinned: r.pinned,
        read: r.read_at.is_some(),
        author: r.author_nickname,
        time: r.created_at.format("%m-%d %H:%M").to_string(),
    }
}

/// 首页公开展示：游客也能看，最多 5 条（置顶优先）
pub async fn public_list(
    State(st): State<AppState>,
) -> AppResult<Json<Vec<NotificationDto>>> {
    let rows = sqlx::query_as::<_, NotificationRow>(
        "SELECT n.id, n.title, n.body, n.pinned, u.nickname AS author_nickname, n.created_at, \
         NULL::timestamptz AS read_at FROM notifications n JOIN users u ON u.id = n.author_id \
         WHERE n.deleted_at IS NULL ORDER BY n.pinned DESC, n.created_at DESC LIMIT 5",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows.into_iter().map(to_dto).collect()))
}

/// 单条通知详情：游客也可读（首页/消息列表点击进入详情页）
pub async fn public_detail(
    State(st): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<NotificationDto>> {
    let row = sqlx::query_as::<_, NotificationRow>(
        "SELECT n.id, n.title, n.body, n.pinned, u.nickname AS author_nickname, n.created_at, \
         NULL::timestamptz AS read_at FROM notifications n JOIN users u ON u.id = n.author_id \
         WHERE n.id::text = $1 AND n.deleted_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(to_dto(row)))
}

/// 全员可见的通知列表（置顶优先，未读在前其次按时间）
pub async fn list(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<NotificationDto>>> {
    let rows = sqlx::query_as::<_, NotificationRow>(
        "SELECT n.id, n.title, n.body, n.pinned, u.nickname AS author_nickname, n.created_at, \
         r.read_at FROM notifications n JOIN users u ON u.id = n.author_id \
         LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = $1 \
         WHERE n.deleted_at IS NULL ORDER BY n.pinned DESC, n.created_at DESC",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows.into_iter().map(to_dto).collect()))
}

/// 未读数量（铃铛红点）
pub async fn unread_count(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    // 铃铛总数 = 站务公告未读 + 我的互动消息未读
    let n: i64 = sqlx::query_scalar(
        "SELECT (SELECT count(*) FROM notifications n WHERE n.deleted_at IS NULL \
                 AND NOT EXISTS (SELECT 1 FROM notification_reads r \
                                 WHERE r.notification_id = n.id AND r.user_id = $1)) \
              + (SELECT count(*) FROM user_notifications u \
                 WHERE u.recipient_id = $1 AND u.read_at IS NULL)",
    )
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(json!({ "count": n })))
}

pub async fn mark_read(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let nid: Uuid = sqlx::query_scalar(
        "SELECT id FROM notifications WHERE id::text = $1 AND deleted_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    sqlx::query(
        "INSERT INTO notification_reads (user_id, notification_id) VALUES ($1,$2) \
         ON CONFLICT DO NOTHING",
    )
    .bind(user.id)
    .bind(nid)
    .execute(&st.pool)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn mark_all_read(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query(
        "INSERT INTO notification_reads (user_id, notification_id) \
         SELECT $1, id FROM notifications WHERE deleted_at IS NULL ON CONFLICT DO NOTHING",
    )
    .bind(user.id)
    .execute(&st.pool)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

// ---------------- 管理端 ----------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNotificationReq {
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub pinned: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNotificationReq {
    pub title: Option<String>,
    pub body: Option<String>,
    pub pinned: Option<bool>,
}

pub async fn admin_list(
    State(st): State<AppState>,
    _user: CurrentUser,
) -> AppResult<Json<Vec<NotificationDto>>> {
    let rows = sqlx::query_as::<_, NotificationRow>(
        "SELECT n.id, n.title, n.body, n.pinned, u.nickname AS author_nickname, n.created_at, \
         NULL::timestamptz AS read_at FROM notifications n JOIN users u ON u.id = n.author_id \
         WHERE n.deleted_at IS NULL ORDER BY n.pinned DESC, n.created_at DESC",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows.into_iter().map(to_dto).collect()))
}

pub async fn admin_create(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreateNotificationReq>,
) -> AppResult<Json<NotificationDto>> {
    let title = body.title.trim();
    let text = body.body.trim();
    if title.is_empty() || title.chars().count() > 100 {
        return Err(AppError::Validation("标题长度需为 1–100 字".into()));
    }
    if text.is_empty() || text.len() > 1_500_000 {
        return Err(AppError::Validation(
            "内容过长：单条通知（含图片）请控制在 1.5 MB 以内，图片建议先压缩".into(),
        ));
    }
    let text = sanitize_html(text);
    let row = sqlx::query_as::<_, NotificationRow>(
        "INSERT INTO notifications (author_id, title, body, pinned) VALUES ($1,$2,$3,$4) \
         RETURNING id, title, body, pinned, \
         (SELECT nickname FROM users WHERE id = $1) AS author_nickname, created_at, \
         NULL::timestamptz AS read_at",
    )
    .bind(user.id)
    .bind(title)
    .bind(text)
    .bind(body.pinned)
    .fetch_one(&st.pool)
    .await?;
    crate::routes::record_audit(
        &st.pool,
        Some(user.id),
        "NOTIFICATION_CREATE",
        Some("notification"),
        Some(row.id),
        None,
        json!({ "title": title, "pinned": body.pinned }),
    )
    .await;
    Ok(Json(to_dto(row)))
}

pub async fn admin_update(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<UpdateNotificationReq>,
) -> AppResult<Json<NotificationDto>> {
    let nid: Uuid = sqlx::query_scalar(
        "SELECT id FROM notifications WHERE id::text = $1 AND deleted_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    let title = body.title.as_deref().map(str::trim).filter(|s| !s.is_empty());
    if title.is_some_and(|t| t.chars().count() > 100) {
        return Err(AppError::Validation("标题长度不能超过 100 字".into()));
    }
    let text = body.body.as_deref().map(str::trim).filter(|s| !s.is_empty());
    if text.is_some_and(|t| t.len() > 1_500_000) {
        return Err(AppError::Validation(
            "内容过长：单条通知（含图片）请控制在 1.5 MB 以内，图片建议先压缩".into(),
        ));
    }
    let text = text.map(sanitize_html);
    sqlx::query(
        "UPDATE notifications SET title = COALESCE($2, title), body = COALESCE($3, body), \
         pinned = COALESCE($4, pinned) WHERE id = $1",
    )
    .bind(nid)
    .bind(title)
    .bind(text)
    .bind(body.pinned)
    .execute(&st.pool)
    .await?;
    crate::routes::record_audit(
        &st.pool,
        Some(user.id),
        "NOTIFICATION_UPDATE",
        Some("notification"),
        Some(nid),
        None,
        json!({ "pinned": body.pinned }),
    )
    .await;
    let row = sqlx::query_as::<_, NotificationRow>(
        "SELECT n.id, n.title, n.body, n.pinned, u.nickname AS author_nickname, n.created_at, \
         NULL::timestamptz AS read_at FROM notifications n JOIN users u ON u.id = n.author_id \
         WHERE n.id = $1",
    )
    .bind(nid)
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(to_dto(row)))
}

pub async fn admin_delete(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let nid: Uuid = sqlx::query_scalar("SELECT id FROM notifications WHERE id::text = $1")
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    sqlx::query("UPDATE notifications SET deleted_at = now() WHERE id = $1")
        .bind(nid)
        .execute(&st.pool)
        .await?;
    crate::routes::record_audit(
        &st.pool,
        Some(user.id),
        "NOTIFICATION_DELETE",
        Some("notification"),
        Some(nid),
        None,
        json!({}),
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}

// ---------------- 互动消息（评论 / 回复，定向到个人） ----------------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractionDto {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub link: String,
    pub read: bool,
    pub actor: Option<String>,
    pub time: String,
}

#[derive(Debug, FromRow)]
struct InteractionRow {
    id: Uuid,
    kind: String,
    title: String,
    body: String,
    link: String,
    read_at: Option<chrono::DateTime<chrono::Utc>>,
    actor_nickname: Option<String>,
    created_at: chrono::DateTime<chrono::Utc>,
}

/// 我的互动消息（评论/回复我），最新 50 条
pub async fn my_list(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<InteractionDto>>> {
    let rows = sqlx::query_as::<_, InteractionRow>(
        "SELECT n.id, n.kind, n.title, n.body, n.link, n.read_at, \
         a.nickname AS actor_nickname, n.created_at \
         FROM user_notifications n LEFT JOIN users a ON a.id = n.actor_id \
         WHERE n.recipient_id = $1 ORDER BY n.created_at DESC LIMIT 50",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|r| InteractionDto {
                id: r.id.to_string(),
                kind: r.kind,
                title: r.title,
                body: r.body,
                link: r.link,
                read: r.read_at.is_some(),
                actor: r.actor_nickname,
                time: r.created_at.format("%m-%d %H:%M").to_string(),
            })
            .collect(),
    ))
}

/// 我的互动消息未读数（合并进铃铛总数）
pub async fn my_unread_count(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    let n: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM user_notifications WHERE recipient_id = $1 AND read_at IS NULL",
    )
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(json!({ "count": n })))
}

pub async fn my_mark_read(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query(
        "UPDATE user_notifications SET read_at = COALESCE(read_at, now()) \
         WHERE id::text = $1 AND recipient_id = $2",
    )
    .bind(&id)
    .bind(user.id)
    .execute(&st.pool)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn my_mark_all_read(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    sqlx::query(
        "UPDATE user_notifications SET read_at = now() \
         WHERE recipient_id = $1 AND read_at IS NULL",
    )
    .bind(user.id)
    .execute(&st.pool)
    .await?;
    Ok(Json(json!({ "ok": true })))
}
