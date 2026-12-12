//! P14 网站分享：把日常发现的好网站分享给站内其他人。
//! 只存外部网址，不涉及提取码 / 积分 / 审核；登录用户可发布，本人与管理员可编辑删除。

use crate::{
    error::{AppError, AppResult},
    html_util::{plain_text, sanitize_html},
    middleware::CurrentUser,
    models::{human_time, Role},
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::FromRow;
use uuid::Uuid;

/// 分类 / 图标 / 配色全部走白名单，前端只做展示，不信任自定义值。
pub const LINK_CATEGORIES: &[(&str, &str, &str, &str)] = &[
    ("tools", "实用工具", "ph:wrench-fill", "#c9f0ff"),
    ("learn", "学习资源", "ph:graduation-cap-fill", "#e2dbff"),
    ("video", "影音娱乐", "ph:play-circle-fill", "#ffd9da"),
    ("read", "阅读写作", "ph:book-open-fill", "#fff3cd"),
    ("dev", "开发技术", "ph:code-fill", "#eef7d0"),
    ("community", "社区论坛", "ph:users-three-fill", "#d6ff3f"),
    ("news", "资讯情报", "ph:newspaper-fill", "#f1f0ec"),
    ("other", "其他好站", "ph:globe-hemisphere-west-fill", "#ffe1e2"),
];
const ICONS: &[&str] = &[
    "ph:globe-hemisphere-west-fill", "ph:wrench-fill", "ph:graduation-cap-fill",
    "ph:play-circle-fill", "ph:book-open-fill", "ph:code-fill", "ph:users-three-fill",
    "ph:newspaper-fill", "ph:palette-fill", "ph:rocket-fill", "ph:heart-fill", "ph:star-fill",
];
const COLORS: &[&str] = &[
    "#e2dbff", "#d6ff3f", "#ffd9da", "#c9f0ff", "#fff3cd", "#eef7d0", "#f1f0ec",
];

pub async fn categories() -> Json<Value> {
    let items: Vec<Value> = LINK_CATEGORIES
        .iter()
        .map(|(id, name, icon, color)| json!({ "id": id, "name": name, "icon": icon, "color": color }))
        .collect();
    Json(json!({ "categories": items, "icons": ICONS, "colors": COLORS }))
}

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

fn link_sort(s: &str) -> &'static str {
    match s {
        "clicks_desc" => "s.clicks DESC, s.created_at DESC",
        "title_asc" => "s.title ASC",
        "created_asc" => "s.created_at ASC",
        _ => "s.created_at DESC",
    }
}

const ROW_COLUMNS: &str = "s.id, s.title, s.url, s.category_slug, s.description, s.tags, \
  s.icon, s.color, s.author_id, u.nickname AS author_name, s.clicks, s.created_at";

#[derive(Debug, FromRow)]
struct LinkRow {
    id: Uuid,
    title: String,
    /// 地址可空：只写图文的分享没有外链（P16）
    url: Option<String>,
    category_slug: String,
    description: String,
    tags: Value,
    icon: String,
    color: String,
    author_id: Uuid,
    author_name: String,
    clicks: i32,
    created_at: DateTime<Utc>,
}

fn to_dto(r: LinkRow, viewer: Option<&CurrentUser>) -> Value {
    let tags: Vec<String> = serde_json::from_value(r.tags.clone()).unwrap_or_default();
    let can_edit = viewer
        .map(|u| u.id == r.author_id || u.role != Role::User)
        .unwrap_or(false);
    // 详情/编辑用清洗后的 HTML，列表卡片用纯文本摘要，避免把标签直接显示出来
    let excerpt: String = plain_text(&r.description).chars().take(120).collect();
    let rich_desc = r.description.contains('<');
    json!({
        "id": r.id.to_string(),
        "title": r.title,
        "url": r.url,
        "cat": r.category_slug,
        "desc": r.description,
        "excerpt": excerpt,
        "richDesc": rich_desc,
        "tags": tags,
        "icon": r.icon,
        "color": r.color,
        "authorId": r.author_id.to_string(),
        "user": format!("@{}", r.author_name),
        "clicks": r.clicks,
        "time": human_time(r.created_at),
        "createdAt": r.created_at.to_rfc3339(),
        "canEdit": can_edit,
    })
}

fn rows_to_json(rows: Vec<LinkRow>, viewer: Option<&CurrentUser>) -> Vec<Value> {
    rows.into_iter().map(|r| to_dto(r, viewer)).collect()
}

