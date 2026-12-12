use crate::{
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{CreateRequestReq, ReplyRow, ReplyReq, RequestDto, RequestRow, ReqStatus, Role, REQ_COLUMNS},
    search::request_sort,
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ListParams {
    pub cat: Option<String>,
    pub q: Option<String>,
    pub sort: Option<String>,
    pub page: u32,
    pub page_size: u32,
}
impl Default for ListParams {
    fn default() -> Self {
        Self { cat: None, q: None, sort: None, page: 1, page_size: 50 }
    }
}

async fn adopted_text(pool: &sqlx::PgPool, adopted_id: Option<Uuid>) -> Option<String> {
    let id = adopted_id?;
    sqlx::query_scalar::<_, String>(
        "SELECT '已采纳 @' || u.nickname || ' · +40 积分' FROM request_replies rp \
         JOIN users u ON u.id = rp.author_id WHERE rp.id = $1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()
}

pub async fn list(
    State(st): State<AppState>,
    Query(mut p): Query<ListParams>,
) -> AppResult<Json<Vec<RequestDto>>> {
    if p.cat.as_deref() == Some("all") {
        p.cat = None;
    }
    let like = p.q.as_ref().filter(|s| !s.trim().is_empty()).map(|s| format!("%{}%", s.trim()));
    let sort = request_sort(p.sort.as_deref().unwrap_or(""));
    let sql = format!(
        "SELECT {REQ_COLUMNS} FROM requests q JOIN users u ON u.id = q.author_id \
         WHERE q.deleted_at IS NULL \
           AND ($1::text IS NULL OR q.category_slug = $1) \
           AND ($2::text IS NULL OR q.title ILIKE $2 OR q.description ILIKE $2) \
         ORDER BY {sort} LIMIT $3 OFFSET $4"
    );
    let rows = sqlx::query_as::<_, RequestRow>(&sql)
        .bind(&p.cat)
        .bind(&like)
        .bind(p.page_size.clamp(1, 50) as i64)
        .bind(((p.page.max(1) - 1) * p.page_size.clamp(1, 50)) as i64)
        .fetch_all(&st.pool)
        .await?;
    let mut out = Vec::with_capacity(rows.len());
    for r in &rows {
        let adopted = adopted_text(&st.pool, r.adopted_reply_id).await;
        out.push(r.to_dto(adopted));
    }
    Ok(Json(out))
}

#[derive(Debug, Serialize)]
pub struct RequestDetail {
    #[serde(flatten)]
    pub request: RequestDto,
    #[serde(rename = "replyList")]
    pub reply_list: Vec<ReplyRow>,
}

pub async fn detail(
    State(st): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<RequestDetail>> {
    let sql = format!(
        "SELECT {REQ_COLUMNS} FROM requests q JOIN users u ON u.id = q.author_id \
         WHERE (q.legacy_key = $1 OR q.id::text = $1) AND q.deleted_at IS NULL"
    );
    let row = sqlx::query_as::<_, RequestRow>(&sql)
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    let replies = sqlx::query_as::<_, ReplyRow>(
        "SELECT rp.id, rp.request_id, rp.author_id, rp.body, rp.is_adopted, rp.likes, rp.created_at, \
                u.nickname AS author_name \
         FROM request_replies rp JOIN users u ON u.id = rp.author_id \
         WHERE rp.request_id = $1 AND rp.deleted_at IS NULL ORDER BY rp.created_at ASC",
    )
    .bind(row.id)
    .fetch_all(&st.pool)
    .await?;
    let adopted = adopted_text(&st.pool, row.adopted_reply_id).await;
    Ok(Json(RequestDetail { request: row.to_dto(adopted), reply_list: replies }))
}

pub async fn create(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreateRequestReq>,
) -> AppResult<Json<RequestDto>> {
    if !super::user_can(&st, &user, "can_request").await? {
        return Err(super::permission_denied("发布求助"));
    }
    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > 200 {
        return Err(AppError::Validation("标题长度需为 1–200 字".into()));
    }
    if body.desc.trim().is_empty() {
        return Err(AppError::Validation("请填写需求描述".into()));
    }
    let cat = body.cat.trim().to_string();
    let exists: Option<String> = sqlx::query_scalar("SELECT slug FROM categories WHERE slug = $1")
        .bind(&cat)
        .fetch_optional(&st.pool)
        .await?;
    if exists.is_none() {
        return Err(AppError::Validation("分类不存在".into()));
    }
    let sql = format!(
        "WITH ins AS ( \
           INSERT INTO requests (category_slug, author_id, title, description, reward, status) \
           VALUES ($1,$2,$3,$4,$5,'OPEN') RETURNING * \
         ) SELECT {REQ_COLUMNS} FROM ins q JOIN users u ON u.id = q.author_id"
    );
    let row = sqlx::query_as::<_, RequestRow>(&sql)
        .bind(&cat)
        .bind(user.id)
        .bind(title)
        .bind(body.desc.trim())
        .bind(body.reward.unwrap_or(0).max(0))
        .fetch_one(&st.pool)
        .await?;
    super::record_audit(
        &st.pool,
        Some(user.id),
        "PUBLISH_REQUEST",
        Some("request"),
        Some(row.id),
        None,
        json!({ "title": title }),
    )
    .await;
    Ok(Json(row.to_dto(None)))
}

pub async fn reply(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<ReplyReq>,
) -> AppResult<Json<ReplyRow>> {
    if body.body.trim().is_empty() {
        return Err(AppError::Validation("回答内容不能为空".into()));
    }
    let rid: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM requests WHERE (legacy_key = $1 OR id::text = $1) AND deleted_at IS NULL",
    )
    .bind(&id)
    .fetch_optional(&st.pool)
    .await?;
    let rid = rid.ok_or(AppError::NotFound)?;
    let row = sqlx::query_as::<_, ReplyRow>(
        "WITH ins AS (INSERT INTO request_replies (request_id, author_id, body) VALUES ($1,$2,$3) RETURNING *) \
         SELECT rp.id, rp.request_id, rp.author_id, rp.body, rp.is_adopted, rp.likes, rp.created_at, \
                u.nickname AS author_name FROM ins rp JOIN users u ON u.id = rp.author_id",
    )
    .bind(rid)
    .bind(user.id)
    .bind(body.body.trim())
    .fetch_one(&st.pool)
    .await?;

    // 互动通知：有人回复了我的求资源帖子（自己回自己不发）
    notify_want_reply(&st, rid, user.id, &row.author_name, body.body.trim()).await;

    Ok(Json(row))
}

/// 给求资源帖作者写一条定向通知；失败不影响回复本身的成功返回
async fn notify_want_reply(
    st: &AppState,
    request_id: Uuid,
    actor_id: Uuid,
    actor_name: &str,
    text: &str,
) {
    let meta: Option<(Uuid, String, Option<String>)> =
        sqlx::query_as("SELECT author_id, title, legacy_key FROM requests WHERE id = $1")
            .bind(request_id)
            .fetch_optional(&st.pool)
            .await
            .unwrap_or(None);
    let Some((author_id, title, legacy_key)) = meta else { return };
    if author_id == actor_id {
        return;
    }
    let link = format!(
        "/wanted/{}",
        legacy_key.unwrap_or_else(|| request_id.to_string())
    );
    let excerpt: String = text.chars().take(200).collect();
    let _ = sqlx::query(
        "INSERT INTO user_notifications (recipient_id, actor_id, kind, title, body, link) \
         VALUES ($1,$2,'WANT_REPLY',$3,$4,$5)",
    )
    .bind(author_id)
    .bind(actor_id)
    .bind(format!("{actor_name} 回复了你的求资源《{title}》"))
    .bind(excerpt)
    .bind(link)
    .execute(&st.pool)
    .await;
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdoptReq {
    pub reply_id: String,
}

pub async fn adopt(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<AdoptReq>,
) -> AppResult<Json<serde_json::Value>> {
    let reply_id = Uuid::parse_str(&body.reply_id).map_err(|_| AppError::Validation("回答 ID 无效".into()))?;
    let mut tx = st.pool.begin().await?;
    let req: Option<(Uuid, Uuid, ReqStatus, String, Option<String>)> = sqlx::query_as(
        "SELECT id, author_id, status, title, legacy_key FROM requests \
         WHERE (legacy_key = $1 OR id::text = $1) AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(&id)
    .fetch_optional(&mut *tx)
    .await?;
    let (rid, author_id, status, req_title, req_key) = req.ok_or(AppError::NotFound)?;
    // 仅发帖人或管理员/版主可采纳；普通用户操作他人帖子一律 403
    if author_id != user.id && user.role == Role::User {
        return Err(AppError::Forbidden);
    }
    if status == ReqStatus::Solved {
        return Err(AppError::BadRequest("该求助已解决".into()));
    }
    let answerer: Option<Uuid> = sqlx::query_scalar(
        "SELECT author_id FROM request_replies WHERE id = $1 AND request_id = $2 AND deleted_at IS NULL",
    )
    .bind(reply_id)
    .bind(rid)
    .fetch_optional(&mut *tx)
    .await?;
    let answerer = answerer.ok_or(AppError::NotFound)?;

    sqlx::query("UPDATE requests SET status = 'SOLVED', adopted_reply_id = $1 WHERE id = $2")
        .bind(reply_id)
        .bind(rid)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE request_replies SET is_adopted = true WHERE id = $1")
        .bind(reply_id)
        .execute(&mut *tx)
        .await?;
    super::change_points(
        &mut tx,
        answerer,
        40,
        crate::models::PointReason::Adopt,
        Some("request"),
        Some(rid),
        Some("回答被采纳"),
    )
    .await?;
    tx.commit().await?;

    // 互动通知：告诉回答者「你的回答被采纳了」
    if answerer != user.id {
        let link = format!("/wanted/{}", req_key.unwrap_or_else(|| rid.to_string()));
        let _ = sqlx::query(
            "INSERT INTO user_notifications (recipient_id, actor_id, kind, title, body, link) \
             VALUES ($1,$2,'ADOPT',$3,$4,$5)",
        )
        .bind(answerer)
        .bind(user.id)
        .bind(format!("你的回答被采纳了：《{req_title}》"))
        .bind("+40 积分已到账，感谢你的解答")
        .bind(link)
        .execute(&st.pool)
        .await;
    }

    Ok(Json(json!({ "ok": true, "adoptedReplyId": reply_id })))
}

pub async fn like_reply(
    State(st): State<AppState>,
    _user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE request_replies SET likes = likes + 1 WHERE id = $1 AND deleted_at IS NULL")
        .bind(rid)
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// 作者删除自己发布的求助帖（管理员/版主也可删他人帖子）；软删除
pub async fn delete_own(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let sql = "SELECT id, author_id FROM requests WHERE (legacy_key = $1 OR id::text = $1) AND deleted_at IS NULL";
    let (rid, author): (uuid::Uuid, uuid::Uuid) = sqlx::query_as(sql)
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    if author != user.id && user.role == crate::models::Role::User {
        return Err(AppError::Forbidden);
    }
    sqlx::query("UPDATE requests SET deleted_at = now() WHERE id = $1")
        .bind(rid)
        .execute(&st.pool)
        .await?;
    super::record_audit(&st.pool, Some(user.id), "DELETE_REQUEST", Some("request"), Some(rid), None,
        json!({ "self": author == user.id })).await;
    Ok(Json(json!({ "ok": true })))
}
