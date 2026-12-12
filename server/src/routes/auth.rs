use crate::{
    crypto,
    error::{constraint_name, AppError, AppResult},
    jwt,
    middleware::CurrentUser,
    models::{
        CaptchaResp, DeleteAccountReq, LoginReq, MeResp, RefreshReq, RegisterReq, Role,
        SendCodeReq, SendCodeResp, TokenResp, UserRow, UserStatus,
    },
    password, reserved,
    state::AppState,
};
use axum::{extract::ConnectInfo, extract::State, http::HeaderMap, Json};
use chrono::{DateTime, Duration, Utc};
use sqlx::PgPool;
use uuid::Uuid;

fn ua_ip(headers: &HeaderMap) -> (Option<String>, Option<String>) {
    let ua = headers
        .get("user-agent")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.chars().take(200).collect::<String>());
    let ip = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string());
    (ua, ip)
}

/// 邮箱归一化 + 基础格式校验（不引入 regex 依赖）
fn normalize_email(raw: &str) -> AppResult<String> {
    let e = raw.trim().to_lowercase();
    if e.len() < 6 || e.len() > 254 || e.contains(' ') {
        return Err(AppError::Validation("邮箱格式不正确".into()));
    }
    let (local, domain) = e
        .split_once('@')
        .ok_or_else(|| AppError::Validation("邮箱格式不正确".into()))?;
    if local.is_empty()
        || domain.is_empty()
        || !domain.contains('.')
        || domain.starts_with('.')
        || domain.ends_with('.')
        || domain.contains("..")
    {
        return Err(AppError::Validation("邮箱格式不正确".into()));
    }
    if !e
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "@._+-".contains(c))
    {
        return Err(AppError::Validation("邮箱包含非法字符".into()));
    }
    Ok(e)
}