pub async fn list(
    State(st): State<AppState>,
    Query(mut p): Query<ListParams>,
    user: Option<CurrentUser>,
) -> AppResult<Json<Value>> {
    if p.cat.as_deref() == Some("all") {
        p.cat = None;
    }
    let page = p.page.max(1);
    let page_size = p.page_size.clamp(1, 50);
    let like = p
        .q
        .as_ref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s));
    let where_sql = "s.deleted_at IS NULL \
          AND ($1::text IS NULL OR s.category_slug = $1) \
          AND ($2::text IS NULL OR s.title ILIKE $2 OR s.description ILIKE $2 \
               OR s.url ILIKE $2 OR s.tags::text ILIKE $2)";
    let total: i64 = sqlx::query_scalar(&format!(
        "SELECT count(*) FROM site_links s WHERE {where_sql}"
    ))
    .bind(&p.cat)
    .bind(&like)
    .fetch_one(&st.pool)
    .await?;
    let sql = format!(
        "SELECT {ROW_COLUMNS} FROM site_links s JOIN users u ON u.id = s.author_id \
         WHERE {where_sql} ORDER BY {} LIMIT $3 OFFSET $4",
        link_sort(p.sort.as_deref().unwrap_or(""))
    );
    let rows = sqlx::query_as::<_, LinkRow>(&sql)
        .bind(&p.cat)
        .bind(&like)
        .bind(page_size as i64)
        .bind(((page - 1) * page_size) as i64)
        .fetch_all(&st.pool)
        .await?;
    Ok(Json(json!({
        "items": rows_to_json(rows, user.as_ref()),
        "total": total,
        "page": page,
        "pageSize": page_size,
    })))
}

pub async fn detail(
    State(st): State<AppState>,
    Path(id): Path<String>,
    user: Option<CurrentUser>,
) -> AppResult<Json<Value>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let row = sqlx::query_as::<_, LinkRow>(&format!(
        "SELECT {ROW_COLUMNS} FROM site_links s JOIN users u ON u.id = s.author_id \
         WHERE s.id = $1 AND s.deleted_at IS NULL"
    ))
    .bind(uid)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(to_dto(row, user.as_ref())))
}

pub async fn my_links(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<Value>>> {
    let rows = sqlx::query_as::<_, LinkRow>(&format!(
        "SELECT {ROW_COLUMNS} FROM site_links s JOIN users u ON u.id = s.author_id \
         WHERE s.author_id = $1 AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 100"
    ))
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows_to_json(rows, Some(&user))))
}

/// 只接受 http(s)，去掉 userinfo 与尾部斜杠，host 统一小写，避免同一站点重复入库。
fn normalize_url(raw: &str) -> AppResult<String> {
    let s = raw.trim();
    if s.is_empty() || s.chars().count() > 500 {
        return Err(AppError::Validation("网址长度需为 1–500 字符".into()));
    }
    let (scheme, rest) = if let Some(r) = s.strip_prefix("https://") {
        ("https", r)
    } else if let Some(r) = s.strip_prefix("http://") {
        ("http", r)
    } else {
        return Err(AppError::Validation("网址需以 http:// 或 https:// 开头".into()));
    };
    let authority = rest.split('/').next().unwrap_or("");
    if authority.is_empty()
        || authority.contains('@')
        || authority.chars().any(char::is_whitespace)
        || !authority.contains('.')
    {
        return Err(AppError::Validation("网址格式不正确".into()));
    }
    let path = rest[authority.len()..].trim_end_matches('/');
    Ok(format!("{}://{}{}", scheme, authority.to_ascii_lowercase(), path))
}

