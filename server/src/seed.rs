use crate::{crypto, env::Env, models::Role, password};
use anyhow::{bail, Context, Result};
use rand::{distributions::Alphanumeric, Rng};
use sqlx::PgPool;
use uuid::Uuid;

const DEMO_PASSWORD: &str = "Panyou@2026";

fn random_suffix() -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(6)
        .map(char::from)
        .collect::<String>()
        .to_lowercase()
}

async fn ensure_user(
    pool: &PgPool,
    env: &Env,
    username: &str,
    nickname: &str,
    role: Role,
    must_change: bool,
    secret: &str,
) -> Result<(Uuid, bool)> {
    let lower = username.to_lowercase();
    if let Some(id) = sqlx::query_scalar::<_, Uuid>("SELECT id FROM users WHERE username_lower = $1")
        .bind(&lower)
        .fetch_optional(pool)
        .await?
    {
        return Ok((id, false));
    }
    let hash = password::hash_password(
        secret,
        env.argon2_m_cost,
        env.argon2_t_cost,
        env.argon2_p_cost,
    )?;
    let code = crypto::random_token(6);
    let inserted = sqlx::query_scalar::<_, Uuid>(
        "INSERT INTO users (username, username_lower, password_hash, nickname, role, \
           must_change_password, invite_code) \
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (username_lower) DO NOTHING RETURNING id",
    )
    .bind(username)
    .bind(&lower)
    .bind(hash)
    .bind(nickname)
    .bind(role)
    .bind(must_change)
    .bind(&code)
    .fetch_optional(pool)
    .await?;
    match inserted {
        Some(id) => Ok((id, true)),
        None => {
            let id = sqlx::query_scalar::<_, Uuid>("SELECT id FROM users WHERE username_lower = $1")
                .bind(&lower)
                .fetch_one(pool)
                .await?;
            Ok((id, false))
        }
    }
}

struct SeedRes {
    key: &'static str,
    cat: &'static str,
    title: &'static str,
    desc: &'static str,
    cover: &'static str,
    tag: &'static str,
    badges: &'static [&'static str],
    disk: &'static str,
    code: &'static str,
    size: &'static str,
    quality: &'static str,
    episodes: &'static str,
    price: i32,
    price_type: &'static str,
    rating: f32,
    hours: i32,
    author: &'static str,
    images: &'static [&'static str],
}