/// 生成人机验证挑战。SVG 为点阵图形，答案只以 pepper 哈希入库。
pub async fn captcha(
    State(st): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<CaptchaResp>> {
    // 顺手清理过期挑战，避免表膨胀
    sqlx::query("DELETE FROM captcha_challenges WHERE expires_at < now() - interval '1 hour'")
        .execute(&st.pool)
        .await?;
    let (answer, svg) = crate::captcha::generate();
    let id = Uuid::new_v4();
    let hash = crypto::digest_with_pepper(
        &format!("{id}:{answer}"),
        &st.env.secret_enc_key,
    );
    let expires = Utc::now() + Duration::seconds(st.env.captcha_ttl_sec);
    let (_ua, ip) = ua_ip(&headers);
    sqlx::query(
        "INSERT INTO captcha_challenges (id, answer_hash, expires_at, ip) VALUES ($1,$2,$3,$4)",
    )
    .bind(id)
    .bind(hash)
    .bind(expires)
    .bind(ip)
    .execute(&st.pool)
    .await?;
    Ok(Json(CaptchaResp {
        id: id.to_string(),
        svg,
        ttl: st.env.captcha_ttl_sec,
        dev_answer: st.env.dev_return_code.then_some(answer),
    }))
}

/// 校验并消费人机验证挑战（行锁 + 一次性 + 限尝试次数）
async fn consume_captcha(st: &AppState, captcha_id: &str, answer: &str) -> AppResult<()> {
    let id = Uuid::parse_str(captcha_id.trim())
        .map_err(|_| AppError::Validation("人机验证已失效，请刷新验证码".into()))?;
    let mut tx = st.pool.begin().await?;
    let row: Option<(String, DateTime<Utc>, Option<DateTime<Utc>>, i16)> = sqlx::query_as(
        "SELECT answer_hash, expires_at, consumed_at, attempts \
         FROM captcha_challenges WHERE id = $1 FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let (expected, expires_at, consumed_at, attempts) =
        row.ok_or_else(|| AppError::Validation("人机验证已失效，请刷新验证码".into()))?;
    if consumed_at.is_some() || expires_at <= Utc::now() {
        return Err(AppError::Validation("人机验证已失效，请刷新验证码".into()));
    }
    if attempts >= st.env.captcha_max_attempts as i16 {
        return Err(AppError::Validation("尝试次数过多，请刷新验证码".into()));
    }
    let normalized = crate::captcha::normalize_answer(answer);
    let actual = crypto::digest_with_pepper(
        &format!("{id}:{normalized}"),
        &st.env.secret_enc_key,
    );
    if actual != expected {
        sqlx::query("UPDATE captcha_challenges SET attempts = attempts + 1 WHERE id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(AppError::Validation("人机验证答案不正确".into()));
    }
    sqlx::query("UPDATE captcha_challenges SET consumed_at = now() WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// 发送邮箱验证码：先过人机验证，再做邮箱冷却 / 已注册检查，最后入库并发送。
pub async fn send_code(
    State(st): State<AppState>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>,
    Json(body): Json<SendCodeReq>,
) -> AppResult<Json<SendCodeResp>> {
    let email = normalize_email(&body.email)?;
    if body.purpose != "REGISTER" {
        return Err(AppError::Validation("不支持的验证码用途".into()));
    }
    // 优先取反向代理传来的 X-Forwarded-For，直连时回退 socket 真实 IP
    let ip = ua_ip(&headers).1.unwrap_or_else(|| addr.ip().to_string());
    // ---- IP 风控（滑动窗口，放在人机验证之前，避免被拦截的请求白白消耗验证码）----
    // 1) 每个 IP 每 ip_cooldown 秒最多发送 1 条
    let cool_hit: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT created_at FROM verification_codes WHERE ip = $1 \
         AND created_at > now() - make_interval(secs => $2) \
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&ip)
    .bind(st.env.email_code_ip_cooldown_sec as f64)
    .fetch_optional(&st.pool)
    .await?;
    if cool_hit.is_some() {
        return Err(AppError::Validation(format!(
            "发送过于频繁，同一个 IP 每 {} 秒只能发送一次验证码，请稍后再试",
            st.env.email_code_ip_cooldown_sec
        )));
    }
    // 2) ban_window 窗口内发送数达到 ban_max → 该 IP 短暂禁用（随着旧记录滑出窗口自动解封）
    let window_cnt: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM verification_codes WHERE ip = $1 \
         AND created_at > now() - make_interval(secs => $2)",
    )
    .bind(&ip)
    .bind(st.env.email_code_ip_ban_window_sec as f64)
    .fetch_one(&st.pool)
    .await?;
    if window_cnt >= st.env.email_code_ip_ban_max as i64 {
        tracing::warn!(ip = %ip, count = window_cnt, "IP 发送验证码过于频繁，已短暂禁用");
        return Err(AppError::TooManyRequests(format!(
            "该 IP 发送验证码过于频繁，已被暂时禁用，约 {} 分钟后自动恢复",
            (st.env.email_code_ip_ban_window_sec / 60).max(1)
        )));
    }

    consume_captcha(&st, &body.captcha_id, &body.captcha_answer).await?;

    // 顺手清理过期验证码（每次发码时清理，避免表无限增长）
    let _ = sqlx::query("DELETE FROM verification_codes WHERE expires_at < now() - interval '1 day'")
        .execute(&st.pool)
        .await;

    let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM users WHERE email_lower = $1")
        .bind(&email)
        .fetch_optional(&st.pool)
        .await?;
    if exists.is_some() {
        return Err(AppError::Conflict("该邮箱已注册，请直接登录".into()));
    }

    let last: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT created_at FROM verification_codes WHERE email = $1 AND purpose = $2 \
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&email)
    .bind(&body.purpose)
    .fetch_optional(&st.pool)
    .await?;
    if let Some(t) = last {
        if (Utc::now() - t).num_seconds() < st.env.email_code_cooldown_sec {
            return Err(AppError::Validation("发送过于频繁，请稍后再试".into()));
        }
    }

    let code = crypto::numeric_code();
    let id = Uuid::new_v4();
    let hash = crypto::digest_with_pepper(
        &format!("{id}:{email}:{code}"),
        &st.env.secret_enc_key,
    );
    let expires = Utc::now() + Duration::seconds(st.env.email_code_ttl_sec);
    // ip 已在函数开头取好（X-Forwarded-For 优先，socket IP 兜底），这里直接入库
    sqlx::query(
        "INSERT INTO verification_codes (id, email, purpose, code_hash, expires_at, ip) \
         VALUES ($1,$2,$3,$4,$5,$6)",
    )
    .bind(id)
    .bind(&email)
    .bind(&body.purpose)
    .bind(hash)
    .bind(expires)
    .bind(ip)
    .execute(&st.pool)
    .await?;

    if let Err(e) = st
        .mailer
        .send_code(&email, &code, st.env.email_code_ttl_sec)
        .await
    {
        // 发送失败删掉刚插入的码，避免冷却期把用户卡住
        sqlx::query("DELETE FROM verification_codes WHERE id = $1")
            .bind(id)
            .execute(&st.pool)
            .await?;
        return Err(e);
    }

    let dev = st.env.dev_return_code && st.mailer.is_dev_mode();
    super::record_audit(
        &st.pool,
        None,
        "EMAIL_CODE_SENT",
        Some("email"),
        None,
        None,
        serde_json::json!({ "email": email }),
    )
    .await;
    Ok(Json(SendCodeResp {
        ok: true,
        expires_in: st.env.email_code_ttl_sec,
        dev_code: dev.then_some(code),
        outbox_hint: st.mailer.is_dev_mode().then(|| {
            format!(
                "开发模式：邮件写入 {} 目录，验证码也已在上方显示",
                st.env.mail_outbox_dir.as_deref().unwrap_or("outbox")
            )
        }),
    }))
}

async fn issue_pair(
    st: &AppState,
    u: &UserRow,
    ua: Option<String>,
    ip: Option<String>,
) -> AppResult<TokenResp> {
    let access = jwt::issue(
        &u.id.to_string(),
        u.role.as_str(),
        "access",
        &st.env.jwt_access_secret,
        st.env.jwt_access_ttl_min * 60,
    )?;
    let refresh = jwt::issue(
        &u.id.to_string(),
        u.role.as_str(),
        "refresh",
        &st.env.jwt_refresh_secret,
        st.env.jwt_refresh_ttl_days * 86400,
    )?;
    let hash = jwt::hash_refresh(&refresh);
    let expires = Utc::now() + Duration::days(st.env.jwt_refresh_ttl_days);
    sqlx::query(
        "INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, ip) \
         VALUES ($1,$2,$3,$4,$5)",
    )
    .bind(u.id)
    .bind(hash)
    .bind(expires)
    .bind(ua)
    .bind(ip)
    .execute(&st.pool)
    .await?;
    Ok(TokenResp {
        access_token: access,
        refresh_token: refresh,
        expires_in: st.env.jwt_access_ttl_min * 60,
        user: MeResp::from_row(u),
    })
}

pub async fn register(
    State(st): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<RegisterReq>,
) -> AppResult<Json<TokenResp>> {
    let (username, lower) = reserved::validate_username(&body.username)?;
    reserved::validate_password(&body.password)?;
    let email_raw = body.email.trim();
    if email_raw.is_empty() {
        return Err(AppError::Validation("请填写邮箱地址".into()));
    }
    let code = body.code.trim();
    if code.len() != 6 || !code.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::Validation("请先获取并填写 6 位邮箱验证码".into()));
    }
    let email = normalize_email(email_raw)?;
    // 显式检查唯一性：用户名 / 邮箱（含交叉冲突：邮箱不能与已有用户名同名，反之亦然）
    let taken: Option<String> = sqlx::query_scalar(
        "SELECT 'username' FROM users WHERE username_lower = $1 \
         UNION ALL SELECT 'email' FROM users WHERE email_lower = $2 \
         UNION ALL SELECT 'username' FROM users WHERE username_lower = $2 \
         UNION ALL SELECT 'email' FROM users WHERE email_lower = $1 LIMIT 1",
    )
    .bind(&lower)
    .bind(&email)
    .fetch_optional(&st.pool)
    .await?;
    match taken.as_deref() {
        Some("username") => return Err(AppError::DuplicateUsername),
        Some("email") => return Err(AppError::Conflict("该邮箱已被注册".into())),
        _ => {}
    }
    let nickname = body
        .nickname
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&username)
        .to_string();
    if nickname.chars().count() > 32 {
        return Err(AppError::Validation("昵称最长 32 字".into()));
    }

    let hash = password::hash_password(
        &body.password,
        st.env.argon2_m_cost,
        st.env.argon2_t_cost,
        st.env.argon2_p_cost,
    )
    .map_err(|e| AppError::Internal(format!("密码哈希失败: {e}")))?;

    let invited_by = match body.invite_code.as_deref() {
        Some(code) if !code.trim().is_empty() => {
            let found: Option<Uuid> = sqlx::query_scalar("SELECT id FROM users WHERE invite_code = $1")
                .bind(code.trim())
                .fetch_optional(&st.pool)
                .await?;
            found
        }
        _ => None,
    };

    let mut last_err: Option<AppError> = None;
    for _ in 0..3 {
        let invite_code = crypto::random_token(6);
        let mut tx = st.pool.begin().await?;

        // 1) 校验并消费邮箱验证码：与建号同事务，防止验证码被重复使用
        let vrow: Option<(Uuid, String, i16)> = sqlx::query_as(
            "SELECT id, code_hash, attempts FROM verification_codes \
             WHERE email = $1 AND purpose = 'REGISTER' AND consumed_at IS NULL \
               AND expires_at > now() \
             ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
        )
        .bind(&email)
        .fetch_optional(&mut *tx)
        .await?;
        let (vid, expected, attempts) =
            vrow.ok_or_else(|| AppError::Validation("验证码无效或已过期，请重新获取".into()))?;
        if attempts >= st.env.email_code_max_attempts as i16 {
            return Err(AppError::Validation("验证码尝试次数过多，请重新获取".into()));
        }
        let actual = crypto::digest_with_pepper(
            &format!("{vid}:{email}:{code}"),
            &st.env.secret_enc_key,
        );
        if actual != expected {
            sqlx::query("UPDATE verification_codes SET attempts = attempts + 1 WHERE id = $1")
                .bind(vid)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            return Err(AppError::Validation("邮箱验证码不正确".into()));
        }
        sqlx::query("UPDATE verification_codes SET consumed_at = now() WHERE id = $1")
            .bind(vid)
            .execute(&mut *tx)
            .await?;

        // 2) 建号（邮箱唯一由部分唯一索引 idx_users_email_lower 兜底）
        let res = sqlx::query_as::<_, UserRow>(
            "INSERT INTO users \
             (username, username_lower, password_hash, nickname, invite_code, invited_by, \
              email, email_lower, email_verified) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING *",
        )
        .bind(&username)
        .bind(&lower)
        .bind(&hash)
        .bind(&nickname)
        .bind(&invite_code)
        .bind(invited_by)
        .bind(&email)
        .bind(&email)
        .fetch_one(&mut *tx)
        .await;

        let user = match res {
            Ok(u) => u,
            Err(sqlx::Error::Database(db)) if db.is_unique_violation() => {
                let c = db.constraint().unwrap_or("").to_string();
                if c.contains("username") {
                    return Err(AppError::DuplicateUsername);
                }
                if c.contains("email") {
                    return Err(AppError::Conflict("该邮箱已被注册".into()));
                }
                last_err = Some(AppError::Db(sqlx::Error::Database(db)));
                continue; // invite_code 碰撞：tx 丢弃即回滚，换码重试
            }
            Err(e) => return Err(AppError::Db(e)),
        };

        if let Some(inviter) = invited_by {
            if inviter != user.id {
                let ins = sqlx::query(
                    "INSERT INTO invitations (inviter_id, invitee_id, reward) VALUES ($1,$2,50) \
                     ON CONFLICT (invitee_id) DO NOTHING",
                )
                .bind(inviter)
                .bind(user.id)
                .execute(&mut *tx)
                .await?;
                if ins.rows_affected() > 0 {
                    super::change_points(
                        &mut tx,
                        inviter,
                        50,
                        crate::models::PointReason::Invite,
                        Some("user"),
                        Some(user.id),
                        Some("邀请好友注册"),
                    )
                    .await?;
                }
            }
        }
        tx.commit().await?;
        let (ua, ip) = ua_ip(&headers);
        super::record_audit(
            &st.pool,
            Some(user.id),
            "REGISTER",
            Some("user"),
            Some(user.id),
            ip.clone(),
            serde_json::json!({ "username": user.username, "email": email }),
        )
        .await;
        return Ok(Json(issue_pair(&st, &user, ua, ip).await?));
    }
    Err(last_err.unwrap_or(AppError::Internal("注册失败".into())))
}

