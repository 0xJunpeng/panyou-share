use crate::{env::Env, mailer::Mailer};
use sqlx::PgPool;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub env: Arc<Env>,
    pub limiter: Arc<RateLimiter>,
    pub mailer: Arc<Mailer>,
}

impl AppState {
    pub fn new(pool: PgPool, env: Env) -> Self {
        let mailer = Arc::new(Mailer::from_env(&env));
        Self {
            pool,
            env: Arc::new(env),
            limiter: Arc::new(RateLimiter::default()),
            mailer,
        }
    }
}

/// 轻量内存限流器：按 key 在固定窗口内计数。单实例足够，
/// 多副本部署时应在 nginx 层再加一层 limit_req。
#[derive(Default)]
pub struct RateLimiter {
    inner: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    pub fn check(&self, key: &str, max: u32, window: Duration) -> bool {
        let mut map = match self.inner.lock() {
            Ok(m) => m,
            Err(_) => return true,
        };
        let now = Instant::now();
        // 顺手清理过期项，避免无限增长
        if map.len() > 4096 {
            map.retain(|_, (start, _)| now.duration_since(*start) < window);
        }
        let entry = map.entry(key.to_string()).or_insert((now, 0));
        if now.duration_since(entry.0) >= window {
            *entry = (now, 0);
        }
        entry.1 += 1;
        entry.1 <= max
    }
}
