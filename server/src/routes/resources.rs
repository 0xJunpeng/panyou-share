use crate::{
    crypto,
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{
        CreateResourceReq, PriceType, RedeemLink, RedeemResp, ReportReq, ResourceDto, ResourceRow,
        UserStatus, RES_COLUMNS,
    },
    search::resource_sort,
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

/// 只有影视类参与「同一部片合并」；软件/音乐/电子书各发各的
const MERGE_CATS: [&str; 4] = ["movie", "series", "variety", "anime"];

/// 去除版本/清晰度等噪音并统一大小写，用于无豆瓣 ID 时的标题兜底匹配。
/// 不引入正则依赖，只做保守清洗：保留中文、字母、数字，连字符与空白直接拼掉。
fn normalize_title(title: &str) -> String {
    const NOISE: &[&str] = &[
        "导演剪辑版", "国粤双语", "收藏版", "典藏版", "无删减", "加长版", "完整版",
        "蓝光", "高清", "超清", "中字", "国语", "粤语", "全集", "已完结", "连载中",
        "4k", "2160p", "1080p", "720p", "hdr", "bluray", "repack", "x264", "x265",
    ];
    let mut s = title.to_lowercase();
    for n in NOISE {
        s = s.replace(n, "");
    }
    // 括号里通常是年份/版本/别名，不参与匹配
    let mut stripped = String::with_capacity(s.len());
    let mut depth = 0usize;
    for c in s.chars() {
        match c {
            '(' | '（' | '[' | '【' | '{' => depth += 1,
            ')' | '）' | ']' | '】' | '}' => { depth = depth.saturating_sub(1); }
            _ if depth == 0 && (c.is_alphanumeric()) => stripped.push(c),
            _ if depth == 0 && c.is_whitespace() => {}
            _ => {}
        }
    }
    stripped
}

/// 同一部片子的合并键：优先豆瓣 ID（避免同名不同片误合并），否则用规范化标题。
/// 返回 None 表示该类资源不参与合并。
fn merge_key(cat: &str, title: &str, source_id: Option<&str>) -> Option<String> {
    if !MERGE_CATS.contains(&cat) {
        return None;
    }
    if let Some(id) = source_id.map(str::trim).filter(|s| !s.is_empty()) {
        let digits: String = id.chars().filter(|c| c.is_ascii_digit()).collect();
        if digits.len() >= 4 {
            return Some(format!("db:{cat}:{digits}"));
        }
    }
    let t = normalize_title(title);
    let n = t.chars().count();
    if (2..=100).contains(&n) {
        Some(format!("tt:{cat}:{t}"))
    } else {
        None
    }
}

/// 发布/合并时统一使用的链接明文
struct PreparedLink {
    netdisk: String,
    url: Option<String>,
    code: Option<String>,
    quick: Option<String>,
}

impl PreparedLink {
    fn encrypted(&self, key: &[u8; 32]) -> AppResult<(String, Option<String>, Option<String>, Option<String>)> {
        let url = match self.url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(u) => Some(crypto::encrypt(key, u, 1)?),
            None => None,
        };
        let code = match self.code.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(c) => Some(crypto::encrypt(key, c, 1)?),
            None => None,
        };
        let quick = match self.quick.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(q) => Some(crypto::encrypt(key, q, 1)?),
            None => None,
        };
        Ok((self.netdisk.trim().to_string(), url, code, quick))
    }
}