pub async fn login(
    State(st): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<LoginReq>,
) -> AppResult<Json<TokenResp>> {
    // 登录标识支持用户名或已验证邮箱
    let ident = body.username.trim().to_lowercase();
    let sql = if ident.contains('@') {
        "SELECT * FROM users WHERE email_lower = $1"
    } else {
        "SELECT * FROM users WHERE username_lower = $1"
    };
    let user = sqlx::query_as::<_, UserRow>(sql)
        .bind(&ident)
        .fetch_optional(&st.pool)
        .await?;
    // 无论用户是否存在都做一次哈希校验，降低时序侧信道
    let dummy = "$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    let (valid, user) = match user {
        Some(u) => (password::verify_password(&body.password, &u.password_hash), Some(u)),
        None => {
            password::verify_password(&body.password, dummy);
            (false, None)
        }
    };
    if !valid || user.is_none() {
        return Err(AppError::Unauthorized);
    }
    let user = user.unwrap();
    if user.deleted_at.is_some() {
        return Err(AppError::Unauthorized);
    }
    if user.status != UserStatus::Active {
        return Err(AppError::AccountSuspended);
    }
    let (ua, ip) = ua_ip(&headers);
    super::record_audit(
        &st.pool,
        Some(user.id),
        "LOGIN",
        Some("user"),
        Some(user.id),
        ip.clone(),
        serde_json::json!({}),
    )
    .await;
    Ok(Json(issue_pair(&st, &user, ua, ip).await?))
}

