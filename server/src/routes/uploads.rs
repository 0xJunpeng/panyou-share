//! 用户头像：本地图片上传（浏览器端先压成 256×256 JPEG，再以 data URL 提交）。
//!
//! 为什么不直接存 data URL 到 users.avatar：
//! - `/me`、管理员用户列表都会返回 avatar，base64 会让每次列表都带上几十 KB 文本；
//! - 头像落盘后只返回一个稳定 URL，浏览器可长期缓存。
//!
//! 落盘目录由 `UPLOAD_DIR` 决定（容器内 `/app/uploads`，本机默认 `./uploads`），
//! 通过 `GET /api/v1/uploads/avatars/{file}` 公开读取（文件名唯一 → 可 immutable 缓存）。
use crate::{
    error::{AppError, AppResult},
    middleware::CurrentUser,
    models::{MeResp, UserRow},
    state::AppState,
};
use axum::{
    extract::{Path, State},
    http::{header, HeaderValue},
    response::{IntoResponse, Response},
    Json,
};
use base64::Engine;
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use std::path::{Path as FsPath, PathBuf};

/// 头像 URL 前缀：既用于下发，也用于识别「这个头像是不是我们自己托管的文件」
const AVATAR_URL_PREFIX: &str = "/api/v1/uploads/avatars/";
/// 单张头像解码后的二进制上限（前端已压到 ~60 KB，这里只是兜底）
const MAX_AVATAR_BYTES: usize = 512 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AvatarUploadReq {
    /// `data:image/jpeg;base64,....`
    pub data_url: String,
}

fn avatar_dir(st: &AppState) -> PathBuf {
    FsPath::new(&st.env.upload_dir).join("avatars")
}

/// 校验文件名：只允许 `[0-9a-zA-Z._-]`，杜绝 `../` 之类的路径穿越
fn safe_file_name(name: &str) -> Option<&str> {
    if name.is_empty() || name.len() > 120 || name.starts_with('.') {
        return None;
    }
    if name.contains("..") {
        return None;
    }
    name.chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
        .then_some(name)
}

/// 按文件头判断真实格式（不信任客户端声明的 MIME）
fn sniff_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() > 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some("jpg");
    }
    if bytes.len() > 8 && bytes[..4] == [0x89, b'P', b'N', b'G'] {
        return Some("png");
    }
    if bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("webp");
    }
    None
}

fn ext_to_mime(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "webp" => "image/webp",
        _ => "image/jpeg",
    }
}

/// 解析 data URL → (扩展名, 二进制)
fn parse_data_url(data_url: &str) -> AppResult<(&'static str, Vec<u8>)> {
    let trimmed = data_url.trim();
    let (meta, payload) = trimmed
        .split_once(',')
        .ok_or_else(|| AppError::Validation("头像数据格式不正确".into()))?;
    let lower = meta.to_ascii_lowercase();
    if !lower.starts_with("data:image/") || !lower.contains(";base64") {
        return Err(AppError::Validation("请选择 JPG / PNG / WebP 图片".into()));
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|_| AppError::Validation("头像数据解码失败，请重新选择图片".into()))?;
    if bytes.is_empty() {
        return Err(AppError::Validation("头像内容为空".into()));
    }
    if bytes.len() > MAX_AVATAR_BYTES {
        return Err(AppError::Validation(
            "头像过大：请控制在 512 KB 以内（前端会自动压缩）".into(),
        ));
    }
    let ext = sniff_ext(&bytes)
        .ok_or_else(|| AppError::Validation("仅支持 JPG / PNG / WebP 格式的头像".into()))?;
    Ok((ext, bytes))
}

/// 删除我们托管目录下的旧头像；外链 / 静态资源地址直接忽略
async fn remove_managed_avatar(st: &AppState, avatar: &str) {
    let Some(name) = avatar.strip_prefix(AVATAR_URL_PREFIX) else {
        return;
    };
    let Some(name) = safe_file_name(name) else { return };
    let path = avatar_dir(st).join(name);
    let _ = tokio::fs::remove_file(path).await;
}

async fn read_user(st: &AppState, id: uuid::Uuid) -> AppResult<MeResp> {
    let u = sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
        .bind(id)
        .fetch_one(&st.pool)
        .await?;
    Ok(MeResp::from_row(&u))
}

/// POST /me/avatar —— 上传本地头像（body 为压缩后的 data URL）
pub async fn upload_avatar(
    State(st): State<AppState>,
    user: CurrentUser,
    Json(body): Json<AvatarUploadReq>,
) -> AppResult<Json<MeResp>> {
    let (ext, bytes) = parse_data_url(&body.data_url)?;

    let dir = avatar_dir(&st);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| AppError::Internal(format!("头像目录不可用: {e}")))?;

    // 文件名含用户 id + 毫秒时间戳：同一用户多次上传不覆盖，且可长期缓存
    let file = format!(
        "{}-{}.{}",
        user.id.simple(),
        Utc::now().timestamp_millis(),
        ext
    );
    let path = dir.join(&file);
    tokio::fs::write(&path, &bytes)
        .await
        .map_err(|e| AppError::Internal(format!("头像写入失败: {e}")))?;

    let url = format!("{AVATAR_URL_PREFIX}{file}");
    let old: Option<String> = sqlx::query_scalar("SELECT avatar FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_optional(&st.pool)
        .await?
        .flatten();

    sqlx::query("UPDATE users SET avatar = $1, updated_at = now() WHERE id = $2")
        .bind(&url)
        .bind(user.id)
        .execute(&st.pool)
        .await?;

    if let Some(old) = old {
        if old != url {
            remove_managed_avatar(&st, &old).await;
        }
    }

    crate::routes::record_audit(
        &st.pool,
        Some(user.id),
        "AVATAR_UPLOAD",
        Some("user"),
        Some(user.id),
        None,
        json!({ "bytes": bytes.len(), "file": file }),
    )
    .await;

    Ok(Json(read_user(&st, user.id).await?))
}

/// DELETE /me/avatar —— 恢复默认头像（清空字段并删除托管文件）
pub async fn delete_avatar(
    State(st): State<AppState>,
    user: CurrentUser,
) -> AppResult<Json<MeResp>> {
    let old: Option<String> = sqlx::query_scalar("SELECT avatar FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_optional(&st.pool)
        .await?
        .flatten();
    sqlx::query("UPDATE users SET avatar = NULL, updated_at = now() WHERE id = $1")
        .bind(user.id)
        .execute(&st.pool)
        .await?;
    if let Some(old) = old {
        remove_managed_avatar(&st, &old).await;
    }
    Ok(Json(read_user(&st, user.id).await?))
}

/// GET /uploads/avatars/{file} —— 公开读取头像文件
pub async fn serve_avatar(
    State(st): State<AppState>,
    Path(file): Path<String>,
) -> AppResult<Response> {
    let name = safe_file_name(&file).ok_or(AppError::NotFound)?;
    let path = avatar_dir(&st).join(name);
    let bytes = tokio::fs::read(&path).await.map_err(|_| AppError::NotFound)?;
    let ext = name.rsplit('.').next().unwrap_or("jpg");
    let mime = ext_to_mime(ext.to_ascii_lowercase().as_str());

    let mut resp = bytes.into_response();
    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(mime),
    );
    // 文件名唯一（用户 id + 时间戳），改头像就是换 URL，可放心长缓存
    resp.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=31536000, immutable"),
    );
    Ok(resp)
}
