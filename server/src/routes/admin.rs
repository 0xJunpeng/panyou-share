use crate::{
    crypto,
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{
        AdminResourcePatch, AdminRequestPatch, AdminStats, AdminUserRow, AuditRow, BulkVipReq,
        LedgerRow, MeResp, PointReason, PriceType, ReportRow, ResolveReportReq, ResourceDto,
        ResourceRow, ReviewReq, Role, RoleReq, UpdateUserReq, UserRow, VipAction, VipGrantReq,
        VipGrantRow, VipMutationResp, RES_COLUMNS, REQ_COLUMNS,
    },
    search::{
        audit_sort, grant_sort, report_sort, request_sort, resource_sort, user_sort, Page,
        SearchParams,
    },
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

fn parse_uuid(s: &Option<String>) -> Option<Uuid> {
    s.as_ref().and_then(|v| Uuid::parse_str(v.trim()).ok())
}
fn parse_time(s: &Option<String>) -> Option<DateTime<Utc>> {
    s.as_ref()
        .and_then(|v| DateTime::parse_from_rfc3339(v.trim()).ok())
        .map(|d| d.with_timezone(&Utc))
}

// ============================================================ 仪表盘
pub async fn stats(State(st): State<AppState>) -> AppResult<Json<AdminStats>> {
    let total_users: i64 = sqlx::query_scalar("SELECT count(*) FROM users").fetch_one(&st.pool).await?;
    let total_resources: i64 = sqlx::query_scalar("SELECT count(*) FROM resources WHERE deleted_at IS NULL").fetch_one(&st.pool).await?;
    let total_requests: i64 = sqlx::query_scalar("SELECT count(*) FROM requests WHERE deleted_at IS NULL").fetch_one(&st.pool).await?;
    let active_vip: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM users WHERE vip_permanent OR vip_until > now()",
    )
    .fetch_one(&st.pool)
    .await?;
    let expiring_vip: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM users WHERE NOT vip_permanent AND vip_until > now() AND vip_until < now() + interval '7 days'",
    )
    .fetch_one(&st.pool)
    .await?;
    let pending_resources: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM resources WHERE status = 'PENDING' AND deleted_at IS NULL",
    )
    .fetch_one(&st.pool)
    .await?;
    let open_reports: i64 = sqlx::query_scalar("SELECT count(*) FROM reports WHERE status = 'OPEN'")
        .fetch_one(&st.pool)
        .await?;
    let total_points: i64 =
        sqlx::query_scalar("SELECT COALESCE(sum(points),0)::bigint FROM users")
            .fetch_one(&st.pool)
            .await?;
    Ok(Json(AdminStats {
        total_users,
        total_resources,
        total_requests,
        active_vip,
        expiring_vip,
        pending_resources,
        open_reports,
        total_points,
    }))
}

