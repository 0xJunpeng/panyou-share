use crate::{
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{CheckinResp, CheckinRow, PointReason},
    state::AppState,
};
use axum::{extract::State, Json};
use chrono::{Duration, NaiveDate, Utc};
use serde::Serialize;
use serde_json::json;

const REWARDS: [i32; 7] = [5, 8, 10, 15, 20, 25, 30];

/// 站点时区 Asia/Shanghai 的「今天」
fn today_shanghai() -> NaiveDate {
    (Utc::now() + Duration::hours(8)).date_naive()
}

async fn last_7_days(pool: &sqlx::PgPool, user_id: uuid::Uuid, today: NaiveDate) -> Vec<bool> {
    let rows = sqlx::query_as::<_, CheckinRow>(
        "SELECT check_date, streak_day, reward FROM checkins \
         WHERE user_id = $1 AND check_date BETWEEN $2 AND $3",
    )
    .bind(user_id)
    .bind(today - Duration::days(6))
    .bind(today)
    .fetch_all(pool)
    .await
    .unwrap_or_default();
    (0..7)
        .map(|i| {
            let d = today - Duration::days(6 - i);
            rows.iter().any(|r| r.check_date == d)
        })
        .collect()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarResp {
    pub days: Vec<bool>,
    pub checked_today: bool,
    pub streak: i16,
    pub next_reward: i32,
    pub today: String,
}

pub async fn calendar(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<CalendarResp>> {
    let today = today_shanghai();
    let days = last_7_days(&st.pool, user.id, today).await;
    let streak: i16 = sqlx::query_scalar(
        "SELECT streak_day FROM checkins WHERE user_id = $1 ORDER BY check_date DESC LIMIT 1",
    )
    .bind(user.id)
    .fetch_optional(&st.pool)
    .await?
    .unwrap_or(0);
    let next_idx = if streak >= 7 { 0 } else { streak as usize };
    Ok(Json(CalendarResp {
        checked_today: days[6],
        days,
        streak,
        next_reward: REWARDS[next_idx],
        today: today.format("%Y-%m-%d").to_string(),
    }))
}

pub async fn checkin(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<CheckinResp>> {
    let today = today_shanghai();
    let mut tx = st.pool.begin().await?;

    let exists: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT id FROM checkins WHERE user_id = $1 AND check_date = $2",
    )
    .bind(user.id)
    .bind(today)
    .fetch_optional(&mut *tx)
    .await?;
    if exists.is_some() {
        return Err(AppError::AlreadyCheckedIn);
    }

    let last = sqlx::query_as::<_, CheckinRow>(
        "SELECT check_date, streak_day, reward FROM checkins \
         WHERE user_id = $1 ORDER BY check_date DESC LIMIT 1",
    )
    .bind(user.id)
    .fetch_optional(&mut *tx)
    .await?;

    let consecutive = last
        .as_ref()
        .is_some_and(|l| l.check_date == today - Duration::days(1) && l.streak_day < 7);
    let streak: i16 = if consecutive { last.as_ref().unwrap().streak_day + 1 } else { 1 };
    let reward = REWARDS[(streak - 1) as usize];

    let ins = sqlx::query(
        "INSERT INTO checkins (user_id, check_date, streak_day, reward) VALUES ($1,$2,$3,$4) \
         ON CONFLICT (user_id, check_date) DO NOTHING",
    )
    .bind(user.id)
    .bind(today)
    .bind(streak)
    .bind(reward)
    .execute(&mut *tx)
    .await?;
    if ins.rows_affected() == 0 {
        return Err(AppError::AlreadyCheckedIn);
    }

    let balance = super::change_points(
        &mut tx,
        user.id,
        reward,
        PointReason::Checkin,
        Some("checkin"),
        None,
        Some(&format!("每日签到 · 连续第 {} 天", streak)),
    )
    .await?;

    sqlx::query(
        "INSERT INTO audit_logs (actor_id, action, target_type, meta) VALUES ($1,'CHECKIN','checkin',$2)",
    )
    .bind(user.id)
    .bind(json!({ "streak": streak, "reward": reward }))
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    let days = last_7_days(&st.pool, user.id, today).await;
    Ok(Json(CheckinResp {
        reward,
        streak,
        balance,
        check_date: today.format("%Y-%m-%d").to_string(),
        days,
    }))
}
