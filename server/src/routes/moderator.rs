use crate::{
    error::{AppError, AppResult},
    models::{ResourceRow, ReviewReq, RES_COLUMNS},
    state::AppState,
};
use axum::{extract::State, Json};
use serde_json::json;
use uuid::Uuid;

pub async fn pending_resources(
    State(st): State<AppState>,
) -> AppResult<Json<Vec<crate::models::ResourceDto>>> {
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE r.status = 'PENDING' AND r.deleted_at IS NULL ORDER BY r.created_at ASC"
    );
    let rows = sqlx::query_as::<_, ResourceRow>(&sql)
        .fetch_all(&st.pool)
        .await?;
    Ok(Json(rows.iter().map(|r| r.to_dto(vec![])).collect()))
}

pub async fn list_reports(
    State(st): State<AppState>,
) -> AppResult<Json<Vec<crate::models::ReportRow>>> {
    let rows = sqlx::query_as::<_, crate::models::ReportRow>(
        "SELECT rp.id, rp.resource_id, rp.user_id, rp.reason, rp.status, rp.resolved_by, rp.created_at, \
                r.title AS resource_title, u.nickname AS reporter_name \
         FROM reports rp JOIN resources r ON r.id = rp.resource_id JOIN users u ON u.id = rp.user_id \
         WHERE rp.status = 'OPEN' ORDER BY rp.created_at DESC",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows))
}

/// 审核状态机 PENDING → APPROVED / REJECTED；通过时对作者 +30（同一事务）。
/// admin 与 moderator 复用，避免两套口径。
pub async fn do_review(
    st: &AppState,
    actor: Uuid,
    id: &str,
    body: ReviewReq,
    ip: Option<String>,
) -> AppResult<Json<serde_json::Value>> {
    let mut tx = st.pool.begin().await?;
    let sql = format!(
        "SELECT {RES_COLUMNS} FROM resources r JOIN users u ON u.id = r.author_id \
         WHERE (r.legacy_key = $1 OR r.id::text = $1) AND r.deleted_at IS NULL FOR UPDATE OF r"
    );
    let res = sqlx::query_as::<_, ResourceRow>(&sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;
    if res.status != crate::models::ResStatus::Pending {
        return Err(AppError::BadRequest("该资源已审核过".into()));
    }
    if !body.approve && body.reason.as_deref().unwrap_or("").trim().is_empty() {
        return Err(AppError::Validation("驳回需填写原因".into()));
    }

    if body.approve {
        sqlx::query(
            "UPDATE resources SET status = 'APPROVED', approved_at = now(), reject_reason = NULL WHERE id = $1",
        )
        .bind(res.id)
        .execute(&mut *tx)
        .await?;
        super::change_points(
            &mut tx,
            res.author_id,
            30,
            crate::models::PointReason::Publish,
            Some("resource"),
            Some(res.id),
            Some("发布资源审核通过"),
        )
        .await?;
    } else {
        sqlx::query("UPDATE resources SET status = 'REJECTED', reject_reason = $1 WHERE id = $2")
            .bind(body.reason.as_deref().map(str::trim))
            .bind(res.id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, target_id, ip, meta) \
         VALUES ($1,'REVIEW_RESOURCE','resource',$2,$3,$4)",
    )
    .bind(actor)
    .bind(res.id)
    .bind(ip)
    .bind(json!({ "approve": body.approve, "reason": body.reason }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({ "ok": true, "status": if body.approve { "APPROVED" } else { "REJECTED" } })))
}

pub async fn review_resource(
    State(st): State<AppState>,
    user: crate::middleware::CurrentUser,
    axum::extract::Path(id): axum::extract::Path<String>,
    headers: axum::http::HeaderMap,
    Json(body): Json<ReviewReq>,
) -> AppResult<Json<serde_json::Value>> {
    let ip = super::ip_from_headers(&headers);
    do_review(&st, user.id, &id, body, ip).await
}

pub async fn resolve_report(
    State(st): State<AppState>,
    user: crate::middleware::CurrentUser,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(body): Json<crate::models::ResolveReportReq>,
) -> AppResult<Json<serde_json::Value>> {
    admin_resolve(&st, user.id, &id, body).await
}

pub async fn admin_resolve(
    st: &AppState,
    actor: Uuid,
    id: &str,
    body: crate::models::ResolveReportReq,
) -> AppResult<Json<serde_json::Value>> {
    let rid = Uuid::parse_str(id).map_err(|_| AppError::NotFound)?;
    let status = if body.action == "dismiss" { "DISMISSED" } else { "RESOLVED" };
    sqlx::query("UPDATE reports SET status = $1, resolved_by = $2 WHERE id = $3 AND status = 'OPEN'")
        .bind(status)
        .bind(actor)
        .bind(rid)
        .execute(&st.pool)
        .await?;
    super::record_audit(
        &st.pool,
        Some(actor),
        "RESOLVE_REPORT",
        Some("report"),
        Some(rid),
        None,
        json!({ "action": body.action, "reason": body.reason }),
    )
    .await;
    Ok(Json(json!({ "ok": true, "status": status })))
}
