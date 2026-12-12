use crate::{
    crypto,
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{
        EditLink, LedgerRow, MeResp, MyResourceEdit, RequestRow, ResourceRow, UpdateMeReq, UserRow,
        REQ_COLUMNS, RES_COLUMNS,
    },
    state::AppState,
};
use axum::{extract::{Path, State}, Json};
use serde::Serialize;
use sqlx::FromRow;

pub async fn get_me(State(st): State<AppState>, user: CurrentUser) -> AppResult<Json<MeResp>> {
    let u = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    Ok(Json(MeResp::from_row(&u)))
}

pub async fn update_me(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<UpdateMeReq>,
) -> AppResult<Json<MeResp>> {
    if let Some(n) = &body.nickname {
        if n.trim().is_empty() || n.chars().count() > 32 {
            return Err(AppError::Validation("昵称长度需为 1–32 字".into()));
        }
    }
    let u = sqlx::query_as::<_, UserRow>(
        "UPDATE users SET nickname = COALESCE($1, nickname), avatar = COALESCE($2, avatar), \
         updated_at = now() WHERE id = $3 RETURNING *",
    )
    .bind(body.nickname.as_deref().map(str::trim))
    .bind(body.avatar)
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(MeResp::from_row(&u)))
}

pub async fn ledger(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<LedgerRow>>> {
    let rows = sqlx::query_as::<_, LedgerRow>(
        "SELECT id, delta, reason, balance_after, memo, created_at FROM point_ledger \
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows))
}

/// 个人真实统计：本月/上月获得积分、累计兑换、本月兑换、全站免费资源数
pub async fn stats(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    use serde_json::json;
    // 积分明细表按北京时间自然月聚合，只统计正向获得（delta > 0）
    let month_points: i64 = sqlx::query_scalar(
        "SELECT COALESCE(sum(delta),0)::bigint FROM point_ledger \
         WHERE user_id = $1 AND delta > 0 \
           AND (created_at AT TIME ZONE 'Asia/Shanghai')::date \
               BETWEEN date_trunc('month', (now() AT TIME ZONE 'Asia/Shanghai'))::date \
                   AND (date_trunc('month', (now() AT TIME ZONE 'Asia/Shanghai')) + interval '1 month' - interval '1 day')::date",
    )
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    let last_month_points: i64 = sqlx::query_scalar(
        "SELECT COALESCE(sum(delta),0)::bigint FROM point_ledger \
         WHERE user_id = $1 AND delta > 0 \
           AND (created_at AT TIME ZONE 'Asia/Shanghai')::date \
               BETWEEN (date_trunc('month', (now() AT TIME ZONE 'Asia/Shanghai')) - interval '1 month')::date \
                   AND (date_trunc('month', (now() AT TIME ZONE 'Asia/Shanghai')) - interval '1 day')::date",
    )
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    let total_redeems: i64 = sqlx::query_scalar("SELECT count(*) FROM redemptions WHERE user_id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    let month_redeems: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM redemptions WHERE user_id = $1 \
         AND (created_at AT TIME ZONE 'Asia/Shanghai')::date \
             >= date_trunc('month', (now() AT TIME ZONE 'Asia/Shanghai'))::date",
    )
    .bind(user.id)
    .fetch_one(&st.pool)
    .await?;
    let free_resources: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM resources WHERE status = 'APPROVED' AND deleted_at IS NULL AND price = 0",
    )
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(json!({
        "monthPoints": month_points,
        "lastMonthPoints": last_month_points,
        "totalRedeems": total_redeems,
        "monthRedeems": month_redeems,
        "freeResources": free_resources
    })))
}

/// 返回对外 id 数组，供前端 `favorites.includes(id)` 直接使用
pub async fn favorites(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<String>>> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT COALESCE(r.legacy_key, r.id::text) FROM favorites f \
         JOIN resources r ON r.id = f.resource_id \
         WHERE f.user_id = $1 AND r.deleted_at IS NULL ORDER BY f.created_at DESC",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows.into_iter().map(|r| r.0).collect()))
}

