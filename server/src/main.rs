use panyou_server::{env::Env, routes, seed, state::AppState};
use sqlx::postgres::PgPoolOptions;
use std::net::SocketAddr;
use tokio::net::TcpListener;

fn load_dotenv() {
    if dotenvy::dotenv().is_ok() {
        return;
    }
    for p in ["../.env", "../../.env", ".env"] {
        if dotenvy::from_path(p).is_ok() {
            return;
        }
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    load_dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::new(
            std::env::var("RUST_LOG").unwrap_or_else(|_| "info,sqlx=warn".into()),
        ))
        .init();

    let env = Env::from_env()?;
    let migrator = sqlx::migrate!("./migrations");

    // 生产：用迁移账号（PG_MIGRATOR_USER）跑 DDL；开发：直接用 DATABASE_URL
    if let Some(url) = env.migrate_database_url.clone() {
        let mpool = PgPoolOptions::new().max_connections(1).connect(&url).await?;
        migrator.run(&mpool).await?;
        mpool.close().await;
        tracing::info!("数据库迁移完成（迁移账号）");
    }

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(std::time::Duration::from_secs(10))
        .connect(&env.database_url)
        .await?;
    if env.migrate_database_url.is_none() {
        migrator.run(&pool).await?;
        tracing::info!("数据库迁移完成（开发模式）");
    }

    seed::run(&pool, &env).await?;

    let addr = format!("0.0.0.0:{}", env.api_port);
    let listener = TcpListener::bind(&addr).await?;
    tracing::info!("盘友圈 API 已启动: http://{addr}");
    // into_make_service_with_connect_info：让 handler 能拿到真实 socket IP（ua_ip 无 X-Forwarded-For 时兜底）
    axum::serve(
        listener,
        routes::router(AppState::new(pool, env)).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await?;
    Ok(())
}
