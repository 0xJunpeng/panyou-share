use crate::{models::PlanRow, state::AppState};
use axum::{extract::State, Json};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::FromRow;

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryDto {
    pub slug: String,
    pub name: String,
    pub icon: String,
    pub color: Option<String>,
    pub bg: Option<String>,
    pub sort: i16,
    pub count: i64,
}

pub async fn categories(State(st): State<AppState>) -> Result<Json<Vec<CategoryDto>>, crate::error::AppError> {
    let rows = sqlx::query_as::<_, CategoryDto>(
        "SELECT c.*, (SELECT count(*) FROM resources r WHERE r.category_slug = c.slug \
           AND r.status = 'APPROVED' AND r.deleted_at IS NULL) AS count \
         FROM categories c ORDER BY c.sort",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows))
}

pub async fn plans(State(st): State<AppState>) -> Result<Json<Vec<PlanRow>>, crate::error::AppError> {
    let rows = sqlx::query_as::<_, PlanRow>("SELECT * FROM vip_plans WHERE active = true ORDER BY sort")
        .fetch_all(&st.pool)
        .await?;
    Ok(Json(rows))
}

pub async fn tasks() -> Json<Vec<Value>> {
    Json(vec![
        json!({"id":"t1","icon":"ph:calendar-check-fill","title":"每日签到","desc":"+5 ~ +30 积分","points":"签到","action":"去签到","done":false}),
        json!({"id":"t2","icon":"ph:question-fill","title":"在求资源区解答 1 次","desc":"+40 积分（被采纳后）","points":"+40","action":"去解答","done":false}),
        json!({"id":"t3","icon":"ph:cloud-arrow-up-fill","title":"分享 1 个资源并通过审核","desc":"+30 积分","points":"+30","action":"去分享","done":false}),
        json!({"id":"t4","icon":"ph:user-plus-fill","title":"邀请 1 位好友注册","desc":"+50 积分","points":"+50","action":"去邀请","done":false}),
        json!({"id":"t5","icon":"ph:star-fill","title":"给资源写一条有效评论","desc":"+2 积分","points":"+2","action":"去评论","done":false}),
        json!({"id":"t6","icon":"ph:eye-fill","title":"浏览 5 个资源详情页","desc":"+5 积分","points":"+5","action":"去浏览","done":false}),
    ])
}

#[derive(Debug, FromRow, Serialize)]
pub struct LeaderItem {
    pub name: String,
    pub points: String,
}

pub async fn leaderboard(State(st): State<AppState>) -> Result<Json<Vec<LeaderItem>>, crate::error::AppError> {
    let rows = sqlx::query_as::<_, LeaderItem>(
        "SELECT '@' || nickname AS name, '+' || to_char(points, 'FM999,999,999') AS points \
         FROM users WHERE status = 'ACTIVE' ORDER BY points DESC, created_at ASC LIMIT 4",
    )
    .fetch_all(&st.pool)
    .await?;
    Ok(Json(rows))
}

pub async fn stats(State(st): State<AppState>) -> Result<Json<Value>, crate::error::AppError> {
    let users: i64 = sqlx::query_scalar("SELECT count(*) FROM users").fetch_one(&st.pool).await?;
    let resources: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM resources WHERE status = 'APPROVED' AND deleted_at IS NULL",
    )
    .fetch_one(&st.pool)
    .await?;
    // 真实口径：点击量 = 详情页访问次数；兑换数 = 提取码兑换次数
    let views: i64 = sqlx::query_scalar("SELECT count(*) FROM resource_views")
        .fetch_one(&st.pool)
        .await?;
    let redeems: i64 = sqlx::query_scalar("SELECT count(*) FROM redemptions")
        .fetch_one(&st.pool)
        .await?;
    // 在线人数 = 3 分钟内有心跳的登录用户；今日签到人数按北京时间统计
    let online: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM active_sessions WHERE last_seen > now() - interval '3 minutes'",
    )
    .fetch_one(&st.pool)
    .await?;
    let checked_today: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM checkins WHERE check_date = (now() AT TIME ZONE 'Asia/Shanghai')::date",
    )
    .fetch_one(&st.pool)
    .await?;
    Ok(Json(json!({
        "users": users, "resources": resources,
        "views": views, "redeems": redeems,
        "online": online, "checkedToday": checked_today
    })))
}