pub async fn refresh(
    State(st): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<RefreshReq>,
) -> AppResult<Json<TokenResp>> {
    let claims = jwt::verify(&body.refresh_token, &st.env.jwt_refresh_secret)?;
    if claims.typ != "refresh" {
        return Err(AppError::Unauthorized);
    }
    let hash = jwt::hash_refresh(&body.refresh_token);
    let uid = Uuid::parse_str(&claims.sub).map_err(|_| AppError::Unauthorized)?;

    let stored: Option<(Uuid, chrono::DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, expires_at FROM refresh_tokens \
         WHERE token_hash = $1 AND user_id = $2 AND revoked_at IS NULL",
    )
    .bind(&hash)
    .bind(uid)
    .fetch_optional(&st.pool)
    .await?;
    let (token_id, expires_at) = stored.ok_or(AppError::Unauthorized)?;
    if expires_at <= Utc::now() {
        return Err(AppError::TokenExpired);
    }

    // 轮换：旧 refresh 立即作废
    sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1")
        .bind(token_id)
        .execute(&st.pool)
        .await?;

    let user = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(uid)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::Unauthorized)?;
    if user.deleted_at.is_some() {
        return Err(AppError::Unauthorized);
    }
    if user.status != UserStatus::Active {
        return Err(AppError::AccountSuspended);
    }
    let (ua, ip) = ua_ip(&headers);
    Ok(Json(issue_pair(&st, &user, ua, ip).await?))
}