/// 把一条链接写入资源，uploader 明确记为当前提交者（合并后可与资源作者不同）
async fn insert_link(
    exec: impl sqlx::Executor<'_, Database = sqlx::Postgres>,
    key: &[u8; 32],
    rid: Uuid,
    link: &PreparedLink,
    uploader: Uuid,
    sort: i32,
) -> AppResult<()> {
    let (nd, url, code, quick) = link.encrypted(key)?;
    sqlx::query(
        "INSERT INTO resource_links (resource_id, netdisk, share_url_enc, extract_code_enc, \
         quick_link_enc, sort, uploader_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    )
    .bind(rid)
    .bind(nd)
    .bind(url)
    .bind(code)
    .bind(quick)
    .bind(sort)
    .bind(uploader)
    .execute(exec)
    .await?;
    Ok(())
}

/// 取单个资源的最新 DTO（含封面、网盘、贡献者与统计）
async fn dto_of(st: &AppState, rid: Uuid) -> AppResult<ResourceDto> {
    let row = sqlx::query_as::<_, ResourceRow>(&format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id WHERE r.id = $1"
    ))
    .bind(rid)
    .fetch_one(&st.pool)
    .await?;
    let mut dto = row.to_dto(covers(&st.pool, rid).await);
    let disks = disks_of(&st.pool, rid).await;
    if !disks.is_empty() {
        dto.disks = disks;
    }
    fill_contributors(&st.pool, std::slice::from_mut(&mut dto)).await;
    fill_stats(&st.pool, std::slice::from_mut(&mut dto)).await;
    Ok(dto)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ListParams {
    pub cat: Option<String>,
    pub q: Option<String>,
    pub netdisk: Option<String>,
    pub quality: Option<String>,
    pub price_max: Option<i32>,
    pub sort: Option<String>,
    pub page: u32,
    pub page_size: u32,
}
impl Default for ListParams {
    fn default() -> Self {
        Self { cat: None, q: None, netdisk: None, quality: None, price_max: None, sort: None, page: 1, page_size: 50 }
    }
}

async fn covers(pool: &sqlx::PgPool, id: Uuid) -> Vec<String> {
    sqlx::query_scalar::<_, String>(
        "SELECT url FROM resource_images WHERE resource_id = $1 ORDER BY sort",
    )
    .bind(id)
    .fetch_all(pool)
    .await
    .unwrap_or_default()
}

/// 批量填充资源的点击量（详情页访问）与兑换数（提取码兑换）
async fn fill_stats(pool: &sqlx::PgPool, items: &mut [ResourceDto]) {
    for it in items.iter_mut() {
        if let Ok(id) = Uuid::parse_str(&it.uuid) {
            let v: i64 = sqlx::query_scalar("SELECT count(*) FROM resource_views WHERE resource_id = $1")
                .bind(id)
                .fetch_one(pool)
                .await
                .unwrap_or(0);
            let n: i64 = sqlx::query_scalar("SELECT count(*) FROM redemptions WHERE resource_id = $1")
                .bind(id)
                .fetch_one(pool)
                .await
                .unwrap_or(0);
            it.views = v;
            it.redeems = n;
        }
    }
}

/// 列表页批量填充「资源包含的全部网盘」（一次查询，避免逐条 N+1）
async fn fill_disks(pool: &sqlx::PgPool, items: &mut [ResourceDto]) {
    let ids: Vec<Uuid> = items.iter().filter_map(|it| Uuid::parse_str(&it.uuid).ok()).collect();
    if ids.is_empty() {
        return;
    }
    let rows: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT resource_id, netdisk FROM resource_links WHERE resource_id = ANY($1) \
         ORDER BY sort, created_at",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    for it in items.iter_mut() {
        let Ok(id) = Uuid::parse_str(&it.uuid) else { continue };
        let mut uniq: Vec<String> = Vec::new();
        for (rid, nd) in &rows {
            if *rid == id && !uniq.contains(nd) {
                uniq.push(nd.clone());
            }
        }
        if !uniq.is_empty() {
            it.disks = uniq;
        }
    }
}

/// 批量填充贡献者昵称（同一用户多条链接只显示一次，按提交顺序）
async fn fill_contributors(pool: &sqlx::PgPool, items: &mut [ResourceDto]) {
    let ids: Vec<Uuid> = items.iter().filter_map(|it| Uuid::parse_str(&it.uuid).ok()).collect();
    if ids.is_empty() {
        return;
    }
    let rows: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT l.resource_id, u.nickname FROM resource_links l \
         JOIN users u ON u.id = l.uploader_id WHERE l.resource_id = ANY($1) \
         ORDER BY l.sort, l.created_at",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    for it in items.iter_mut() {
        let Ok(id) = Uuid::parse_str(&it.uuid) else { continue };
        let mut names: Vec<String> = Vec::new();
        for (rid, name) in &rows {
            if *rid == id && !names.contains(name) {
                names.push(name.clone());
            }
        }
        if names.is_empty() {
            names.push(it.user.trim_start_matches('@').to_string());
        }
        it.contributors = names;
    }
}

async fn resolve_resource_id(pool: &sqlx::PgPool, id: &str) -> AppResult<Uuid> {
    sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM resources WHERE legacy_key = $1 OR id::text = $1 LIMIT 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(AppError::NotFound)
}