// ============================================================ 用户检索
fn push_user_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (u.username_lower ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR u.nickname ILIKE ");
        qb.push_bind(q);
        qb.push(")");
    }
    if let Some(v) = &p.role {
        if !v.trim().is_empty() {
            qb.push(" AND u.role::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = &p.status {
        if !v.trim().is_empty() {
            qb.push(" AND u.status::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = &p.vip {
        if !v.trim().is_empty() {
            qb.push(" AND (CASE WHEN u.vip_permanent THEN 'permanent' \
                     WHEN u.vip_until > now() AND u.vip_until < now() + interval '7 days' THEN 'expiring' \
                     WHEN u.vip_until > now() THEN 'active' \
                     WHEN u.vip_until IS NOT NULL THEN 'expired' ELSE 'none' END) = ")
                .push_bind(v.trim().to_lowercase());
        }
    }
}

/// 读取指定用户的细粒度权限（无记录时全部允许）
pub async fn get_permissions(
    State(st): State<AppState>,
    _admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<crate::models::UserPermissions>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let p: Option<(bool, bool, bool, bool, bool, bool)> = sqlx::query_as(
        "SELECT can_publish, can_request, can_comment, can_redeem, can_favorite, can_message \
         FROM user_permissions WHERE user_id = $1",
    )
    .bind(uid)
    .fetch_optional(&st.pool)
    .await?;
    Ok(Json(match p {
        Some((a, b, c, d, e, f)) => crate::models::UserPermissions {
            can_publish: a, can_request: b, can_comment: c,
            can_redeem: d, can_favorite: e, can_message: f,
        },
        None => crate::models::UserPermissions::default(),
    }))
}

/// 设置指定用户的细粒度权限（UPSERT）
pub async fn set_permissions(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<crate::models::UserPermissions>,
) -> AppResult<Json<crate::models::UserPermissions>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query(
        "INSERT INTO user_permissions \
         (user_id, can_publish, can_request, can_comment, can_redeem, can_favorite, can_message, updated_by) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) \
         ON CONFLICT (user_id) DO UPDATE SET can_publish = $2, can_request = $3, can_comment = $4, \
         can_redeem = $5, can_favorite = $6, can_message = $7, updated_at = now(), updated_by = $8",
    )
    .bind(uid)
    .bind(body.can_publish)
    .bind(body.can_request)
    .bind(body.can_comment)
    .bind(body.can_redeem)
    .bind(body.can_favorite)
    .bind(body.can_message)
    .bind(admin.id)
    .execute(&st.pool)
    .await?;
    super::record_audit(
        &st.pool,
        Some(admin.id),
        "USER_PERMISSIONS_UPDATE",
        Some("user"),
        Some(uid),
        None,
        serde_json::json!({
            "canPublish": body.can_publish, "canRequest": body.can_request,
            "canComment": body.can_comment, "canRedeem": body.can_redeem,
            "canFavorite": body.can_favorite, "canMessage": body.can_message
        }),
    )
    .await;
    Ok(Json(body))
}

/// 当前在线用户（3 分钟内有请求心跳），供管理员核对在线人数
pub async fn online_users(
    State(st): State<AppState>,
    _admin: CurrentUser,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let rows = sqlx::query_as::<_, (Uuid, String, String, chrono::DateTime<chrono::Utc>)>(
        "SELECT u.id, u.username, u.nickname, s.last_seen \
         FROM active_sessions s JOIN users u ON u.id = s.user_id \
         WHERE s.last_seen > now() - interval '3 minutes' ORDER BY s.last_seen DESC",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|(id, username, nickname, seen)| serde_json::json!({
                "id": id.to_string(), "username": username, "nickname": nickname,
                "lastSeen": seen.to_rfc3339()
            }))
            .collect(),
    ))
}

pub async fn list_users(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<AdminUserRow>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new("SELECT count(*) FROM users u WHERE 1=1");
    push_user_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT u.id, u.username, u.nickname, u.avatar, u.role, u.status, u.points, u.level, \
                u.vip_permanent, u.vip_until, u.created_at, \
                COALESCE(u.vip_permanent OR u.vip_until > now(), false) AS vip_active \
         FROM users u WHERE 1=1",
    );
    push_user_filters(&mut qb, &p);
    qb.push(" ORDER BY ").push(user_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let items = qb.build_query_as::<AdminUserRow>().fetch_all(&st.pool).await?;
    Ok(Json(Page::new(items, total, &p)))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserDetail {
    pub user: MeResp,
    pub ledger: Vec<LedgerRow>,
    pub grants: Vec<VipGrantRow>,
    pub resource_count: i64,
    pub request_count: i64,
}

pub async fn get_user(
    State(st): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<UserDetail>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let u = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(uid)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NotFound)?;
    let ledger = sqlx::query_as::<_, LedgerRow>(
        "SELECT id, delta, reason, balance_after, memo, created_at FROM point_ledger \
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
    )
    .bind(uid)
    .fetch_all(&st.pool)
    .await?;
    let grants = sqlx::query_as::<_, VipGrantRow>(
        "SELECT g.*, a.nickname AS admin_name, us.nickname AS user_name FROM vip_grants g \
         JOIN users a ON a.id = g.admin_id JOIN users us ON us.id = g.user_id \
         WHERE g.user_id = $1 ORDER BY g.created_at DESC LIMIT 50",
    )
    .bind(uid)
    .fetch_all(&st.pool)
    .await?;
    let resource_count: i64 = sqlx::query_scalar("SELECT count(*) FROM resources WHERE author_id = $1")
        .bind(uid)
        .fetch_one(&st.pool)
        .await?;
    let request_count: i64 = sqlx::query_scalar("SELECT count(*) FROM requests WHERE author_id = $1")
        .bind(uid)
        .fetch_one(&st.pool)
        .await?;
    Ok(Json(UserDetail {
        user: MeResp::from_row(&u),
        ledger,
        grants,
        resource_count,
        request_count,
    }))
}

