use panyou_server::{env::Env, seed};
use sqlx::postgres::PgPoolOptions;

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
    tracing_subscriber::fmt::init();
    let env = Env::from_env()?;
    let pool = PgPoolOptions::new().max_connections(5).connect(&env.database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    seed::run(&pool, &env).await?;
    Ok(())
}