pub async fn list(
    State(st): State<AppState>,
    Query(mut p): Query<ListParams>,
) -> AppResult<Json<serde_json::Value>> {
    if p.cat.as_deref() == Some("all") {
        p.cat = None;
    }
    let page = p.page.max(1);
    let page_size = p.page_size.clamp(1, 50);
    let trimmed_q = p.q.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty());
    // 记录搜索词供热搜榜聚合（写入失败不影响搜索本身）
    if let Some(kw) = trimmed_q {
        let kw: String = kw.chars().take(100).collect();
        let _ = sqlx::query("INSERT INTO search_queries (keyword) VALUES ($1)")
            .bind(kw)
            .execute(&st.pool)
            .await;
    }
    let like = trimmed_q.map(|s| format!("%{}%", s));
    let sort = resource_sort(p.sort.as_deref().unwrap_or(""));
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE r.status = 'APPROVED' AND r.deleted_at IS NULL \
           AND ($1::text IS NULL OR r.category_slug = $1) \
           AND ($2::text IS NULL OR r.title ILIKE $2 OR r.description ILIKE $2) \
           AND ($3::text IS NULL OR r.netdisk = ANY(string_to_array($3, ',')) \
                OR EXISTS (SELECT 1 FROM resource_links l \
                           WHERE l.resource_id = r.id \
                             AND l.netdisk = ANY(string_to_array($3, ',')))) \
           AND ($4::text IS NULL OR EXISTS (\
                 SELECT 1 FROM unnest(string_to_array($4, ',')) AS q(val) \
                 WHERE r.quality ILIKE '%' || q.val || '%' \
                    OR r.badges::text ILIKE '%' || q.val || '%')) \
           AND ($5::int  IS NULL OR r.price <= $5) \
         ORDER BY {sort} LIMIT $6 OFFSET $7"
    );
    let rows = sqlx::query_as::<_, ResourceRow>(&sql)
        .bind(&p.cat)
        .bind(&like)
        .bind(&p.netdisk)
        .bind(&p.quality)
        .bind(p.price_max)
        .bind(page_size as i64)
        .bind(((page - 1) * page_size) as i64)
        .fetch_all(&st.pool)
        .await?;
    let mut items: Vec<ResourceDto> = rows.iter().map(|r| r.to_dto(vec![])).collect();
    fill_disks(&st.pool, &mut items).await;
    fill_contributors(&st.pool, &mut items).await;
    fill_stats(&st.pool, &mut items).await;
    Ok(Json(json!({ "items": items, "page": page, "pageSize": page_size, "total": items.len() })))
}

/// 详情页分组展示用：资源包含的全部网盘（按发布顺序去重）
async fn disks_of(pool: &sqlx::PgPool, id: Uuid) -> Vec<String> {
    let rows: Vec<String> = sqlx::query_scalar(
        "SELECT netdisk FROM resource_links WHERE resource_id = $1 ORDER BY sort, created_at",
    )
    .bind(id)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    let mut uniq = Vec::new();
    for d in rows {
        if !uniq.contains(&d) {
            uniq.push(d);
        }
    }
    uniq
}

pub async fn detail(
    State(st): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<ResourceDto>> {
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE (r.legacy_key = $1 OR r.id::text = $1) AND r.status = 'APPROVED' AND r.deleted_at IS NULL"
    );
    let row = sqlx::query_as::<_, ResourceRow>(&sql)
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    let covers = covers(&st.pool, row.id).await;
    let mut dto = row.to_dto(covers);
    let disks = disks_of(&st.pool, row.id).await;
    if !disks.is_empty() {
        dto.disks = disks;
    }
    fill_contributors(&st.pool, std::slice::from_mut(&mut dto)).await;
    fill_stats(&st.pool, std::slice::from_mut(&mut dto)).await;
    Ok(Json(dto))
}

