use crate::error::{AppError, AppResult};
use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{Rng, RngCore};

const TAG_LEN: usize = 16;
const IV_LEN: usize = 12;

fn b64(data: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(data)
}

fn unb64(s: &str) -> AppResult<Vec<u8>> {
    URL_SAFE_NO_PAD
        .decode(s)
        .map_err(|_| AppError::Internal("密文 base64 解码失败".into()))
}

fn cipher(key: &[u8; 32]) -> AppResult<Aes256Gcm> {
    Aes256Gcm::new_from_slice(key)
        .map_err(|_| AppError::Internal("加密密钥长度无效".into()))
}

/// 存储格式：v1:<key_version>:<iv_b64url>:<tag_b64url>:<cipher_b64url>
pub fn encrypt(key: &[u8; 32], plaintext: &str, key_version: i16) -> AppResult<String> {
    let c = cipher(key)?;
    let mut iv = [0u8; IV_LEN];
    rand::thread_rng().fill_bytes(&mut iv);
    let ct = c
        .encrypt(Nonce::from_slice(&iv), plaintext.as_bytes())
        .map_err(|_| AppError::Internal("加密失败".into()))?;
    if ct.len() < TAG_LEN {
        return Err(AppError::Internal("加密结果异常".into()));
    }
    let (body, tag) = ct.split_at(ct.len() - TAG_LEN);
    Ok(format!(
        "v1:{}:{}:{}:{}",
        key_version,
        b64(&iv),
        b64(tag),
        b64(body)
    ))
}

pub fn decrypt(key: &[u8; 32], payload: &str) -> AppResult<String> {
    let parts: Vec<&str> = payload.split(':').collect();
    if parts.len() != 5 || parts[0] != "v1" {
        return Err(AppError::Internal("密文格式无效".into()));
    }
    let iv = unb64(parts[2])?;
    let tag = unb64(parts[3])?;
    let body = unb64(parts[4])?;
    if iv.len() != IV_LEN || tag.len() != TAG_LEN {
        return Err(AppError::Internal("密文长度无效".into()));
    }
    let mut ct = body;
    ct.extend_from_slice(&tag);
    let c = cipher(key)?;
    let plain = c
        .decrypt(Nonce::from_slice(&iv), ct.as_slice())
        .map_err(|_| AppError::Internal("解密失败：密钥不匹配或密文被篡改".into()))?;
    String::from_utf8(plain).map_err(|_| AppError::Internal("明文不是合法 UTF-8".into()))
}

/// 生成随机字符串（邀请码 / 初始密码 / keeper 后缀）
pub fn random_token(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    URL_SAFE_NO_PAD.encode(&buf)
}

/// 生成 6 位数字验证码
pub fn numeric_code() -> String {
    let mut rng = rand::thread_rng();
    (0..6)
        .map(|_| (b'0' + rng.gen_range(0..10u8)) as char)
        .collect()
}

/// 带服务端 pepper 的单向摘要，用于验证码 / 人机验证答案落库（明文不入库）
pub fn digest_with_pepper(value: &str, pepper: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(b"panyou:v1:");
    h.update(pepper);
    h.update(b":");
    h.update(value.as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip() {
        let key = [7u8; 32];
        let enc = encrypt(&key, "a8k2", 1).unwrap();
        assert!(enc.starts_with("v1:1:"));
        assert_eq!(decrypt(&key, &enc).unwrap(), "a8k2");
        assert!(decrypt(&[8u8; 32], &enc).is_err());
    }

    #[test]
    fn digest_is_stable_and_salted() {
        let a = digest_with_pepper("123456", b"pepper");
        assert_eq!(a, digest_with_pepper("123456", b"pepper"));
        assert_ne!(a, digest_with_pepper("123456", b"other"));
        assert_ne!(a, digest_with_pepper("654321", b"pepper"));
        assert_eq!(numeric_code().len(), 6);
    }
}