fn resources() -> Vec<SeedRes> {
    vec![
        SeedRes {
            key: "r1", cat: "series", title: "漫长的季节 · 全12集 4K HDR 收藏版",
            desc: "2023 年度国产悬疑剧，辛爽执导。4K HDR 内封中字，含导演解说花絮与未删减片段，单集约 2.3G。",
            cover: "7d2f4faf91784b9da07769d32fa62519", tag: "4K",
            badges: &["内封中字", "2023", "23.2 GB", "阿里云盘", "VIP 免费"],
            disk: "阿里云盘", code: "a8k2", size: "23.2 GB", quality: "4K HDR", episodes: "全 12 集",
            price: 30, price_type: "COIN", rating: 4.9, hours: 2, author: "fix4k",
            images: &["9f6c07c2ab0146f1abd91855d41d099e", "90e500ecd0424c239fda8b3068c22278", "3aaaa77be9dd460b83901ae658d40064", "1893a15fa04d4c3c8928068a9f66f8e1"],
        },
        SeedRes {
            key: "r2", cat: "movie", title: "银河写手 · 高清中英双字",
            desc: "2024 科幻喜剧黑马，杜比视界 HDR10 版本，含国配和原声两条音轨，附赠幕后特辑。",
            cover: "43d6001bfc9c4d91994a6dc925d34cdd", tag: "杜比视界",
            badges: &["中英双字", "2024", "2.4 GB", "夸克网盘"],
            disk: "夸克网盘", code: "gv7m", size: "2.4 GB", quality: "杜比视界", episodes: "高清",
            price: 0, price_type: "VIP", rating: 4.7, hours: 4, author: "jiaopian",
            images: &["98ff3e170cf045efae5498bafa5dd44b"],
        },
        SeedRes {
            key: "r3", cat: "anime", title: "风起的夏天 · 1080P 合集（更新至 EP18）",
            desc: "2024 年夏季新番，青春热血向。简繁内嵌字幕，每周五晚同步更新，已整理好按集编号。",
            cover: "5110a1e0335c48c9b32ce3c059e77d01", tag: "连载中",
            badges: &["简繁字幕", "2024", "8.6 GB", "百度网盘"],
            disk: "百度网盘", code: "k9wx", size: "8.6 GB", quality: "1080P", episodes: "更新至 EP18",
            price: 20, price_type: "COIN", rating: 4.8, hours: 5, author: "zhuifan",
            images: &["9e76e64f668c4f3bb0220b4d8c872033"],
        },
        SeedRes {
            key: "r4", cat: "variety", title: "海岸线乐队 · 第二季 全12期合集",
            desc: "音乐竞演类综艺第二季完整版，含加更版与纯享舞台，共 24 个视频文件，按节目期数归档。",
            cover: "e5ce49e5fc234e3c89e08948aceacf64", tag: "1080P",
            badges: &["国语无字", "2024", "31.5 GB", "阿里云盘"],
            disk: "阿里云盘", code: "hd12", size: "31.5 GB", quality: "1080P", episodes: "全 12 期",
            price: 25, price_type: "COIN", rating: 4.6, hours: 26, author: "zongyi",
            images: &[],
        },
        SeedRes {
            key: "r5", cat: "music", title: "周杰伦 全14张专辑 · 无损整轨 FLAC",
            desc: "从《Jay》到《最伟大的作品》全套整轨无损，附 CUE 分轨与封面扫描图，已按年份整理文件夹。",
            cover: "a576e3cfdda9433da9ed58102cf0df86", tag: "FLAC",
            badges: &["无损整轨", "14 张专辑", "9.7 GB", "夸克网盘"],
            disk: "夸克网盘", code: "flac", size: "9.7 GB", quality: "FLAC 无损", episodes: "14 张专辑",
            price: 0, price_type: "FREE", rating: 4.9, hours: 28, author: "flacjun",
            images: &[],
        },
        SeedRes {
            key: "r6", cat: "book", title: "设计心理学 4 部套装 · 精校版",
            desc: "唐纳德·诺曼经典四部曲，中信中文全译本精校，EPUB + PDF 双格式，支持 Kindle 直传。",
            cover: "98648a832fde48e683afc05a844d5c59", tag: "EPUB+PDF",
            badges: &["EPUB + PDF", "4 册", "86 MB", "夸克网盘"],
            disk: "夸克网盘", code: "book", size: "86 MB", quality: "EPUB+PDF", episodes: "4 册",
            price: 0, price_type: "FREE", rating: 4.8, hours: 50, author: "kindlebugudan",
            images: &[],
        },
        SeedRes {
            key: "r7", cat: "software", title: "Final Cut 剪辑工作流工具包 · 2024 版",
            desc: "含 320 个转场预设、LUT 调色包与音效素材，Mac / Win 双版本，附安装说明与激活指引。",
            cover: "11f6bcd2bd8c45e38a061c6af900e56e", tag: "破解版",
            badges: &["Mac / Win", "2024 版", "12.8 GB", "百度网盘"],
            disk: "百度网盘", code: "fc24", size: "12.8 GB", quality: "2024 版", episodes: "工具包",
            price: 50, price_type: "COIN", rating: 4.5, hours: 72, author: "jianji",
            images: &[],
        },
        SeedRes {
            key: "r8", cat: "movie", title: "深蓝之下 · BBC 自然纪录片 全 6 集",
            desc: "4K 超清海洋纪录片，含国语配音与英文字幕，适合陪孩子一起看，共 6 集已整轨打包。",
            cover: "4a5761ec7f2d4d2ba9d47eb20cf79512", tag: "纪录片",
            badges: &["国语中字", "2023", "14.2 GB", "115 网盘"],
            disk: "115 网盘", code: "blue", size: "14.2 GB", quality: "4K", episodes: "全 6 集",
            price: 10, price_type: "COIN", rating: 4.7, hours: 74, author: "jilupian",
            images: &[],
        },
    ]
}