pub async fn create(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<CreateResourceReq>,
) -> AppResult<Json<ResourceDto>> {
    if !super::user_can(&st, &user, "can_publish").await? {
        return Err(super::permission_denied("发布资源"));
    }
    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > 200 {
        return Err(AppError::Validation("标题长度需为 1–200 字".into()));
    }
    if body.links.is_empty() && body.extract_code.trim().is_empty() {
        return Err(AppError::Validation("请填写提取码".into()));
    }
    // 多网盘模式：逐条校验
    if body.links.len() > 6 {
        return Err(AppError::Validation("一个资源最多支持 6 条网盘链接".into()));
    }
    for l in &body.links {
        let nd = l.netdisk.trim();
        if nd.is_empty() {
            return Err(AppError::Validation("网盘类型不能为空".into()));
        }
        let has_url = l.share_url.as_deref().map(str::trim).is_some_and(|s| !s.is_empty());
        let has_quick = l.quick_link.as_deref().map(str::trim).is_some_and(|s| !s.is_empty());
        if !has_url && !has_quick {
            return Err(AppError::Validation(format!("「{nd}」的分享链接不能为空")));
        }
    }
    let cat = body.cat.trim().to_string();
    let exists: Option<String> = sqlx::query_scalar("SELECT slug FROM categories WHERE slug = $1")
        .bind(&cat)
        .fetch_optional(&st.pool)
        .await?;
    if exists.is_none() {
        return Err(AppError::Validation("分类不存在".into()));
    }
    // 分类固定定价（发布者不能自定义价格）：
    // 软件 10 积分，其余分类（影视/综艺/动漫/音乐/电子书）一律 5 积分
    let price = if cat == "software" { 10 } else { 5 };
    let price_type = PriceType::Coin;
    let badges = serde_json::to_value(body.badges.unwrap_or_default())
        .unwrap_or_else(|_| json!([]));
    // 资源说明：软件分类支持富文本（插图等），统一做安全清洗后再入库；
    // 富文本可含 base64 图片，长度上限放宽到 80 万字符（前端会先压缩图片），但纯文本不能为空。
    let desc_raw = body.desc.unwrap_or_default();
    if desc_raw.chars().count() > 800_000 {
        return Err(AppError::Validation("资源说明内容过长（含图片请控制在 800 KB 以内）".into()));
    }
    let desc = crate::html_util::sanitize_html(desc_raw.trim());
    if crate::html_util::plain_text(&desc).is_empty() {
        return Err(AppError::Validation("请填写资源说明".into()));
    }
    // 豆瓣评分入库：0–10 合法区间外的值忽略，视为暂无评分
    let rating = match body.rating {
        Some(v) if (0.0..=10.0).contains(&v) => v,
        _ => 0.0,
    };
    // 剧集类（电视剧/综艺/动漫）才保留集数与播放状态；电影/音乐/电子书/软件一律清空
    const SERIES_CATS: [&str; 3] = ["series", "variety", "anime"];
    let (episodes, series_status) = if SERIES_CATS.contains(&cat.as_str()) {
        let st = body
            .series_status
            .as_deref()
            .map(str::trim)
            .filter(|s| matches!(*s, "ONGOING" | "COMPLETED"))
            .map(str::to_string);
        (body.episodes.clone(), st)
    } else {
        (None, None)
    };
    // 审核模式：site_settings.resource_review_required=false 时发布直接上架
    let review_required: Option<String> = sqlx::query_scalar(
        "SELECT value FROM site_settings WHERE key = 'resource_review_required'",
    )
    .fetch_optional(&st.pool)
    .await?;
    let status = if review_required.as_deref() == Some("false") { "APPROVED" } else { "PENDING" };

    let mkey = merge_key(&cat, title, body.source_id.as_deref());

    // 统一准备链接：优先多网盘数组；为空时退化为旧的单链接字段（兼容 API 直接调用）
    let mut prepared: Vec<PreparedLink> = Vec::new();
    for l in &body.links {
        prepared.push(PreparedLink {
            netdisk: l.netdisk.trim().to_string(),
            url: l.share_url.clone(),
            code: l.extract_code.clone(),
            quick: l.quick_link.clone(),
        });
    }
    if prepared.is_empty() {
        prepared.push(PreparedLink {
            netdisk: body.netdisk.trim().to_string(),
            url: body.share_url.clone(),
            code: Some(body.extract_code.trim().to_string()),
            quick: None,
        });
    }

    let mut tx = st.pool.begin().await?;

    // 同一部片子：用事务级咨询锁把相同 match_key 的发布串行化，避免两人同时发产生重复资源
    let existing_id = if let Some(ref k) = mkey {
        sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
            .bind(k)
            .execute(&mut *tx)
            .await?;
        sqlx::query_scalar::<_, Uuid>(
            "SELECT id FROM resources WHERE match_key = $1 AND deleted_at IS NULL \
             AND status IN ('APPROVED','PENDING') ORDER BY created_at LIMIT 1",
        )
        .bind(k)
        .fetch_optional(&mut *tx)
        .await?
    } else {
        None
    };

    if let Some(rid) = existing_id {
        // 合并：不新建资源，只把新链接挂到已有资源上，上传者记为当前用户
        for (i, l) in prepared.iter().enumerate() {
            insert_link(&mut *tx, &st.env.secret_enc_key, rid, l, user.id, 100 + i as i32).await?;
        }
        let merged_status: Option<String> =
            sqlx::query_scalar("SELECT status::text FROM resources WHERE id = $1")
                .bind(rid)
                .fetch_optional(&mut *tx)
                .await?;
        if merged_status.as_deref() == Some("APPROVED") {
            super::change_points(
                &mut tx,
                user.id,
                30,
                crate::models::PointReason::Publish,
                Some("resource"),
                Some(rid),
                Some("贡献网盘链接（同片合并）"),
            )
            .await?;
        }
        tx.commit().await?;
        super::record_audit(
            &st.pool,
            Some(user.id),
            "MERGE_RESOURCE",
            Some("resource"),
            Some(rid),
            None,
            json!({ "title": title, "links": prepared.len(), "matchKey": mkey }),
        )
        .await;
        let mut dto = dto_of(&st, rid).await?;
        dto.merged = true;
        return Ok(Json(dto));
    }

    let row = sqlx::query_as::<_, ResourceRow>(
        &format!(
            "WITH ins AS ( \
               INSERT INTO resources (category_slug, title, description, cover, tag, badges, netdisk, size, \
                 quality, episodes, series_status, price, price_type, rating, status, author_id, match_key) \
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::res_status,$16,$17) RETURNING * \
             ) SELECT {RES_COLUMNS} FROM ins r JOIN users u ON u.id = r.author_id"
        ),
    )
    .bind(&cat)
    .bind(title)
    .bind(&desc)
    .bind(body.cover.unwrap_or_else(|| "/assets/img/7d2f4faf91784b9da07769d32fa62519.jpg".into()))
    .bind(body.tag)
    .bind(&badges)
    .bind(body.netdisk.trim())
    .bind(body.size.unwrap_or_else(|| "未知".into()))
    .bind(body.quality)
    .bind(episodes)
    .bind(series_status)
    .bind(price)
    .bind(price_type)
    .bind(rating)
    .bind(status)
    .bind(user.id)
    .bind(&mkey)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_foreign_key_violation() => {
            AppError::Validation("分类不存在".into())
        }
        _ => AppError::Db(e),
    })?;

    // 免审核模式直接上架：与人工审核通过保持一致，发放发布奖励积分
    if status == "APPROVED" {
        super::change_points(
            &mut tx,
            user.id,
            30,
            crate::models::PointReason::Publish,
            Some("resource"),
            Some(row.id),
            Some("发布资源（免审核自动通过）"),
        )
        .await?;
    }

    // 旧单链接兜底表：仍写第一条，保证老客户端与历史兑换路径可用
    let legacy = &prepared[0];
    let enc = crypto::encrypt(
        &st.env.secret_enc_key,
        legacy.code.as_deref().unwrap_or("").trim(),
        1,
    )?;
    let url_enc = match legacy.url.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(u) => Some(crypto::encrypt(&st.env.secret_enc_key, u, 1)?),
        None => None,
    };
    sqlx::query(
        "INSERT INTO resource_secrets (resource_id, extract_code_enc, share_url_enc, key_version) \
         VALUES ($1,$2,$3,1)",
    )
    .bind(row.id)
    .bind(enc)
    .bind(url_enc)
    .execute(&mut *tx)
    .await?;

    for (i, l) in prepared.iter().enumerate() {
        insert_link(&mut *tx, &st.env.secret_enc_key, row.id, l, user.id, i as i32).await?;
    }
    tx.commit().await?;

    super::record_audit(
        &st.pool,
        Some(user.id),
        "PUBLISH_RESOURCE",
        Some("resource"),
        Some(row.id),
        None,
        json!({ "title": title }),
    )
    .await;
    Ok(Json(dto_of(&st, row.id).await?))
}

