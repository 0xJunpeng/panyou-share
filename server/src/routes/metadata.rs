//! 影视元数据填充接口。
//!
//! - `GET /metadata/config`      ：返回支持元数据填充的分类白名单与当前数据源
//! - `GET /metadata/search`      ：按关键词 + 分类检索条目
//! - `GET /metadata/{id}`        ：取条目详情（含剧情简介，用于填充 desc）
//! - `GET /metadata/image`       ：豆瓣图片代理（图片有防盗链，需带 Referer 转发）
//!
//! 这些接口公开可读，但受全局限流保护；发布资源本身仍需登录。

use crate::{
    error::{AppError, AppResult},
    metadata,
    state::AppState,
};
use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use std::time::Duration;

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    #[serde(default)]
    pub q: String,
    #[serde(default)]
    pub cat: String,
    #[serde(default)]
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize)]
pub struct DetailQuery {
    #[serde(default)]
    pub cat: String,
}

#[derive(Debug, Deserialize)]
pub struct ImageQuery {
    pub url: String,
}

pub async fn config(State(st): State<AppState>) -> AppResult<Json<metadata::MetadataConfig>> {
    Ok(Json(metadata::config(&st.env)))
}

pub async fn search(
    State(st): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<SearchQuery>,
) -> AppResult<Json<metadata::SearchResp>> {
    if q.cat.trim().is_empty() {
        return Err(AppError::Validation("缺少分类参数 cat".into()));
    }
    let kw = q.q.trim();
    if kw.chars().count() > 80 {
        return Err(AppError::Validation("关键词最长 80 字".into()));
    }
    // 按 IP 做轻量限流，避免外部数据源被刷
    let key = format!("metadata:search:{}", ip_key(&headers));
    if !st.limiter.check(&key, st.env.metadata_rate_max, Duration::from_secs(60)) {
        return Err(AppError::RateLimited);
    }
    Ok(Json(
        metadata::search(&st.env, kw, q.cat.trim(), q.limit.unwrap_or(8)).await?,
    ))
}

pub async fn detail(
    State(st): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
    Query(q): Query<DetailQuery>,
) -> AppResult<Json<metadata::MetadataSubject>> {
    if q.cat.trim().is_empty() {
        return Err(AppError::Validation("缺少分类参数 cat".into()));
    }
    Ok(Json(metadata::detail(&st.env, &id, q.cat.trim()).await?))
}

pub async fn image(
    State(st): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<ImageQuery>,
) -> AppResult<Response> {
    let key = format!("metadata:image:{}", ip_key(&headers));
    if !st.limiter.check(&key, st.env.metadata_rate_max * 3, Duration::from_secs(60)) {
        return Err(AppError::RateLimited);
    }
    let (bytes, ct) = metadata::fetch_image(&q.url).await?;
    let resp = (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, ct),
            (header::CACHE_CONTROL, "public, max-age=86400".to_string()),
        ],
        bytes,
    );
    Ok(resp.into_response())
}

/// 限流 key：优先取反向代理传来的客户端 IP，取不到则退化为共享窗口。
fn ip_key(headers: &HeaderMap) -> &str {
    headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("shared")
}