/// 网址是选填项：留空直接存 NULL；填了就必须是合法 http(s) 地址。
fn optional_url(raw: Option<&str>) -> AppResult<Option<String>> {
    match raw.map(str::trim).filter(|s| !s.is_empty()) {
        Some(s) => normalize_url(s).map(Some),
        None => Ok(None),
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkReq {
    pub title: String,
    /// 可空，兼容前端不传该字段
    #[serde(default)]
    pub url: Option<String>,
    pub cat: String,
    #[serde(default)]
    pub desc: Option<String>,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

struct Fields {
    title: String,
    url: Option<String>,
    cat: String,
    desc: String,
    tags: Vec<String>,
    icon: String,
    color: String,
}

fn validate(body: LinkReq) -> AppResult<Fields> {
    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > 80 {
        return Err(AppError::Validation("名称长度需为 1–80 字".into()));
    }
    let url = optional_url(body.url.as_deref())?;
    let cat = body.cat.trim().to_string();
    if !LINK_CATEGORIES.iter().any(|(id, _, _, _)| *id == cat) {
        return Err(AppError::Validation("分类不存在".into()));
    }
    let desc_raw = body.desc.unwrap_or_default().trim().to_string();
    if desc_raw.len() > 800_000 {
        return Err(AppError::Validation(
            "简介过长（含图片）请控制在 800 KB 以内，图片建议先压缩".into(),
        ));
    }
    let desc = sanitize_html(&desc_raw);
    if plain_text(&desc).chars().count() > 5_000 {
        return Err(AppError::Validation("简介正文请控制在 5000 字以内".into()));
    }
    // 没有网址、也没有正文，就只剩一个标题，对读者没有意义
    if url.is_none() && plain_text(&desc).trim().is_empty() {
        return Err(AppError::Validation(
            "网址和详细介绍至少填一项，方便别人知道这个站是干什么的".into(),
        ));
    }
    let tags: Vec<String> = body
        .tags
        .unwrap_or_default()
        .into_iter()
        .map(|t| {
            let t = t.trim().to_string();
            if t.chars().count() > 12 {
                t.chars().take(12).collect()
            } else {
                t
            }
        })
        .filter(|t| !t.is_empty())
        .take(5)
        .collect();
    let icon = body.icon.unwrap_or_else(|| ICONS[0].to_string());
    if !ICONS.contains(&icon.as_str()) {
        return Err(AppError::Validation("图标不在可选范围内".into()));
    }
    let color = body.color.unwrap_or_else(|| COLORS[0].to_string());
    if !COLORS.contains(&color.as_str()) {
        return Err(AppError::Validation("配色不在可选范围内".into()));
    }
    Ok(Fields { title: title.to_string(), url, cat, desc, tags, icon, color })
}

fn from_db_error(e: sqlx::Error) -> AppError {
    if let sqlx::Error::Database(db) = &e {
        if db.is_unique_violation() {
            return AppError::Conflict("这个网址已经分享过了".into());
        }
    }
    AppError::Db(e)
}

pub async fn create(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<LinkReq>,
) -> AppResult<Json<Value>> {
    if !super::user_can(&st, &user, "can_publish").await? {
        return Err(super::permission_denied("分享网站"));
    }
    let f = validate(body)?;
    let tags = serde_json::to_value(&f.tags).map_err(|e| AppError::Internal(e.to_string()))?;
    let row = sqlx::query_as::<_, LinkRow>(&format!(
        "WITH ins AS ( \
           INSERT INTO site_links (title, url, category_slug, description, tags, icon, color, author_id) \
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING * \
         ) SELECT {ROW_COLUMNS} FROM ins s JOIN users u ON u.id = s.author_id"
    ))
    .bind(&f.title)
    .bind(&f.url)
    .bind(&f.cat)
    .bind(&f.desc)
    .bind(&tags)
    .bind(&f.icon)
    .bind(&f.color)
    .bind(user.id)
    .fetch_one(&st.pool)
    .await
    .map_err(from_db_error)?;
    super::record_audit(
        &st.pool, Some(user.id), "PUBLISH_SITE_LINK", Some("site_link"), Some(row.id),
        None, json!({ "title": f.title, "url": f.url }),
    )
    .await;
    Ok(Json(to_dto(row, Some(&user))))
}

async fn owned_row(st: &AppState, id: Uuid, user: &CurrentUser) -> AppResult<LinkRow> {
    let row = sqlx::query_as::<_, LinkRow>(&format!(
        "SELECT {ROW_COLUMNS} FROM site_links s JOIN users u ON u.id = s.author_id \
         WHERE s.id = $1 AND s.deleted_at IS NULL"
    ))
    .bind(id)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    if row.author_id != user.id && user.role == Role::User {
        return Err(AppError::Forbidden);
    }
    Ok(row)
}

pub async fn update(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<LinkReq>,
) -> AppResult<Json<Value>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let _ = owned_row(&st, uid, &user).await?;
    let f = validate(body)?;
    let tags = serde_json::to_value(&f.tags).map_err(|e| AppError::Internal(e.to_string()))?;
    let row = sqlx::query_as::<_, LinkRow>(&format!(
        "WITH upd AS ( \
           UPDATE site_links SET title=$2, url=$3, category_slug=$4, description=$5, \
                 tags=$6, icon=$7, color=$8, updated_at=now() \
           WHERE id=$1 AND deleted_at IS NULL RETURNING * \
         ) SELECT {ROW_COLUMNS} FROM upd s JOIN users u ON u.id = s.author_id"
    ))
    .bind(uid)
    .bind(&f.title)
    .bind(&f.url)
    .bind(&f.cat)
    .bind(&f.desc)
    .bind(&tags)
    .bind(&f.icon)
    .bind(&f.color)
    .fetch_one(&st.pool)
    .await
    .map_err(from_db_error)?;
    Ok(Json(to_dto(row, Some(&user))))
}

pub async fn delete(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let _ = owned_row(&st, uid, &user).await?;
    sqlx::query("UPDATE site_links SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL")
        .bind(uid)
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// 点击计数：打开外部链接时由前端上报，游客也可调用（与资源浏览上报一致）。
pub async fn click(
    State(st): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let clicks: i32 = sqlx::query_scalar(
        "UPDATE site_links SET clicks = clicks + 1 \
         WHERE id = $1 AND deleted_at IS NULL RETURNING clicks",
    )
    .bind(uid)
    .fetch_one(&st.pool)
    .await
    .map_err(|_| AppError::NotFound)?;
    Ok(Json(json!({ "clicks": clicks })))
}