pub async fn favorite(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    if !super::user_can(&st, &user, "can_favorite").await? {
        return Err(super::permission_denied("收藏"));
    }
    let rid = resolve_resource_id(&st.pool, &id).await?;
    sqlx::query("INSERT INTO favorites (user_id, resource_id) VALUES ($1,$2) ON CONFLICT DO NOTHING")
        .bind(user.id)
        .bind(rid)
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true, "favorited": true })))
}

pub async fn unfavorite(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let rid = resolve_resource_id(&st.pool, &id).await?;
    sqlx::query("DELETE FROM favorites WHERE user_id = $1 AND resource_id = $2")
        .bind(user.id)
        .bind(rid)
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true, "favorited": false })))
}

pub async fn report(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<ReportReq>,
) -> AppResult<Json<serde_json::Value>> {
    if body.reason.trim().is_empty() {
        return Err(AppError::Validation("请填写举报原因".into()));
    }
    let rid = resolve_resource_id(&st.pool, &id).await?;
    sqlx::query("INSERT INTO reports (resource_id, user_id, reason) VALUES ($1,$2,$3)")
        .bind(rid)
        .bind(user.id)
        .bind(body.reason.trim())
        .execute(&st.pool)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Debug, FromRow)]
struct UserLockRow {
    points: i32,
    vip_permanent: bool,
    vip_until: Option<DateTime<Utc>>,
    status: UserStatus,
}

/// 加载并解密资源的全部网盘链接（仅在兑换成功/已解锁后调用）。
/// 合并后一个资源可包含多位网友的链接，每条都带回上传者昵称，前端逐条展示。
pub(crate) async fn redeem_links(
    pool: &sqlx::PgPool,
    key: &[u8; 32],
    rid: Uuid,
    author_name: &str,
    author_id: Uuid,
) -> Vec<RedeemLink> {
    let rows: Vec<(String, Option<String>, Option<String>, Option<String>, String, Uuid)> =
        sqlx::query_as(
            "SELECT l.netdisk, l.share_url_enc, l.extract_code_enc, l.quick_link_enc, \
                    u.nickname, u.id \
             FROM resource_links l JOIN users u ON u.id = l.uploader_id \
             WHERE l.resource_id = $1 ORDER BY l.sort, l.created_at",
        )
        .bind(rid)
        .fetch_all(pool)
        .await
        .unwrap_or_default();
    let dec = |s: &Option<String>| -> Option<String> {
        s.as_deref().and_then(|e| crypto::decrypt(key, e).ok())
    };
    let mut links: Vec<RedeemLink> = rows
        .into_iter()
        .map(|(nd, u, c, q, name, uid)| RedeemLink {
            netdisk: nd,
            share_url: dec(&u),
            extract_code: dec(&c),
            quick_link: dec(&q),
            uploader: format!("@{}", name),
            uploader_id: uid.to_string(),
        })
        .collect();
    // 历史单链接数据：没有 resource_links 行时，用 resource_secrets 兜底并署上资源作者
    if links.is_empty() {
        let legacy: Option<(String, Option<String>, Option<String>)> = sqlx::query_as(
            "SELECT r.netdisk, s.share_url_enc, s.extract_code_enc \
             FROM resources r JOIN resource_secrets s ON s.resource_id = r.id WHERE r.id = $1",
        )
        .bind(rid)
        .fetch_optional(pool)
        .await
        .unwrap_or(None);
        if let Some((nd, u, c)) = legacy {
            links.push(RedeemLink {
                netdisk: nd,
                share_url: dec(&u),
                extract_code: dec(&c),
                quick_link: None,
                uploader: author_name.to_string(),
                uploader_id: author_id.to_string(),
            });
        }
    }
    links
}