pub async fn run(pool: &PgPool, env: &Env) -> Result<()> {
    // ---- 1) 首个管理员：keeper_<随机>，禁止默认名 ----
    let keeper_name = match env.bootstrap_keeper_name.clone() {
        Some(n) => {
            let lower = n.trim().to_lowercase();
            if lower.contains("admin") || lower.contains("root") || lower == "postgres" || lower.is_empty() {
                bail!("BOOTSTRAP_KEEPER_NAME 不能使用默认/保留账号名");
            }
            n.trim().to_string()
        }
        None => format!("keeper_{}", random_suffix()),
    };
    let (keeper_pw, must_change) = match env.bootstrap_keeper_password.clone() {
        Some(p) => (p, false),
        None => (crypto::random_token(12), true),
    };
    let (keeper_id, created) = ensure_user(
        pool, env, &keeper_name, "站点管理员", Role::Admin, must_change, &keeper_pw,
    )
    .await
    .context("创建首个管理员失败")?;
    if created {
        println!("\n==================== 首次启动 · 管理员凭据（仅显示一次） ====================");
        println!("  登录名 : {keeper_name}");
        println!("  密码   : {keeper_pw}");
        println!("  角色   : ADMIN   ID: {keeper_id}");
        if must_change {
            println!("  注意   : 首次登录会被强制修改密码（POST /api/v1/auth/change-password）");
        }
        println!("==========================================================================\n");
    }

    // ---- 演示数据开关：生产模式 / SEED_DEMO=false 时不灌演示账号与演示资源 ----
    // 仅保留上面的管理员引导（keeper），上线库保持干净。
    if !env.seed_demo {
        println!("[seed] 演示数据已跳过（生产模式或 SEED_DEMO=false），仅保留管理员引导");
        return Ok(());
    }

    // ---- 2) 演示用户（非默认名，统一演示密码） ----
    let demos = [
        ("doujiang", "豆浆不加糖"),
        ("fix4k", "4K修复所"),
        ("jiaopian", "胶片收藏家"),
        ("zhuifan", "追番不打烊"),
        ("zongyi", "综艺仓库"),
        ("flacjun", "flac君"),
        ("kindlebugudan", "kindle不孤单"),
        ("jianji", "剪辑不熬夜"),
        ("jilupian", "纪录片小站"),
        ("erji", "耳机不洗"),
        ("huadao", "画到凌晨三点"),
    ];
    let mut ids = std::collections::HashMap::new();
    for (u, n) in demos {
        let (id, _) = ensure_user(pool, env, u, n, Role::User, false, DEMO_PASSWORD).await?;
        ids.insert(u.to_string(), id);
    }

    // ---- 3) 资源 + 加密提取码 + 剧照 ----
    let mut res_count = 0usize;
    for r in resources() {
        let exists: Option<Uuid> =
            sqlx::query_scalar("SELECT id FROM resources WHERE legacy_key = $1")
                .bind(r.key)
                .fetch_optional(pool)
                .await?;
        let rid = match exists {
            Some(id) => id,
            None => {
                let author = *ids.get(r.author).context("演示作者缺失")?;
                let badges = serde_json::to_value(r.badges)?;
                let id: Uuid = sqlx::query_scalar(
                    "INSERT INTO resources (legacy_key, category_slug, title, description, cover, tag, \
                       badges, netdisk, size, quality, episodes, price, price_type, status, author_id, \
                       rating, approved_at, created_at) \
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::price_type,'APPROVED',$14,$15, \
                       now() - $16 * interval '1 hour', now() - $16 * interval '1 hour') \
                     ON CONFLICT (legacy_key) DO NOTHING RETURNING id",
                )
                .bind(r.key)
                .bind(r.cat)
                .bind(r.title)
                .bind(r.desc)
                .bind(format!("/assets/img/{}.jpg", r.cover))
                .bind(r.tag)
                .bind(&badges)
                .bind(r.disk)
                .bind(r.size)
                .bind(r.quality)
                .bind(r.episodes)
                .bind(r.price)
                .bind(r.price_type)
                .bind(author)
                .bind(r.rating)
                .bind(r.hours)
                .fetch_optional(pool)
                .await?
                .context("插入资源失败")?;

                let code_enc = crypto::encrypt(&env.secret_enc_key, r.code, 1)?;
                let url = format!("https://pan.example.com/s/{}", r.key);
                let url_enc = crypto::encrypt(&env.secret_enc_key, &url, 1)?;
                sqlx::query(
                    "INSERT INTO resource_secrets (resource_id, extract_code_enc, share_url_enc, key_version) \
                     VALUES ($1,$2,$3,1) ON CONFLICT (resource_id) DO NOTHING",
                )
                .bind(id)
                .bind(code_enc)
                .bind(url_enc)
                .execute(pool)
                .await?;
                for (i, img) in r.images.iter().enumerate() {
                    sqlx::query(
                        "INSERT INTO resource_images (resource_id, url, sort) VALUES ($1,$2,$3) \
                         ON CONFLICT DO NOTHING",
                    )
                    .bind(id)
                    .bind(format!("/assets/img/{img}.jpg"))
                    .bind(i as i16)
                    .execute(pool)
                    .await?;
                }
                id
            }
        };
        let _ = rid;
        res_count += 1;
    }

    // ---- 4) 求助帖 + 示例回答 ----
    let reqs = [
        ("q1", "movie", "求《沙丘2》IMAX 版 4K 原盘，找了好久", "需要带中英字幕的版本，能接受 MKV 格式，谢谢各位大佬", 40, "OPEN", 2, "jiaopian"),
        ("q2", "music", "周杰伦《最伟大的作品》无损整轨 FLAC", "要原版整轨，不要单曲拼接，谢谢！", 30, "SOLVED", 26, "erji"),
        ("q3", "software", "Affinity Designer 2 教育版序列号", "Win 版即可，学生党预算有限，求个激活方式", 20, "OPEN", 3, "huadao"),
    ];
    for (key, cat, title, desc, reward, status, hours, author) in reqs {
        let exists: Option<Uuid> = sqlx::query_scalar("SELECT id FROM requests WHERE legacy_key = $1")
            .bind(key)
            .fetch_optional(pool)
            .await?;
        if exists.is_some() {
            continue;
        }
        let author_id = *ids.get(author).context("求助作者缺失")?;
        let rid: Uuid = sqlx::query_scalar(
            "INSERT INTO requests (legacy_key, category_slug, author_id, title, description, reward, status, created_at) \
             VALUES ($1,$2,$3,$4,$5,$6,$7::req_status, now() - $8 * interval '1 hour') \
             ON CONFLICT (legacy_key) DO NOTHING RETURNING id",
        )
        .bind(key).bind(cat).bind(author_id).bind(title).bind(desc)
        .bind(reward).bind(status).bind(hours)
        .fetch_optional(pool)
        .await?
        .context("插入求助失败")?;

        let replies: &[(&str, &str, bool)] = match key {
            "q1" => &[
                ("zhuifan", "我这边有 4K 原盘 MKV，带中英字幕，已整理好目录，晚点放链接。", false),
                ("fix4k", "同求，蹲一个。顺便提醒下 IMAX 版注意看是否是 1.90:1 画幅。", false),
            ],
            "q2" => &[("flacjun", "全套整轨 FLAC 已上传，附 CUE 分轨，见资源库 r5。", true)],
            "q3" => &[("jianji", "教育版需要学校邮箱验证，建议先看官方免费试用。", false)],
            _ => &[],
        };
        let mut adopted: Option<Uuid> = None;
        for (i, (u, body, is_adopted)) in replies.iter().enumerate() {
            let aid = *ids.get(*u).context("回答作者缺失")?;
            let reply_id: Uuid = sqlx::query_scalar(
                "INSERT INTO request_replies (request_id, author_id, body, is_adopted, likes) \
                 VALUES ($1,$2,$3,$4,$5) RETURNING id",
            )
            .bind(rid).bind(aid).bind(*body).bind(*is_adopted).bind(12 - i as i32)
            .fetch_one(pool).await?;
            if *is_adopted {
                adopted = Some(reply_id);
            }
        }
        if let Some(a) = adopted {
            sqlx::query("UPDATE requests SET adopted_reply_id = $1 WHERE id = $2")
                .bind(a).bind(rid).execute(pool).await?;
        }
    }

    println!(
        "[seed] 完成：管理员 {} / 演示用户 {} 个 / 资源 {} 条 / 求助 3 条（演示密码 {DEMO_PASSWORD}）",
        keeper_name,
        ids.len(),
        res_count
    );
    Ok(())
}