async fn active_admin_count(tx: &mut sqlx::Transaction<'_, Postgres>) -> AppResult<i64> {
    let n: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'",
    )
    .fetch_one(&mut **tx)
    .await?;
    Ok(n)
}

pub async fn update_user(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<UpdateUserReq>,
) -> AppResult<Json<MeResp>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    if body.reason.trim().is_empty() {
        return Err(AppError::Validation("请填写变更原因".into()));
    }
    if uid == admin.id
        && (body.status.as_deref() == Some("SUSPENDED"))
    {
        return Err(AppError::Forbidden);
    }
    let mut tx = st.pool.begin().await?;
    let target = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1 FOR UPDATE")
        .bind(uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;

    if body.status.as_deref() == Some("SUSPENDED")
        && target.role == Role::Admin
        && active_admin_count(&mut tx).await? <= 1
    {
        return Err(AppError::LastAdminProtected);
    }
    if let Some(nick) = &body.nickname {
        if nick.trim().is_empty() || nick.chars().count() > 32 {
            return Err(AppError::Validation("昵称长度需为 1–32 字".into()));
        }
    }
    let new_status = body.status.as_deref().map(|s| s.trim().to_uppercase());
    if let Some(s) = &new_status {
        if s != "ACTIVE" && s != "SUSPENDED" {
            return Err(AppError::Validation("状态只能是 ACTIVE / SUSPENDED".into()));
        }
    }

    sqlx::query(
        "UPDATE users SET nickname = COALESCE($1, nickname), \
           status = COALESCE($2::user_status, status), \
           suspend_until = $3, suspend_reason = $4, updated_at = now() \
         WHERE id = $5",
    )
    .bind(body.nickname.as_deref().map(str::trim))
    .bind(new_status)
    .bind(body.suspend_until)
    .bind(body.suspend_reason)
    .bind(uid)
    .execute(&mut *tx)
    .await?;

    if let Some(delta) = body.points_delta {
        if delta != 0 {
            super::change_points(
                &mut tx,
                uid,
                delta,
                PointReason::AdminAdjust,
                Some("user"),
                Some(uid),
                Some(&body.reason),
            )
            .await?;
        }
    }
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) \
         VALUES ($1,'UPDATE_USER','user',$2,$3)",
    )
    .bind(admin.id)
    .bind(uid)
    .bind(json!({ "reason": body.reason, "pointsDelta": body.points_delta, "status": body.status }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    let fresh = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(uid)
        .fetch_one(&st.pool)
        .await?;
    Ok(Json(MeResp::from_row(&fresh)))
}

pub async fn set_role(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<RoleReq>,
) -> AppResult<Json<MeResp>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    if uid == admin.id {
        return Err(AppError::Forbidden); // 禁止改自己的角色
    }
    if body.reason.trim().is_empty() {
        return Err(AppError::Validation("请填写变更原因".into()));
    }
    let role = Role::parse(&body.role).ok_or(AppError::Validation("角色无效".into()))?;
    let mut tx = st.pool.begin().await?;
    let target = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1 FOR UPDATE")
        .bind(uid)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;
    if target.role == Role::Admin && role != Role::Admin && active_admin_count(&mut tx).await? <= 1 {
        return Err(AppError::LastAdminProtected);
    }
    sqlx::query("UPDATE users SET role = $1, updated_at = now() WHERE id = $2")
        .bind(role)
        .bind(uid)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) \
         VALUES ($1,'SET_ROLE','user',$2,$3)",
    )
    .bind(admin.id)
    .bind(uid)
    .bind(json!({ "from": target.role.as_str(), "to": role.as_str(), "reason": body.reason }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    let u = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(uid)
        .fetch_one(&st.pool)
        .await?;
    Ok(Json(MeResp::from_row(&u)))
}

// ============================================================ VIP 授予（核心）
pub async fn apply_vip(
    st: &AppState,
    admin_id: Uuid,
    target_id: Uuid,
    req: &VipGrantReq,
    ip: Option<String>,
) -> AppResult<VipMutationResp> {
    if req.reason.trim().is_empty() || req.reason.chars().count() > 200 {
        return Err(AppError::Validation("请填写不超过 200 字的授予原因".into()));
    }
    let mode = req.mode.trim().to_ascii_lowercase();
    let days = req.days.unwrap_or(0);
    let mut tx = st.pool.begin().await?;
    let (before_until, before_perm): (Option<DateTime<Utc>>, bool) = sqlx::query_as(
        "SELECT vip_until, vip_permanent FROM users WHERE id = $1 FOR UPDATE",
    )
    .bind(target_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::NotFound)?;

    let now = Utc::now();
    let (after_until, after_perm, action, used_days): (
        Option<DateTime<Utc>>,
        bool,
        VipAction,
        Option<i32>,
    ) = match mode.as_str() {
        "set_until" => {
            let until = req.until.ok_or(AppError::InvalidVipUntil)?;
            if until <= now {
                return Err(AppError::InvalidVipUntil);
            }
            (Some(until), false, VipAction::SetUntil, None)
        }
        "grant" => {
            if days <= 0 {
                return Err(AppError::Validation("grant 模式需要 days > 0".into()));
            }
            (Some(now + Duration::days(days as i64)), false, VipAction::Grant, Some(days))
        }
        "extend" => {
            if days <= 0 {
                return Err(AppError::Validation("extend 模式需要 days > 0".into()));
            }
            let base = match before_until {
                Some(t) if t > now => t,
                _ => now,
            };
            (Some(base + Duration::days(days as i64)), false, VipAction::Extend, Some(days))
        }
        "permanent" => (None, true, VipAction::Permanent, None),
        "revoke" => (None, false, VipAction::Revoke, None),
        _ => return Err(AppError::Validation("mode 只能是 grant/extend/set_until/permanent/revoke".into())),
    };

    sqlx::query(
        "UPDATE users SET vip_until = $1, vip_permanent = $2, vip_plan_slug = $3, updated_at = now() WHERE id = $4",
    )
    .bind(after_until)
    .bind(after_perm)
    .bind(req.plan_slug.as_deref().map(str::trim))
    .bind(target_id)
    .execute(&mut *tx)
    .await?;

    let grant_id: Uuid = sqlx::query_scalar(
        "INSERT INTO vip_grants (admin_id, user_id, action, plan_slug, days, before_until, after_until, \
           before_perm, after_perm, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
    )
    .bind(admin_id)
    .bind(target_id)
    .bind(action)
    .bind(req.plan_slug.as_deref().map(str::trim))
    .bind(used_days)
    .bind(before_until)
    .bind(after_until)
    .bind(before_perm)
    .bind(after_perm)
    .bind(req.reason.trim())
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip, meta) \
         VALUES ($1,'GRANT_VIP','user',$2,$3,$4)",
    )
    .bind(admin_id)
    .bind(target_id)
    .bind(ip)
    .bind(json!({ "mode": mode, "days": used_days, "reason": req.reason }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let vip_active = after_perm || after_until.is_some_and(|t| t > Utc::now());
    let days_remaining = match after_until {
        Some(t) if !after_perm && t > Utc::now() => (t - Utc::now()).num_days() + 1,
        _ => 0,
    };
    Ok(VipMutationResp {
        user_id: target_id.to_string(),
        vip_active,
        vip_permanent: after_perm,
        vip_until: after_until,
        days_remaining,
        action: action.as_str().to_string(),
        grant_id: grant_id.to_string(),
    })
}

pub async fn grant_vip(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(body): Json<VipGrantReq>,
) -> AppResult<Json<VipMutationResp>> {
    let uid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let resp = apply_vip(&st, admin.id, uid, &body, super::ip_from_headers(&headers)).await?;
    Ok(Json(resp))
}

pub async fn bulk_vip(
    State(st): State<AppState>,
    admin: CurrentUser,
    headers: HeaderMap,
    Json(body): Json<BulkVipReq>,
) -> AppResult<Json<Value>> {
    let ip = super::ip_from_headers(&headers);
    let mut ok = 0usize;
    let mut failed: Vec<Value> = vec![];
    for raw in &body.user_ids {
        let uid = match Uuid::parse_str(raw.trim()) {
            Ok(u) => u,
            Err(_) => {
                failed.push(json!({ "id": raw, "error": "ID 无效" }));
                continue;
            }
        };
        let single = VipGrantReq {
            mode: body.mode.clone(),
            days: body.days,
            until: body.until,
            plan_slug: body.plan_slug.clone(),
            reason: body.reason.clone(),
        };
        match apply_vip(&st, admin.id, uid, &single, ip.clone()).await {
            Ok(_) => ok += 1,
            Err(e) => failed.push(json!({ "id": raw, "error": e.to_string() })),
        }
    }
    Ok(Json(json!({ "ok": ok, "failed": failed })))
}

fn push_grant_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (g.reason ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR u.nickname ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR a.nickname ILIKE ");
        qb.push_bind(q);
        qb.push(")");
    }
    if let Some(v) = &p.action {
        if !v.trim().is_empty() {
            qb.push(" AND g.action::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = parse_uuid(&p.admin_id) {
        qb.push(" AND g.admin_id = ").push_bind(v);
    }
    if let Some(v) = parse_uuid(&p.user_id) {
        qb.push(" AND g.user_id = ").push_bind(v);
    }
    if let Some(v) = parse_time(&p.from) {
        qb.push(" AND g.created_at >= ").push_bind(v);
    }
    if let Some(v) = parse_time(&p.to) {
        qb.push(" AND g.created_at <= ").push_bind(v);
    }
}

pub async fn list_vip_grants(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<VipGrantRow>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new(
        "SELECT count(*) FROM vip_grants g JOIN users a ON a.id = g.admin_id JOIN users u ON u.id = g.user_id WHERE 1=1",
    );
    push_grant_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT g.id, g.admin_id, g.user_id, g.action, g.plan_slug, g.days, g.before_until, \
                g.after_until, g.before_perm, g.after_perm, g.reason, g.created_at, \
                a.nickname AS admin_name, u.nickname AS user_name \
         FROM vip_grants g JOIN users a ON a.id = g.admin_id JOIN users u ON u.id = g.user_id WHERE 1=1",
    );
    push_grant_filters(&mut qb, &p);
    qb.push(" ORDER BY g.").push(grant_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let items = qb.build_query_as::<VipGrantRow>().fetch_all(&st.pool).await?;
    Ok(Json(Page::new(items, total, &p)))
}

// ============================================================ 资源检索 / 管理
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminResourceItem {
    #[serde(flatten)]
    pub base: ResourceDto,
    pub created_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
    pub approved_at: Option<DateTime<Utc>>,
    pub reject_reason: Option<String>,
}

fn push_resource_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (r.title ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR r.description ILIKE ");
        qb.push_bind(q);
        qb.push(")");
    }
    if let Some(v) = &p.category {
        if !v.trim().is_empty() {
            qb.push(" AND r.category_slug = ").push_bind(v.trim().to_string());
        }
    }
    if let Some(v) = &p.status {
        if !v.trim().is_empty() {
            qb.push(" AND r.status::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = &p.price_type {
        if !v.trim().is_empty() {
            qb.push(" AND r.price_type::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = parse_uuid(&p.author_id) {
        qb.push(" AND r.author_id = ").push_bind(v);
    }
    if p.include_deleted != Some(true) {
        qb.push(" AND r.deleted_at IS NULL");
    }
}

pub async fn list_resources(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<AdminResourceItem>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new(
        "SELECT count(*) FROM resources r JOIN users u ON u.id = r.author_id WHERE 1=1",
    );
    push_resource_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;

    let select = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id WHERE 1=1"
    );
    let mut qb = QueryBuilder::<Postgres>::new(select);
    push_resource_filters(&mut qb, &p);
    qb.push(" ORDER BY r.").push(resource_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let rows = qb.build_query_as::<ResourceRow>().fetch_all(&st.pool).await?;
    let items = rows
        .iter()
        .map(|r| AdminResourceItem {
            base: r.to_dto(vec![]),
            created_at: r.created_at,
            deleted_at: r.deleted_at,
            approved_at: r.approved_at,
            reject_reason: r.reject_reason.clone(),
        })
        .collect();
    Ok(Json(Page::new(items, total, &p)))
}

pub async fn update_resource(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<AdminResourcePatch>,
) -> AppResult<Json<Value>> {
    if body.reason.trim().is_empty() {
        return Err(AppError::Validation("请填写变更原因".into()));
    }
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let price_type = body
        .price_type
        .as_deref()
        .map(|s| PriceType::from_ui(s).ok_or(AppError::Validation("定价类型无效".into())))
        .transpose()?;
    let mut tx = st.pool.begin().await?;
    sqlx::query(
        "UPDATE resources SET title = COALESCE($1, title), description = COALESCE($2, description), \
           price = COALESCE($3, price), price_type = COALESCE($4, price_type), \
           category_slug = COALESCE($5, category_slug) WHERE id = $6",
    )
    .bind(body.title.as_deref().map(str::trim))
    .bind(body.description.as_deref())
    .bind(body.price)
    .bind(price_type)
    .bind(body.category.as_deref().map(str::trim))
    .bind(rid)
    .execute(&mut *tx)
    .await?;
    if let Some(code) = body.extract_code.as_deref() {
        if !code.trim().is_empty() {
            let enc = crypto::encrypt(&st.env.secret_enc_key, code.trim(), 1)?;
            sqlx::query(
                "INSERT INTO resource_secrets (resource_id, extract_code_enc, key_version) VALUES ($1,$2,1) \
                 ON CONFLICT (resource_id) DO UPDATE SET extract_code_enc = EXCLUDED.extract_code_enc, \
                 key_version = 1",
            )
            .bind(rid)
            .bind(enc)
            .execute(&mut *tx)
            .await?;
        }
    }
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) \
         VALUES ($1,'UPDATE_RESOURCE','resource',$2,$3)",
    )
    .bind(admin.id)
    .bind(rid)
    .bind(json!({ "reason": body.reason, "secretChanged": body.extract_code.is_some() }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_resource(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE resources SET deleted_at = now() WHERE id = $1")
        .bind(rid)
        .execute(&st.pool)
        .await?;
    super::record_audit(&st.pool, Some(admin.id), "DELETE_RESOURCE", Some("resource"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn restore_resource(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE resources SET deleted_at = NULL WHERE id = $1")
        .bind(rid)
        .execute(&st.pool)
        .await?;
    super::record_audit(&st.pool, Some(admin.id), "RESTORE_RESOURCE", Some("resource"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn review_resource(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    headers: HeaderMap,
    Json(body): Json<ReviewReq>,
) -> AppResult<Json<Value>> {
    super::moderator::do_review(&st, admin.id, &id, body, super::ip_from_headers(&headers)).await
}

// ============================================================ 站点设置（审核模式等）
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteSettings {
    /// true = 发布资源需人工审核；false = 发布后直接上架（免审核）
    pub resource_review_required: bool,
    pub updated_at: Option<DateTime<Utc>>,
}

async fn load_review_required(pool: &sqlx::PgPool) -> AppResult<bool> {
    let v: Option<String> =
        sqlx::query_scalar("SELECT value FROM site_settings WHERE key = 'resource_review_required'")
            .fetch_optional(pool)
            .await?;
    Ok(v.as_deref() != Some("false"))
}

pub async fn get_settings(
    State(st): State<AppState>,
    _admin: CurrentUser,
) -> AppResult<Json<SiteSettings>> {
    let updated_at: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT updated_at FROM site_settings WHERE key = 'resource_review_required'",
    )
    .fetch_optional(&st.pool)
    .await?;
    Ok(Json(SiteSettings {
        resource_review_required: load_review_required(&st.pool).await?,
        updated_at,
    }))
}

pub async fn update_settings(
    State(st): State<AppState>,
    admin: CurrentUser,
    Json(body): Json<Value>,
) -> AppResult<Json<SiteSettings>> {
    let required = body
        .get("resourceReviewRequired")
        .and_then(|v| v.as_bool())
        .ok_or(AppError::Validation("缺少 resourceReviewRequired 布尔字段".into()))?;
    sqlx::query(
        "INSERT INTO site_settings (key, value, updated_at) VALUES ('resource_review_required', $1, now()) \
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
    )
    .bind(if required { "true" } else { "false" })
    .execute(&st.pool)
    .await?;
    super::record_audit(&st.pool, Some(admin.id), "settings.update", Some("site"), None, None,
        json!({ "resource_review_required": required })).await;
    let updated_at: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT updated_at FROM site_settings WHERE key = 'resource_review_required'",
    )
    .fetch_optional(&st.pool)
    .await?;
    Ok(Json(SiteSettings { resource_review_required: required, updated_at }))
}

// ============================================================ 帖子检索 / 管理
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminRequestItem {
    #[serde(flatten)]
    pub base: crate::models::RequestDto,
    pub created_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

fn push_request_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (q.title ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR q.description ILIKE ");
        qb.push_bind(q);
        qb.push(")");
    }
    if let Some(v) = &p.category {
        if !v.trim().is_empty() {
            qb.push(" AND q.category_slug = ").push_bind(v.trim().to_string());
        }
    }
    if let Some(v) = &p.status {
        if !v.trim().is_empty() {
            qb.push(" AND q.status::text = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = parse_uuid(&p.author_id) {
        qb.push(" AND q.author_id = ").push_bind(v);
    }
    if p.include_deleted != Some(true) {
        qb.push(" AND q.deleted_at IS NULL");
    }
}

pub async fn list_requests(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<AdminRequestItem>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new(
        "SELECT count(*) FROM requests q JOIN users u ON u.id = q.author_id WHERE 1=1",
    );
    push_request_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;
    let select = format!("SELECT {REQ_COLUMNS} FROM requests q JOIN users u ON u.id = q.author_id WHERE 1=1");
    let mut qb = QueryBuilder::<Postgres>::new(select);
    push_request_filters(&mut qb, &p);
    qb.push(" ORDER BY q.").push(request_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let rows = qb.build_query_as::<crate::models::RequestRow>().fetch_all(&st.pool).await?;
    let items = rows
        .iter()
        .map(|r| AdminRequestItem {
            base: r.to_dto(None),
            created_at: r.created_at,
            deleted_at: r.deleted_at,
        })
        .collect();
    Ok(Json(Page::new(items, total, &p)))
}

pub async fn update_request(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<AdminRequestPatch>,
) -> AppResult<Json<Value>> {
    if body.reason.trim().is_empty() {
        return Err(AppError::Validation("请填写变更原因".into()));
    }
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query(
        "UPDATE requests SET title = COALESCE($1, title), description = COALESCE($2, description), \
           status = COALESCE($3::req_status, status) WHERE id = $4",
    )
    .bind(body.title.as_deref().map(str::trim))
    .bind(body.description.as_deref())
    .bind(body.status.as_deref().map(|s| s.trim().to_uppercase()))
    .bind(rid)
    .execute(&st.pool)
    .await?;
    super::record_audit(&st.pool, Some(admin.id), "UPDATE_REQUEST", Some("request"), Some(rid), None, json!({ "reason": body.reason })).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_request(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE requests SET deleted_at = now() WHERE id = $1")
        .bind(rid).execute(&st.pool).await?;
    super::record_audit(&st.pool, Some(admin.id), "DELETE_REQUEST", Some("request"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn close_request(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE requests SET status = 'CLOSED' WHERE id = $1")
        .bind(rid).execute(&st.pool).await?;
    super::record_audit(&st.pool, Some(admin.id), "CLOSE_REQUEST", Some("request"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn restore_request(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE requests SET deleted_at = NULL WHERE id = $1")
        .bind(rid).execute(&st.pool).await?;
    super::record_audit(&st.pool, Some(admin.id), "RESTORE_REQUEST", Some("request"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_reply(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    sqlx::query("UPDATE request_replies SET deleted_at = now() WHERE id = $1")
        .bind(rid).execute(&st.pool).await?;
    super::record_audit(&st.pool, Some(admin.id), "DELETE_REPLY", Some("reply"), Some(rid), None, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

// ============================================================ 举报
fn push_report_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (rp.reason ILIKE ").push_bind(q.clone());
        qb.push(" OR r.title ILIKE ").push_bind(q).push(")");
    }
    if let Some(v) = &p.status {
        if !v.trim().is_empty() {
            qb.push(" AND rp.status = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = parse_uuid(&p.resource_id) {
        qb.push(" AND rp.resource_id = ").push_bind(v);
    }
}

pub async fn list_reports(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<ReportRow>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new(
        "SELECT count(*) FROM reports rp JOIN resources r ON r.id = rp.resource_id JOIN users u ON u.id = rp.user_id WHERE 1=1",
    );
    push_report_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;
    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT rp.id, rp.resource_id, rp.user_id, rp.reason, rp.status, rp.resolved_by, rp.created_at, \
                r.title AS resource_title, u.nickname AS reporter_name \
         FROM reports rp JOIN resources r ON r.id = rp.resource_id JOIN users u ON u.id = rp.user_id WHERE 1=1",
    );
    push_report_filters(&mut qb, &p);
    qb.push(" ORDER BY rp.").push(report_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let items = qb.build_query_as::<ReportRow>().fetch_all(&st.pool).await?;
    Ok(Json(Page::new(items, total, &p)))
}

pub async fn resolve_report(
    State(st): State<AppState>,
    admin: CurrentUser,
    Path(id): Path<String>,
    Json(body): Json<ResolveReportReq>,
) -> AppResult<Json<Value>> {
    let rid = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    if body.action != "resolve" && body.action != "dismiss" {
        return Err(AppError::Validation("action 只能是 resolve / dismiss".into()));
    }
    let mut tx = st.pool.begin().await?;
    let report: Option<(Uuid, Uuid, String)> = sqlx::query_as(
        "SELECT resource_id, user_id, status FROM reports WHERE id = $1 FOR UPDATE",
    )
    .bind(rid)
    .fetch_optional(&mut *tx)
    .await?;
    let (resource_id, reporter_id, status) = report.ok_or(AppError::NotFound)?;
    if status != "OPEN" {
        return Err(AppError::BadRequest("该举报已处理".into()));
    }
    let new_status = if body.action == "dismiss" { "DISMISSED" } else { "RESOLVED" };
    sqlx::query("UPDATE reports SET status = $1, resolved_by = $2 WHERE id = $3")
        .bind(new_status).bind(admin.id).bind(rid).execute(&mut *tx).await?;

    if body.action == "resolve" && body.refund == Some(true) {
        // 全额返还该资源所有兑换者 + 首个举报者 +10
        let costs: Vec<(Uuid, i32)> = sqlx::query_as(
            "SELECT user_id, cost FROM redemptions WHERE resource_id = $1 AND cost > 0",
        )
        .bind(resource_id)
        .fetch_all(&mut *tx)
        .await?;
        for (uid, cost) in costs {
            super::change_points(
                &mut tx, uid, cost, PointReason::Refund,
                Some("resource"), Some(resource_id), Some("资源失效全额返还"),
            ).await?;
        }
        super::change_points(
            &mut tx, reporter_id, 10, PointReason::Refund,
            Some("report"), Some(rid), Some("举报失效核实"),
        ).await?;
    }
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) \
         VALUES ($1,'RESOLVE_REPORT','report',$2,$3)",
    )
    .bind(admin.id).bind(rid)
    .bind(json!({ "action": body.action, "refund": body.refund, "reason": body.reason }))
    .execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "status": new_status })))
}

// ============================================================ 审计日志
fn push_audit_filters<'q>(qb: &mut QueryBuilder<'q, Postgres>, p: &SearchParams) {
    if let Some(q) = p.like() {
        qb.push(" AND (a.action ILIKE ");
        qb.push_bind(q.clone());
        qb.push(" OR a.meta::text ILIKE ");
        qb.push_bind(q);
        qb.push(")");
    }
    if let Some(v) = &p.action {
        if !v.trim().is_empty() {
            qb.push(" AND a.action = ").push_bind(v.trim().to_uppercase());
        }
    }
    if let Some(v) = parse_uuid(&p.actor_id) {
        qb.push(" AND a.actor_id = ").push_bind(v);
    }
    if let Some(v) = &p.target_type {
        if !v.trim().is_empty() {
            qb.push(" AND a.target_type = ").push_bind(v.trim().to_string());
        }
    }
    if let Some(v) = parse_time(&p.from) {
        qb.push(" AND a.created_at >= ").push_bind(v);
    }
    if let Some(v) = parse_time(&p.to) {
        qb.push(" AND a.created_at <= ").push_bind(v);
    }
}

pub async fn list_audit_logs(
    State(st): State<AppState>,
    Query(mut p): Query<SearchParams>,
) -> AppResult<Json<Page<AuditRow>>> {
    p.normalize();
    let mut cq = QueryBuilder::<Postgres>::new(
        "SELECT count(*) FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id WHERE 1=1",
    );
    push_audit_filters(&mut cq, &p);
    let total: i64 = cq.build_query_scalar().fetch_one(&st.pool).await?;
    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT a.id, a.actor_id, a.action, a.target_type, a.target_id, a.ip, a.meta, a.created_at, \
                u.nickname AS actor_name \
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id WHERE 1=1",
    );
    push_audit_filters(&mut qb, &p);
    qb.push(" ORDER BY a.").push(audit_sort(p.sort.as_deref().unwrap_or("")));
    qb.push(" LIMIT ").push_bind(p.limit()).push(" OFFSET ").push_bind(p.offset());
    let items = qb.build_query_as::<AuditRow>().fetch_all(&st.pool).await?;
    Ok(Json(Page::new(items, total, &p)))
}