/// 兼容旧字段：优先用 resource_secrets，缺失时退回第一条链接（合并资源没有旧兜底表时）
fn legacy_fields(
    key: &[u8; 32],
    secret: &Option<(String, Option<String>)>,
    links: &[RedeemLink],
) -> AppResult<(String, Option<String>)> {
    if let Some((code, url)) = secret {
        Ok((
            crypto::decrypt(key, code)?,
            url.as_deref().map(|u| crypto::decrypt(key, u)).transpose()?,
        ))
    } else {
        let first = links.first();
        Ok((
            first.and_then(|l| l.extract_code.clone()).unwrap_or_default(),
            first.and_then(|l| l.share_url.clone()),
        ))
    }
}

/// 唯一的提取码下发接口：事务 + 行锁 + 唯一约束双保险，提交成功后才解密。
pub async fn redeem(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<RedeemResp>> {
    if !super::user_can(&st, &user, "can_redeem").await? {
        return Err(super::permission_denied("兑换提取码"));
    }
    let mut tx = st.pool.begin().await?;

    // 1) 先锁用户行，把同一用户的并发兑换串行化
    let u = sqlx::query_as::<_, UserLockRow>(
        "SELECT points, vip_permanent, vip_until, status FROM users WHERE id = $1 FOR UPDATE",
    )
    .bind(user.id)
    .fetch_one(&mut *tx)
    .await?;
    if u.status != UserStatus::Active {
        return Err(AppError::AccountSuspended);
    }

    // 2) 资源状态校验
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE (r.legacy_key = $1 OR r.id::text = $1) AND r.status = 'APPROVED' AND r.deleted_at IS NULL"
    );
    let res = sqlx::query_as::<_, ResourceRow>(&sql)
        .bind(&id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::ResourceNotApproved)?;

    // 合并进来的资源同样有旧兜底行；没有也不影响兑换（全部链接都在 resource_links）
    let secret: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT extract_code_enc, share_url_enc FROM resource_secrets WHERE resource_id = $1",
    )
    .bind(res.id)
    .fetch_optional(&mut *tx)
    .await?;

    let vip_active = u.vip_permanent || u.vip_until.is_some_and(|t| t > Utc::now());

    // 3) 已解锁：直接返回，不再扣分
    let prev: Option<(i32,)> = sqlx::query_as(
        "SELECT cost FROM redemptions WHERE user_id = $1 AND resource_id = $2",
    )
    .bind(user.id)
    .bind(res.id)
    .fetch_optional(&mut *tx)
    .await?;

    if prev.is_some() {
        tx.commit().await?;
        let links = redeem_links(
            &st.pool, &st.env.secret_enc_key, res.id, res.author_nickname.trim_start_matches('@'), res.author_id,
        ).await;
        let (code, share) = legacy_fields(&st.env.secret_enc_key, &secret, &links)?;
        return Ok(Json(RedeemResp {
            extract_code: code,
            share_url: share,
            cost: 0,
            balance: u.points,
            resource_id: res.public_id(),
            already_redeemed: true,
            links,
        }));
    }

    // 4) 定价：按分类固定收费（影视/综艺/动漫/音乐/电子书 5 积分，软件 10 积分）
    //    作者本人查看自己发布的资源免费、VIP 免积分，但同样必须点击兑换才能看到链接（不直接展示）
    let is_author = res.author_id == user.id;
    let cost = if is_author || vip_active {
        0
    } else if res.category_slug == "software" {
        10
    } else {
        5
    };
    if u.points < cost {
        return Err(AppError::InsufficientPoints { shortfall: cost - u.points });
    }

    // 5) 唯一约束兜底
    let ins = sqlx::query(
        "INSERT INTO redemptions (user_id, resource_id, cost) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
    )
    .bind(user.id)
    .bind(res.id)
    .bind(cost)
    .execute(&mut *tx)
    .await?;
    if ins.rows_affected() == 0 {
        tx.commit().await?;
        let links = redeem_links(
            &st.pool, &st.env.secret_enc_key, res.id, res.author_nickname.trim_start_matches('@'), res.author_id,
        ).await;
        let (code, share) = legacy_fields(&st.env.secret_enc_key, &secret, &links)?;
        return Ok(Json(RedeemResp {
            extract_code: code,
            share_url: share,
            cost: 0,
            balance: u.points,
            resource_id: res.public_id(),
            already_redeemed: true,
            links,
        }));
    }

    // 6) 唯一积分入口
    let balance = super::change_points(
        &mut tx,
        user.id,
        -cost,
        crate::models::PointReason::Redeem,
        Some("resource"),
        Some(res.id),
        Some("兑换提取码"),
    )
    .await?;

    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) \
         VALUES ($1,'REDEEM_CODE','resource',$2,$3)",
    )
    .bind(user.id)
    .bind(res.id)
    .bind(json!({ "cost": cost, "title": res.title, "author_self": is_author }))
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    // 7) 事务提交成功之后才解密；任何失败都不会返回明文
    let links = redeem_links(
        &st.pool, &st.env.secret_enc_key, res.id, res.author_nickname.trim_start_matches('@'), res.author_id,
    ).await;
    let (code, share) = legacy_fields(&st.env.secret_enc_key, &secret, &links)?;
    Ok(Json(RedeemResp {
        extract_code: code,
        share_url: share,
        cost,
        balance,
        resource_id: res.public_id(),
        already_redeemed: false,
        links,
    }))
}