pub async fn logout(
    State(st): State<AppState>,
    Json(body): Json<RefreshReq>,
) -> AppResult<Json<serde_json::Value>> {
    let hash = jwt::hash_refresh(&body.refresh_token);
    sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1")
        .bind(hash)
        .execute(&st.pool)
        .await?;
    Ok(Json(serde_json::json!({ "ok": true })))
}

pub async fn change_password(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<crate::models::ChangePasswordReq>,
) -> AppResult<Json<serde_json::Value>> {
    reserved::validate_password(&body.new_password)?;
    let row = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    if !password::verify_password(&body.old_password, &row.password_hash) {
        return Err(AppError::Validation("原密码不正确".into()));
    }
    let hash = password::hash_password(
        &body.new_password,
        st.env.argon2_m_cost,
        st.env.argon2_t_cost,
        st.env.argon2_p_cost,
    )
    .map_err(|e| AppError::Internal(format!("密码哈希失败: {e}")))?;
    sqlx::query(
        "UPDATE users SET password_hash = $1, must_change_password = false, updated_at = now() WHERE id = $2",
    )
    .bind(hash)
    .bind(user.id)
    .execute(&st.pool)
    .await?;
    sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL")
        .bind(user.id)
        .execute(&st.pool)
        .await?;
    super::record_audit(
        &st.pool,
        Some(user.id),
        "CHANGE_PASSWORD",
        Some("user"),
        Some(user.id),
        None,
        serde_json::json!({}),
    )
    .await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

/// 邮箱脱敏回显，方便用户确认该去哪个收件箱找验证码
fn mask_email(e: &str) -> String {
    let (local, domain) = e.split_once('@').unwrap_or((e, ""));
    let shown: String = local.chars().take(2).collect();
    format!("{shown}***@{domain}")
}

/// 注销账号 · 第一步：向当前登录用户「已绑定且已验证」的邮箱发送确认验证码。
/// 复用注册发码的 IP 冷却 / 邮箱冷却 / TTL 配置，purpose 独立为 DELETE_ACCOUNT，互不干扰。
pub async fn delete_account_send_code(
    State(st): State<AppState>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>,
    user: CurrentUser,
) -> AppResult<Json<serde_json::Value>> {
    let row = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_one(&st.pool)
        .await?;
    if row.deleted_at.is_some() {
        return Err(AppError::Unauthorized);
    }
    // 保护站点：管理员 / 版主不允许自助注销，避免误操作导致后台无人可管
    if user.role != Role::User {
        return Err(AppError::Validation(
            "管理员 / 版主账号不支持自助注销，请先移交管理权限".into(),
        ));
    }
    let email = row
        .email_lower
        .clone()
        .filter(|_| row.email_verified)
        .ok_or_else(|| AppError::Validation("请先绑定并验证邮箱后再注销账号".into()))?;

    let ip = ua_ip(&headers)
        .1
        .unwrap_or_else(|| addr.ip().to_string());
    // IP 冷却（与注册发码共用同一口径）
    let cool: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT created_at FROM verification_codes WHERE ip = $1 \
         AND created_at > now() - make_interval(secs => $2) \
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&ip)
    .bind(st.env.email_code_ip_cooldown_sec as f64)
    .fetch_optional(&st.pool)
    .await?;
    if cool.is_some() {
        return Err(AppError::Validation("发送过于频繁，请稍后再试".into()));
    }
    // 同 purpose 的邮箱冷却
    let last: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT created_at FROM verification_codes WHERE email = $1 AND purpose = 'DELETE_ACCOUNT' \
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&email)
    .fetch_optional(&st.pool)
    .await?;
    if let Some(t) = last {
        if (Utc::now() - t).num_seconds() < st.env.email_code_cooldown_sec {
            return Err(AppError::Validation("发送过于频繁，请稍后再试".into()));
        }
    }

    let code = crypto::numeric_code();
    let id = Uuid::new_v4();
    let hash = crypto::digest_with_pepper(
        &format!("{id}:{email}:{code}"),
        &st.env.secret_enc_key,
    );
    let expires = Utc::now() + Duration::seconds(st.env.email_code_ttl_sec);
    sqlx::query(
        "INSERT INTO verification_codes (id, email, purpose, code_hash, expires_at, ip) \
         VALUES ($1,$2,'DELETE_ACCOUNT',$3,$4,$5)",
    )
    .bind(id)
    .bind(&email)
    .bind(hash)
    .bind(expires)
    .bind(ip)
    .execute(&st.pool)
    .await?;

    if let Err(e) = st
        .mailer
        .send_code_scene(
            &email,
            &code,
            st.env.email_code_ttl_sec,
            "注销盘友圈账号（此操作不可撤销）",
        )
        .await
    {
        tracing::warn!(error = %e, "注销验证码邮件发送失败");
        return Err(AppError::Internal("验证码邮件发送失败，请稍后再试".into()));
    }
    Ok(Json(serde_json::json!({ "ok": true, "email": mask_email(&email) })))
}

