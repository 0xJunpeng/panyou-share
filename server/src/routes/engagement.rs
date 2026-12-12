use crate::{
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::Role,
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{Duration as ChronoDuration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

// ================================================================ 资源评论

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentDto {
    pub id: String,
    pub user: String,
    pub user_id: String,
    pub body: String,
    pub parent_id: Option<String>,
    pub reply_to: Option<String>,
    pub created_at: String,
    /// 评论者是否为有效 VIP（实时按当前时间计算，过期后自动不再展示图标）
    pub vip: bool,
    /// 点赞总数
    pub likes: i64,
    /// 当前登录用户是否已点赞（未登录恒为 false）
    pub liked: bool,
}

#[derive(Debug, FromRow)]
struct CommentRowRaw {
    id: Uuid,
    user_id: Uuid,
    nickname: String,
    parent_id: Option<Uuid>,
    body: String,
    created_at: chrono::DateTime<Utc>,
    reply_to: Option<String>,
    vip_permanent: bool,
    vip_until: Option<chrono::DateTime<Utc>>,
    like_count: i64,
    liked: bool,
}

impl CommentRowRaw {
    fn to_dto(&self) -> CommentDto {
        CommentDto {
            id: self.id.to_string(),
            user: self.nickname.clone(),
            user_id: self.user_id.to_string(),
            body: self.body.clone(),
            parent_id: self.parent_id.map(|p| p.to_string()),
            reply_to: self.reply_to.clone(),
            created_at: self.created_at.to_rfc3339(),
            vip: self.vip_permanent
                || self.vip_until.is_some_and(|t| t > Utc::now()),
            likes: self.like_count,
            liked: self.liked,
        }
    }
}

/// 平铺返回（时间正序），前端按 parent_id 组织两层结构；reply_to 为父评论作者昵称
async fn fetch_comments(
    pool: &sqlx::PgPool,
    rid: Uuid,
    viewer: Option<Uuid>,
) -> AppResult<Vec<CommentDto>> {
    let rows = sqlx::query_as::<_, CommentRowRaw>(
        "SELECT c.id, c.user_id, u.nickname, c.parent_id, c.body, c.created_at, \
                (SELECT u2.nickname FROM resource_comments p2 \
                  JOIN users u2 ON u2.id = p2.user_id WHERE p2.id = c.parent_id) AS reply_to, \
                u.vip_permanent, u.vip_until, \
                (SELECT count(*) FROM resource_comment_likes l WHERE l.comment_id = c.id) AS like_count, \
                EXISTS (SELECT 1 FROM resource_comment_likes l \
                        WHERE l.comment_id = c.id AND l.user_id = $2) AS liked \
         FROM resource_comments c JOIN users u ON u.id = c.user_id \
         WHERE c.resource_id = $1 AND c.deleted_at IS NULL ORDER BY c.created_at ASC",
    )
    .bind(rid)
    .bind(viewer)
    .fetch_all(pool)
    .await?;
    Ok(rows.iter().map(|r| r.to_dto()).collect())
}

async fn resolve_approved_id(pool: &sqlx::PgPool, id: &str) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM resources WHERE (legacy_key = $1 OR id::text = $1) \
         AND status = 'APPROVED' AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}

pub async fn comments(
    State(st): State<AppState>,
    user: Option<CurrentUser>,
    Path(id): Path<String>,
) -> AppResult<Json<Vec<CommentDto>>> {
    let rid = resolve_approved_id(&st.pool, &id).await?;
    Ok(Json(
        fetch_comments(&st.pool, rid, user.map(|u| u.id)).await?,
    ))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCommentReq {
    pub body: String,
    pub parent_id: Option<String>,
}

pub async fn create_comment(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<CreateCommentReq>,
) -> AppResult<Json<CommentDto>> {
    if !super::user_can(&st, &user, "can_comment").await? {
        return Err(super::permission_denied("评论"));
    }
    let text = body.body.trim().to_string();
    if text.is_empty() || text.chars().count() > 1000 {
        return Err(AppError::Validation("评论内容需为 1–1000 字".into()));
    }
    let rid = resolve_approved_id(&st.pool, &id).await?;

    // 回复目标校验：必须是同一资源下的现存评论；顺带取出被回复人，用于发互动通知
    let mut parent: Option<Uuid> = None;
    let mut parent_author: Option<Uuid> = None;
    if let Some(pid) = body.parent_id.as_deref().filter(|s| !s.trim().is_empty()) {
        let pid =
            Uuid::parse_str(pid.trim()).map_err(|_| AppError::Validation("回复目标无效".into()))?;
        let ok: Option<(Uuid, Uuid)> = sqlx::query_as(
            "SELECT id, user_id FROM resource_comments \
             WHERE id = $1 AND resource_id = $2 AND deleted_at IS NULL",
        )
        .bind(pid)
        .bind(rid)
        .fetch_optional(&st.pool)
        .await?;
        let (cid, uid) =
            ok.ok_or(AppError::Validation("回复的评论不存在或已被删除".into()))?;
        parent = Some(cid);
        parent_author = Some(uid);
    }

    // 回复目标作者昵称由 INSERT RETURNING 的子查询计算（reply_to 列），无需单独查询

    let row = sqlx::query_as::<_, CommentRowRaw>(
        "WITH ins AS ( \
           INSERT INTO resource_comments (resource_id, user_id, parent_id, body) \
           VALUES ($1,$2,$3,$4) RETURNING * \
         ) SELECT c.id, c.user_id, u.nickname, c.parent_id, c.body, c.created_at, \
                (SELECT u2.nickname FROM resource_comments p2 \
                  JOIN users u2 ON u2.id = p2.user_id WHERE p2.id = c.parent_id) AS reply_to, \
                u.vip_permanent, u.vip_until, 0::bigint AS like_count, false AS liked \
         FROM ins c JOIN users u ON u.id = c.user_id",
    )
    .bind(rid)
    .bind(user.id)
    .bind(parent)
    .bind(&text)
    .fetch_one(&st.pool)
    .await?;

    // 互动通知：评论我的资源 / 回复我的评论（自己操作自己不发）
    notify_comment(&st, rid, user.id, &row.nickname, &text, parent, parent_author).await;

    Ok(Json(row.to_dto()))
}

/// 给资源作者、被回复者写一条定向通知；失败不影响评论本身的成功返回
async fn notify_comment(
    st: &AppState,
    resource_id: Uuid,
    actor_id: Uuid,
    actor_name: &str,
    text: &str,
    comment_id: Option<Uuid>,
    parent_author: Option<Uuid>,
) {
    let meta: Option<(Uuid, String, Option<String>)> =
        sqlx::query_as("SELECT author_id, title, legacy_key FROM resources WHERE id = $1")
            .bind(resource_id)
            .fetch_optional(&st.pool)
            .await
            .unwrap_or(None);
    let Some((author_id, title, legacy_key)) = meta else { return };
    let link = format!(
        "/resources/{}",
        legacy_key.unwrap_or_else(|| resource_id.to_string())
    );
    let excerpt: String = text.chars().take(200).collect();

    let mut pushes: Vec<(Uuid, &str, String, String)> = Vec::new();
    if author_id != actor_id && Some(author_id) != parent_author {
        pushes.push((
            author_id,
            "COMMENT",
            format!("{actor_name} 评论了你的资源《{title}》"),
            excerpt.clone(),
        ));
    }
    if let Some(pa) = parent_author {
        // 被回复人就是资源作者时只发 REPLY，避免同一事件两条通知
        if pa != actor_id {
            pushes.push((
                pa,
                "REPLY",
                format!("{actor_name} 回复了你在《{title}》下的评论"),
                excerpt.clone(),
            ));
        }
    }
    for (recipient, kind, n_title, n_body) in pushes {
        // 标题列 200 字：资源标题最长 200，拼接后可能超长，统一截断
        let n_title: String = n_title.chars().take(200).collect();
        let _ = sqlx::query(
            "INSERT INTO user_notifications (recipient_id, actor_id, kind, resource_id, \
             comment_id, title, body, link) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        )
        .bind(recipient)
        .bind(actor_id)
        .bind(kind)
        .bind(resource_id)
        .bind(comment_id)
        .bind(n_title)
        .bind(n_body)
        .bind(&link)
        .execute(&st.pool)
        .await;
    }
}

/// 评论被赞的定向通知：只发给评论作者本人；同一个人对同一条评论在「未读」期间
/// 反复点赞只保留一条（迁移 0015 的部分唯一索引 + ON CONFLICT DO NOTHING）。
async fn notify_like(
    st: &AppState,
    author_id: Uuid,
    actor_id: Uuid,
    comment_id: Uuid,
    resource_id: Uuid,
    resource_title: &str,
    resource_key: &str,
    comment_body: &str,
) {
    let actor_name: Option<String> =
        sqlx::query_scalar("SELECT nickname FROM users WHERE id = $1")
            .bind(actor_id)
            .fetch_optional(&st.pool)
            .await
            .unwrap_or(None);
    let Some(actor_name) = actor_name else { return };
    let excerpt: String = comment_body
        .chars()
        .filter(|c| *c != '\n' && *c != '\r')
        .take(200)
        .collect();
    // 通知标题列 200 字：资源标题本身可达 200 字，这里统一截断避免插入失败
    let title: String = format!("{actor_name} 赞了你在《{resource_title}》下的评论")
        .chars()
        .take(200)
        .collect();
    let _ = sqlx::query(
        "INSERT INTO user_notifications (recipient_id, actor_id, kind, resource_id, \
         comment_id, title, body, link) VALUES ($1,$2,'LIKE',$3,$4,$5,$6,$7) \
         ON CONFLICT DO NOTHING",
    )
    .bind(author_id)
    .bind(actor_id)
    .bind(resource_id)
    .bind(comment_id)
    .bind(title)
    .bind(excerpt)
    .bind(format!("/resources/{resource_key}"))
    .execute(&st.pool)
    .await;
}

/// 点赞 / 取消点赞（同一用户只能赞一次，再点即取消）
pub async fn toggle_comment_like(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let cid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    // 一次取出评论归属与所在资源信息：用于权限不存在的判断 + 给评论作者发点赞通知
    let target: Option<(Uuid, String, Uuid, String, String)> = sqlx::query_as(
        "SELECT c.user_id, c.body, r.id, r.title, COALESCE(r.legacy_key, r.id::text) \
         FROM resource_comments c JOIN resources r ON r.id = c.resource_id \
         WHERE c.id = $1 AND c.deleted_at IS NULL",
    )
    .bind(cid)
    .fetch_optional(&st.pool)
    .await?;
    let Some((author_id, comment_body, rid, res_title, res_key)) = target else {
        return Err(AppError::NotFound);
    };

    let removed = sqlx::query(
        "DELETE FROM resource_comment_likes WHERE comment_id = $1 AND user_id = $2",
    )
    .bind(cid)
    .bind(user.id)
    .execute(&st.pool)
    .await?
    .rows_affected();

    let liked = if removed == 0 {
        sqlx::query(
            "INSERT INTO resource_comment_likes (comment_id, user_id) VALUES ($1,$2) \
             ON CONFLICT DO NOTHING",
        )
        .bind(cid)
        .bind(user.id)
        .execute(&st.pool)
        .await?;
        true
    } else {
        false
    };

    // 互动通知：只提醒「自己评论被赞」的作者；取消点赞不发、自己赞自己不
    if liked && author_id != user.id {
        notify_like(
            &st,
            author_id,
            user.id,
            cid,
            rid,
            &res_title,
            &res_key,
            &comment_body,
        )
        .await;
    }

    let likes: i64 =
        sqlx::query_scalar("SELECT count(*) FROM resource_comment_likes WHERE comment_id = $1")
            .bind(cid)
            .fetch_one(&st.pool)
            .await?;
    Ok(Json(json!({ "liked": liked, "likes": likes })))
}

/// 删除评论：本人或管理员/版主，软删除并连带其下所有回复
pub async fn delete_comment(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let cid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let owner: Option<Uuid> = sqlx::query_scalar(
        "SELECT user_id FROM resource_comments WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(cid)
    .fetch_optional(&st.pool)
    .await?;
    let owner = owner.ok_or(AppError::NotFound)?;
    if owner != user.id && user.role == Role::User {
        return Err(AppError::Forbidden);
    }
    sqlx::query(
        "WITH RECURSIVE sub AS ( \
             SELECT id FROM resource_comments WHERE id = $1 \
             UNION ALL \
             SELECT c.id FROM resource_comments c JOIN sub s ON c.parent_id = s.id \
         ) \
         UPDATE resource_comments SET deleted_at = now() \
         WHERE id IN (SELECT id FROM sub) AND deleted_at IS NULL",
    )
    .bind(cid)
    .execute(&st.pool)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

// ================================================================ 浏览上报（点击榜数据源）

pub async fn record_view(
    State(st): State<AppState>,
    user: Option<CurrentUser>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let rid = resolve_approved_id(&st.pool, &id).await?;
    sqlx::query("INSERT INTO resource_views (resource_id, user_id) VALUES ($1,$2)")
        .bind(rid)
        .bind(user.as_ref().map(|u| u.id))
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

// ================================================================ 排行榜（热搜词 / 资源点击）

fn window_start(period: &str) -> chrono::DateTime<Utc> {
    let now = Utc::now();
    match period {
        "month" => now - ChronoDuration::days(30),
        _ => now - ChronoDuration::days(1), // 默认 day
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RankParams {
    pub period: String,
    pub limit: u32,
}
impl Default for RankParams {
    fn default() -> Self {
        Self { period: "day".into(), limit: 10 }
    }
}

/// 搜索热搜榜：窗口期内按关键词聚合计数
pub async fn trending(
    State(st): State<AppState>,
    Query(p): Query<RankParams>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let since = window_start(&p.period);
    let limit = p.limit.clamp(1, 20) as i64;
    let rows: Vec<(String, i64)> = sqlx::query_as(
        "SELECT keyword, count(*) FROM search_queries \
         WHERE created_at >= $1 GROUP BY keyword ORDER BY count(*) DESC, max(created_at) DESC \
         LIMIT $2",
    )
    .bind(since)
    .bind(limit)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|(kw, cnt)| json!({ "keyword": kw, "count": cnt }))
            .collect(),
    ))
}

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankItem {
    pub id: String,
    pub title: String,
    pub cat: String,
    pub cover: String,
    pub views: i64,
}

/// 资源点击榜：窗口期内按浏览次数聚合
pub async fn view_rank(
    State(st): State<AppState>,
    Query(p): Query<RankParams>,
) -> AppResult<Json<Vec<RankItem>>> {
    let since = window_start(&p.period);
    let limit = p.limit.clamp(1, 20) as i64;
    let rows = sqlx::query_as::<_, RankItem>(
        "SELECT COALESCE(r.legacy_key, r.id::text) AS id, r.title, r.category_slug AS cat, \
                COALESCE(r.cover, '') AS cover, count(v.id) AS views \
         FROM resource_views v \
         JOIN resources r ON r.id = v.resource_id \
         WHERE v.viewed_at >= $1 AND r.status = 'APPROVED' AND r.deleted_at IS NULL \
         GROUP BY r.id, r.legacy_key, r.title, r.category_slug, r.cover \
         ORDER BY views DESC LIMIT $2",
    )
    .bind(since)
    .bind(limit)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows))
}