/// 作者删除自己发布的资源（管理员/版主也可删他人资源）；软删除
/// 编辑已发布资源：作者本人或管理员/版主；需审核模式下编辑后回到审核中
pub async fn update(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<crate::models::UpdateResourceReq>,
) -> AppResult<Json<ResourceDto>> {
    use crate::models::ResourceRow;
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE (r.legacy_key = $1 OR r.id::text = $1) AND r.deleted_at IS NULL"
    );
    let row = sqlx::query_as::<_, ResourceRow>(&sql)
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    let is_owner = row.author_id == user.id;
    let is_staff = user.role != crate::models::Role::User;
    // 合并后进来的贡献者也能维护自己那几条链接
    let is_contributor: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM resource_links WHERE resource_id = $1 AND uploader_id = $2)",
    )
    .bind(row.id)
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    if !is_owner && !is_staff && !is_contributor {
        return Err(AppError::Forbidden);
    }
    // 贡献者只能改链接：元数据字段一律忽略（编辑页仍会回传表单里的旧值）
    let body = if !is_owner && !is_staff {
        crate::models::UpdateResourceReq {
            title: None, desc: None, cover: None, tag: None, badges: None, size: None,
            quality: None, episodes: None, series_status: None, rating: None,
            links: body.links,
        }
    } else {
        body
    };
    // 标题校验（与 create 一致）
    if let Some(t) = body.title.as_deref().map(str::trim) {
        if t.is_empty() || t.chars().count() > 200 {
            return Err(AppError::Validation("标题长度需为 1–200 字".into()));
        }
    }
    // 新链接校验：最多 6 条，每条至少有分享地址或秒传链接
    if body.links.len() > 6 {
        return Err(AppError::Validation("一个资源最多支持 6 条网盘链接".into()));
    }
    for l in &body.links {
        let has_url = l.share_url.as_deref().map(str::trim).is_some_and(|s| !s.is_empty());
        let has_quick = l.quick_link.as_deref().map(str::trim).is_some_and(|s| !s.is_empty());
        if !has_url && !has_quick {
            return Err(AppError::Validation(format!("「{}」的分享链接不能为空", l.netdisk.trim())));
        }
    }
    // 剧集类（电视剧/综艺/动漫）才保留集数与播放状态；其余分类一律清空
    const SERIES_CATS: [&str; 3] = ["series", "variety", "anime"];
    let (episodes, series_status) = if SERIES_CATS.contains(&row.category_slug.as_str()) {
        let stt = body
            .series_status
            .as_deref()
            .map(str::trim)
            .filter(|s| matches!(*s, "ONGOING" | "COMPLETED"))
            .map(str::to_string);
        (body.episodes.clone().filter(|s| !s.trim().is_empty()), stt)
    } else {
        (None, None)
    };
    let rating = body.rating.filter(|v| (0.0..=10.0).contains(v));
    let badges = body
        .badges
        .as_ref()
        .map(|b| serde_json::to_value(b).unwrap_or_else(|_| json!([])));
    // 需审核模式：编辑后重新进入审核（含驳回后重新提交）；免审核模式保持上架
    let review_required: Option<String> = sqlx::query_scalar(
        "SELECT value FROM site_settings WHERE key = 'resource_review_required'",
    )
    .fetch_optional(&st.pool)
    .await?;
    let go_pending = review_required.as_deref() != Some("false")
        && row.status.as_str() != "PENDING"
        && !is_contributor;

    let mut tx = st.pool.begin().await?;

    // 动态拼 SET：只更新提交了的字段
    let mut qb = sqlx::QueryBuilder::new("UPDATE resources SET ");
    let mut n = 0;
    if let Some(t) = body.title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if n > 0 { qb.push(", "); }
        qb.push("title = ").push_bind(t);
        n += 1;
    }
    if let Some(d) = body.desc.as_deref() {
        let cleaned = crate::html_util::sanitize_html(d.trim());
        if crate::html_util::plain_text(&cleaned).is_empty() {
            return Err(AppError::Validation("资源说明不能为空".into()));
        }
        if cleaned.chars().count() > 800_000 {
            return Err(AppError::Validation("资源说明内容过长".into()));
        }
        if n > 0 { qb.push(", "); }
        qb.push("description = ").push_bind(cleaned);
        n += 1;
    }
    if let Some(c) = body.cover.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if n > 0 { qb.push(", "); }
        qb.push("cover = ").push_bind(c);
        n += 1;
    }
    if let Some(t) = body.tag.as_deref().map(|s| s.trim()) {
        if n > 0 { qb.push(", "); }
        qb.push("tag = ").push_bind(if t.is_empty() { None } else { Some(t.to_string()) });
        n += 1;
    }
    if let Some(b) = &badges {
        if n > 0 { qb.push(", "); }
        qb.push("badges = ").push_bind(b);
        n += 1;
    }
    if let Some(s) = body.size.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if n > 0 { qb.push(", "); }
        qb.push("size = ").push_bind(s);
        n += 1;
    }
    if let Some(q) = body.quality.as_deref().map(|s| s.trim()) {
        if n > 0 { qb.push(", "); }
        qb.push("quality = ").push_bind(if q.is_empty() { None } else { Some(q.to_string()) });
        n += 1;
    }
    if let Some(e) = &episodes {
        if n > 0 { qb.push(", "); }
        qb.push("episodes = ").push_bind(e);
        n += 1;
    }
    if let Some(s) = &series_status {
        if n > 0 { qb.push(", "); }
        qb.push("series_status = ").push_bind(s);
        n += 1;
    }
    if let Some(r) = rating {
        if n > 0 { qb.push(", "); }
        qb.push("rating = ").push_bind(r);
        n += 1;
    }
    if go_pending {
        if n > 0 { qb.push(", "); }
        qb.push("status = 'PENDING'");
        n += 1;
    }
    if n > 0 {
        qb.push(" WHERE id = ").push_bind(row.id).build().execute(&mut *tx).await?;
    }

    // 链接非空时替换：合并后的资源可能含多位网友的链接，只能动自己那几条
    if !body.links.is_empty() {
        if is_staff {
            // 管理员/版主可整理整条资源（包括他人贡献的链接）
            sqlx::query("DELETE FROM resource_links WHERE resource_id = $1")
                .bind(row.id)
                .execute(&mut *tx)
                .await?;
        } else {
            // 作者本人也只能替换自己那几条，不能吞掉贡献者的链接
            sqlx::query("DELETE FROM resource_links WHERE resource_id = $1 AND uploader_id = $2")
                .bind(row.id)
                .bind(user.id)
                .execute(&mut *tx)
                .await?;
        }
        for (i, l) in body.links.iter().enumerate() {
            let link = PreparedLink {
                netdisk: l.netdisk.trim().to_string(),
                url: l.share_url.clone(),
                code: l.extract_code.clone(),
                quick: l.quick_link.clone(),
            };
            insert_link(&mut *tx, &st.env.secret_enc_key, row.id, &link, user.id, i as i32).await?;
        }
        // 旧单链接兜底只由资源作者/管理员同步，贡献者改自己的链接不覆盖它
        if is_owner || is_staff {
            let first = &body.links[0];
            let enc_code = match first
                .extract_code
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(c) => crypto::encrypt(&st.env.secret_enc_key, c, 1)?,
                None => crypto::encrypt(&st.env.secret_enc_key, "无", 1)?,
            };
            let enc_url = first
                .share_url
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|u| crypto::encrypt(&st.env.secret_enc_key, u, 1))
                .transpose()?;
            sqlx::query(
                "UPDATE resource_secrets SET extract_code_enc = $2, share_url_enc = $3 WHERE resource_id = $1",
            )
            .bind(row.id)
            .bind(enc_code)
            .bind(enc_url)
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await?;

    super::record_audit(
        &st.pool,
        Some(user.id),
        "EDIT_RESOURCE",
        Some("resource"),
        Some(row.id),
        None,
        json!({ "self": row.author_id == user.id }),
    )
    .await;

    Ok(Json(dto_of(&st, row.id).await?))
}

pub async fn delete_own(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let sql = "SELECT id, author_id FROM resources WHERE (legacy_key = $1 OR id::text = $1) AND deleted_at IS NULL";
    let (rid, author): (uuid::Uuid, uuid::Uuid) = sqlx::query_as(sql)
        .bind(&id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    if author != user.id && user.role == crate::models::Role::User {
        return Err(AppError::Forbidden);
    }
    sqlx::query("UPDATE resources SET deleted_at = now() WHERE id = $1")
        .bind(rid)
        .execute(&st.pool)
        .await?;
    super::record_audit(&st.pool, Some(user.id), "DELETE_RESOURCE", Some("resource"), Some(rid), None,
        json!({ "self": author == user.id })).await;
    Ok(Json(json!({ "ok": true })))
}