#[derive(Debug, Serialize)]
pub struct MyResourceItem {
    pub id: String,
    pub title: String,
    pub cat: String,
    pub status: String,
    pub date: String,
    /// 我发布的 / 我贡献的（同片合并后贡献者也能看到并维护自己的链接）
    pub role: String,
}

pub async fn my_resources(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<MyResourceItem>>> {
    // 合并后的资源：原作者与贡献过链接的网友都能在「我的资源」里看到
    let rows = sqlx::query_as::<_, ResourceRow>(
        &format!("SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
                  WHERE (r.author_id = $1 OR EXISTS ( \
                    SELECT 1 FROM resource_links l \
                    WHERE l.resource_id = r.id AND l.uploader_id = $1)) \
                    AND r.deleted_at IS NULL ORDER BY r.created_at DESC"),
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(
        rows.iter()
            .map(|r| MyResourceItem {
                id: r.public_id(),
                title: r.title.clone(),
                cat: r.category_slug.clone(),
                status: match r.status {
                    crate::models::ResStatus::Approved => "已通过".into(),
                    crate::models::ResStatus::Pending => "审核中".into(),
                    crate::models::ResStatus::Rejected => "已驳回".into(),
                },
                date: r.created_at.format("%m-%d").to_string(),
                role: if r.author_id == user.id { "我发布的".into() } else { "我贡献的".into() },
            })
            .collect(),
    ))
}

/// 编辑页数据：仅作者本人或管理员/版主可取；链接解密为明文
pub async fn my_resource_detail(
    State(st): State<AppState>,
    user: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<MyResourceEdit>> {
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
    let key = &st.env.secret_enc_key;
    let dec = |e: &Option<String>| -> Option<String> {
        e.as_deref().and_then(|s| crypto::decrypt(key, s).ok())
    };
    let mut links: Vec<EditLink> = Vec::new();
    // 贡献者只看到并编辑自己上传的链接，避免覆盖别人的分享
    let link_sql = if is_staff {
        "SELECT netdisk, share_url_enc, extract_code_enc, quick_link_enc \
         FROM resource_links WHERE resource_id = $1 ORDER BY sort, created_at"
    } else {
        "SELECT netdisk, share_url_enc, extract_code_enc, quick_link_enc \
         FROM resource_links WHERE resource_id = $1 AND uploader_id = $2 ORDER BY sort, created_at"
    };
    let mut q = sqlx::query_as::<_, (String, Option<String>, Option<String>, Option<String>)>(link_sql)
        .bind(row.id);
    if !is_staff {
        q = q.bind(user.id);
    }
    let rows = q.fetch_all(&st.pool).await?;
    for (nd, url, code, quick) in rows {
        links.push(EditLink {
            netdisk: nd,
            share_url: dec(&url),
            extract_code: dec(&code),
            quick_link: dec(&quick),
        });
    }
    // 旧数据兜底：仅资源本人（或管理员）在无 resource_links 时取 resource_secrets 单链接
    if links.is_empty() && (is_owner || is_staff) {
        let secret: Option<(String, Option<String>)> = sqlx::query_as(
            "SELECT extract_code_enc, share_url_enc FROM resource_secrets WHERE resource_id = $1",
        )
        .bind(row.id)
        .fetch_optional(&st.pool)
        .await?;
        if let Some((code_enc, url_enc)) = secret {
            links.push(EditLink {
                netdisk: row.netdisk.clone(),
                share_url: dec(&url_enc),
                extract_code: dec(&Some(code_enc)),
                quick_link: None,
            });
        }
    }
    Ok(Json(MyResourceEdit {
        id: row.public_id(),
        cat: row.category_slug.clone(),
        title: row.title.clone(),
        desc: row.description.clone(),
        cover: row.cover.clone(),
        tag: row.tag.clone(),
        badges: row.badges.clone(),
        size: row.size.clone(),
        quality: row.quality.clone(),
        episodes: row.episodes.clone(),
        series_status: row.series_status.clone(),
        rating: format!("{:.1}", row.rating),
        status: row.status.as_str().to_string(),
        links,
    }))
}

#[derive(Debug, Serialize)]
pub struct MyRequestItem {    pub id: String,
    pub title: String,
    pub status: String,
    pub reward: i32,
    pub replies: i64,
    pub date: String,
}

pub async fn my_requests(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<MyRequestItem>>> {
    let rows = sqlx::query_as::<_, RequestRow>(
        &format!("SELECT {REQ_COLUMNS} FROM requests q JOIN users u ON u.id = q.author_id \
                  WHERE q.author_id = $1 AND q.deleted_at IS NULL ORDER BY q.created_at DESC"),
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(
        rows.iter()
            .map(|r| MyRequestItem {
                id: r.public_id(),
                title: r.title.clone(),
                status: r.status_ui(),
                reward: r.reward,
                replies: r.reply_count,
                date: r.created_at.format("%m-%d").to_string(),
            })
            .collect(),
    ))
}

#[derive(Debug, FromRow)]
struct RedeemSecretRow {
    cost: i32,
    created_at: chrono::DateTime<chrono::Utc>,
    title: String,
    netdisk: String,
    public_id: String,
    resource_id: uuid::Uuid,
    author_id: uuid::Uuid,
    author_nickname: String,
    extract_code_enc: Option<String>,
    share_url_enc: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedemptionItem {
    pub id: String,
    pub title: String,
    pub disk: String,
    pub cost: i32,
    pub date: String,
    pub code: String,
    #[serde(rename = "shareUrl")]
    pub share_url: Option<String>,
    /// 刷新页面后仍能看到该资源已解锁的全部网盘链接（含其他网友贡献的）
    pub links: Vec<crate::models::RedeemLink>,
}

/// 已兑换过的资源允许再次查看提取码（用户已解锁，不属于泄漏）
pub async fn redemptions(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<Vec<RedemptionItem>>> {
    let rows = sqlx::query_as::<_, RedeemSecretRow>(
        "SELECT rd.cost, rd.created_at, r.title, r.netdisk, \
                COALESCE(r.legacy_key, r.id::text) AS public_id, \
                r.id AS resource_id, r.author_id, u.nickname AS author_nickname, \
                s.extract_code_enc, s.share_url_enc \
         FROM redemptions rd \
         JOIN resources r ON r.id = rd.resource_id \
         JOIN users u ON u.id = r.author_id \
         LEFT JOIN resource_secrets s ON s.resource_id = rd.resource_id \
         WHERE rd.user_id = $1 ORDER BY rd.created_at DESC",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;

    let mut out = Vec::with_capacity(rows.len());
    for r in rows {
        let code = r
            .extract_code_enc
            .as_deref()
            .and_then(|enc| crypto::decrypt(&st.env.secret_enc_key, enc).ok())
            .unwrap_or_default();
        let share = r
            .share_url_enc
            .as_deref()
            .and_then(|enc| crypto::decrypt(&st.env.secret_enc_key, enc).ok());
        let links = super::resources::redeem_links(
            &st.pool,
            &st.env.secret_enc_key,
            r.resource_id,
            &r.author_nickname,
            r.author_id,
        )
        .await;
        out.push(RedemptionItem {
            id: r.public_id,
            title: r.title,
            disk: r.netdisk,
            cost: r.cost,
            date: r.created_at.format("%m-%d %H:%M").to_string(),
            code,
            share_url: share,
            links,
        });
    }
    Ok(Json(out))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InviteResp {
    pub code: String,
    pub url: String,
    pub count: i64,
    pub reward_per: i32,
    pub records: Vec<InviteRecord>,
}

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InviteRecord {
    pub nickname: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

pub async fn invite(State(st): State<AppState>, user: CurrentUser) -> AppResult<Json<InviteResp>> {
    let code: String = sqlx::query_scalar("SELECT invite_code FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM invitations WHERE inviter_id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    let records = sqlx::query_as::<_, InviteRecord>(
        "SELECT u.nickname, i.created_at FROM invitations i \
         JOIN users u ON u.id = i.invitee_id WHERE i.inviter_id = $1 ORDER BY i.created_at DESC LIMIT 20",
    )
    .bind(user.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(InviteResp {
        url: format!("?invite={code}"),
        code,
        count,
        reward_per: 50,
        records,
    }))
}