/// 注销账号 · 第二步：校验邮箱验证码后匿名化 + 软删除账号，撤销全部会话。
pub async fn delete_account(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<DeleteAccountReq>,
) -> AppResult<Json<serde_json::Value>> {
    let code = body.code.trim();
    if code.is_empty() {
        return Err(AppError::Validation("请输入邮箱验证码".into()));
    }
    if user.role != Role::User {
        return Err(AppError::Validation(
            "管理员 / 版主账号不支持自助注销，请先移交管理权限".into(),
        ));
    }
    let mut tx = st.pool.begin().await?;
    let row = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1 FOR UPDATE")
        .bind(user.id)
        .fetch_one(&mut *tx)
        .await?;
    if row.deleted_at.is_some() {
        return Err(AppError::Unauthorized);
    }
    let email = row
        .email_lower
        .clone()
        .filter(|_| row.email_verified)
        .ok_or_else(|| AppError::Validation("账号未绑定已验证邮箱，无法注销".into()))?;

    // 校验并消费验证码（与注销同事务，防止重放）
    let vrow: Option<(Uuid, String, i16)> = sqlx::query_as(
        "SELECT id, code_hash, attempts FROM verification_codes \
         WHERE email = $1 AND purpose = 'DELETE_ACCOUNT' AND consumed_at IS NULL \
           AND expires_at > now() \
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
    )
    .bind(&email)
    .fetch_optional(&mut *tx)
    .await?;
    let (vid, expected, attempts) =
        vrow.ok_or_else(|| AppError::Validation("验证码无效或已过期，请重新获取".into()))?;
    if attempts >= st.env.email_code_max_attempts as i16 {
        return Err(AppError::Validation("验证码尝试次数过多，请重新获取".into()));
    }
    let actual = crypto::digest_with_pepper(
        &format!("{vid}:{email}:{code}"),
        &st.env.secret_enc_key,
    );
    if actual != expected {
        sqlx::query("UPDATE verification_codes SET attempts = attempts + 1 WHERE id = $1")
            .bind(vid)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Err(AppError::Validation("邮箱验证码不正确".into()));
    }
    sqlx::query("UPDATE verification_codes SET consumed_at = now() WHERE id = $1")
        .bind(vid)
        .execute(&mut *tx)
        .await?;

    // 匿名化：保留 id 满足历史资源/评论/审计外键，清空一切可识别信息与凭据
    let suffix: String = crypto::random_token(6)
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    let new_name = format!("deleted_{suffix}");
    let dead_hash = format!("!deleted-{}", crypto::random_token(16));
    sqlx::query(
        "UPDATE users SET username = $2, username_lower = $2, nickname = '已注销用户', \
         avatar = NULL, email = NULL, email_lower = NULL, email_verified = false, \
         password_hash = $3, status = 'SUSPENDED'::user_status, \
         vip_until = NULL, vip_permanent = false, vip_plan_slug = NULL, \
         deleted_at = now(), updated_at = now() WHERE id = $1",
    )
    .bind(user.id)
    .bind(&new_name)
    .bind(&dead_hash)
    .execute(&mut *tx)
    .await?;
    sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL")
        .bind(user.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM active_sessions WHERE user_id = $1")
        .bind(user.id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;

    super::record_audit(
        &st.pool,
        Some(user.id),
        "DELETE_ACCOUNT",
        Some("user"),
        Some(user.id),
        None,
        serde_json::json!({}),
    )
    .await;
    Ok(Json(serde_json::json!({ "ok": true })))
}

#[allow(dead_code)]
pub async fn user_by_id(pool: &PgPool, id: Uuid) -> AppResult<UserRow> {
    sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(id)
        .fetch_one(pool)
        .await
        .map_err(|_| AppError::NotFound)
}

#[allow(dead_code)]
pub fn map_unique(e: sqlx::Error) -> AppError {
    if let Some(c) = constraint_name(&e) {
        if c.contains("username") {
            return AppError::DuplicateUsername;
        }
    }
    AppError::Db(e)
}
