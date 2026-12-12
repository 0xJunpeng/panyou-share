//! 影视元数据填充（发布资源时用）。
//!
//! 背景：豆瓣官方 API `api.douban.com/v2` 已关闭（需 apikey、个人申请不到），
//! 但移动端内部接口 `m.douban.com/rexxar/api/v2/` 目前仍可用且无需 apikey。
//! 参考思路来自 https://github.com/wulintang/douban-api （基于该移动端接口做榜单服务）。
//!
//! 三级数据源，统一输出 `MetadataSubject`，前后端契约与具体来源无关：
//!   1. builtin（默认）：内置演示条目库，纯本地、零网络依赖、可离线跑通完整体验。
//!   2. mobile：直连豆瓣移动端接口，真实数据，失败自动回退 builtin。
//!      注意：豆瓣法律声明禁止爬虫采集与二次分发，仅建议个人学习/本地演示使用，
//!      商用需联系豆瓣取得授权。默认不启用，需显式配置 DOUBAN_PROVIDER=mobile。
//!   3. custom：自建服务（DOUBAN_API_BASE + DOUBAN_API_KEY），兼容豆瓣 v2
//!      `{ subjects: [...] }` 与 `{ success, data: { items: [...] } }` 两种响应。
//!
//! 任何外部源失败都会回退内置库并在响应中标记 degraded，保证发布流程不中断。

use crate::{
    env::Env,
    error::{AppError, AppResult},
};
use serde::Serialize;
use serde_json::Value;
use std::{sync::OnceLock, time::Duration};

/// 支持豆瓣元数据填充的影视分类白名单。
/// 音乐 / 电子书 / 软件等分类不在其中，前端不渲染面板，后端也拒绝检索。
pub const METADATA_CATS: &[&str] = &["series", "movie", "variety", "anime"];

pub fn is_supported(cat: &str) -> bool {
    METADATA_CATS.contains(&cat)
}

/// 分类 → 豆瓣移动端条目类型提示（用于展示与软过滤）。
fn douban_kind(cat: &str) -> &'static str {
    match cat {
        "movie" => "movie",
        "series" | "variety" | "anime" => "tv",
        _ => "movie",
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataSubject {
    pub id: String,
    /// builtin | mobile | custom
    pub source: String,
    pub cat: String,
    pub title: String,
    pub original_title: Option<String>,
    pub year: Option<String>,
    pub rating: Option<f32>,
    pub rating_count: Option<i64>,
    pub genres: Vec<String>,
    pub regions: Vec<String>,
    pub directors: Vec<String>,
    pub actors: Vec<String>,
    pub intro: Option<String>,
    /// 前端可直接使用的封面地址：内置库为本地路径，外部源为后端图片代理 URL
    pub cover: Option<String>,
    pub douban_url: Option<String>,
    pub episodes: Option<String>,
    /// 豆瓣条目类型：movie（电影）或 tv（剧集/综艺/动漫共用）；搜索时按此硬过滤
    #[serde(skip_serializing)]
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataConfig {
    pub enabled: bool,
    pub provider: String,
    pub cats: Vec<String>,
    pub has_api_key: bool,
    pub notice: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResp {
    pub items: Vec<MetadataSubject>,
    pub provider: String,
    pub degraded: bool,
    pub notice: String,
}

// ---------------------------------------------------------------- 内置演示库

struct Builtin {
    cat: &'static str,
    id: &'static str,
    title: &'static str,
    original: &'static str,
    year: &'static str,
    rating: f32,
    votes: i64,
    genres: &'static [&'static str],
    regions: &'static [&'static str],
    directors: &'static [&'static str],
    actors: &'static [&'static str],
    intro: &'static str,
    cover: &'static str,
    episodes: &'static str,
}

/// 演示数据：仅用于本地体验与离线兜底，不作为真实豆瓣评分依据。
const BUILTIN: &[Builtin] = &[
    Builtin {
        cat: "series", id: "db35588177", title: "漫长的季节", original: "The Long Season",
        year: "2023", rating: 9.4, votes: 1209065,
        genres: &["剧情", "家庭", "犯罪"], regions: &["中国大陆"],
        directors: &["辛爽"], actors: &["范伟", "秦昊", "陈明昊"],
        intro: "20 世纪 90 年代，东北小镇桦林，一桩碎尸案牵出跨越近二十年的命运纠葛。下岗工人王响与旧友一起追查真相，也重新面对自己的人生。",
        cover: "/assets/img/7d2f4faf91784b9da07769d32fa62519.jpg", episodes: "全 12 集",
    },
    Builtin {
        cat: "series", id: "db35719937", title: "大明王朝 1566", original: "Ming Dynasty 1566",
        year: "2007", rating: 9.8, votes: 298410,
        genres: &["剧情", "历史"], regions: &["中国大陆"],
        directors: &["张黎"], actors: &["陈宝国", "黄志忠", "倪大红"],
        intro: "以嘉靖年间改稻为桑的国策为线索，描绘朝堂与民间的博弈，展现权力、制度与人性的复杂张力。",
        cover: "/assets/img/046bb6b2c38546f3b456e5cb77ba6e3c.jpg", episodes: "全 46 集",
    },
    Builtin {
        cat: "series", id: "db26353793", title: "请回答 1988", original: "Reply 1988",
        year: "2015", rating: 9.7, votes: 1064823,
        genres: &["剧情", "喜剧", "家庭"], regions: &["韩国"],
        directors: &["申源浩"], actors: &["成东日", "李一花", "柳俊烈"],
        intro: "首尔市道峰区双门洞五个家庭的故事，关于邻里、亲情与青春，平凡日常里藏着最动人的温情。",
        cover: "/assets/img/0e1966255ff94da5bdd1fc2579bc484a.jpg", episodes: "全 20 集",
    },
    Builtin {
        cat: "movie", id: "db1292052", title: "肖申克的救赎", original: "The Shawshank Redemption",
        year: "1994", rating: 9.7, votes: 3354005,
        genres: &["剧情", "犯罪"], regions: &["美国"],
        directors: &["弗兰克·德拉邦特"], actors: &["蒂姆·罗宾斯", "摩根·弗里曼"],
        intro: "银行家安迪被冤入狱，在肖申克州立监狱中用近二十年的时间，以耐心与希望完成了一场不可思议的自我救赎。",
        cover: "/assets/img/119799737f0a4917b2f31c75b12e6c26.jpg", episodes: "",
    },
    Builtin {
        cat: "movie", id: "db1291546", title: "霸王别姬", original: "Farewell My Concubine",
        year: "1993", rating: 9.6, votes: 2187432,
        genres: &["剧情", "爱情", "同性"], regions: &["中国大陆", "中国香港"],
        directors: &["陈凯歌"], actors: &["张国荣", "张丰毅", "巩俐"],
        intro: "从民国到文革，两位京剧艺人与一位女子之间的爱恨纠葛，映照出半个世纪的时代变迁。",
        cover: "/assets/img/11f6bcd2bd8c45e38a061c6af900e56e.jpg", episodes: "",
    },
    Builtin {
        cat: "movie", id: "db35414150", title: "流浪地球 2", original: "The Wandering Earth 2",
        year: "2023", rating: 8.3, votes: 1287331,
        genres: &["科幻", "灾难", "动作"], regions: &["中国大陆"],
        directors: &["郭帆"], actors: &["吴京", "刘德华", "李雪健"],
        intro: "太阳危机前夕，人类为推动地球离开太阳系建造行星发动机，围绕数字生命与移山计划展开一场跨越代际的抉择。",
        cover: "/assets/img/1286117e1a8f4d788ff83cec909c031d.jpg", episodes: "",
    },
    Builtin {
        cat: "variety", id: "db35939441", title: "快乐再出发", original: "Go for Happiness",
        year: "2022", rating: 9.6, votes: 421508,
        genres: &["真人秀", "音乐"], regions: &["中国大陆"],
        directors: &["赵浩"], actors: &["陈楚生", "苏醒", "王栎鑫"],
        intro: "六位老友重聚，在没有剧本的旅途中唱歌、聊天、互相打趣，用松弛感重新定义了综艺的真诚。",
        cover: "/assets/img/1893a15fa04d4c3c8928068a9f66f8e1.jpg", episodes: "全 12 期",
    },
    Builtin {
        cat: "variety", id: "db35652580", title: "一年一度喜剧大赛", original: "Super Sketch Show",
        year: "2021", rating: 8.6, votes: 268114,
        genres: &["喜剧", "真人秀"], regions: &["中国大陆"],
        directors: &["王雪"], actors: &["马东", "黄渤", "徐峥"],
        intro: "把素描喜剧、漫才、默剧等多元喜剧形式搬上舞台，让一批新喜剧人被看见。",
        cover: "/assets/img/26300b96025640b7825732c811ce7bb1.jpg", episodes: "全 12 期",
    },
    Builtin {
        cat: "anime", id: "db25792198", title: "间谍过家家", original: "SPY×FAMILY",
        year: "2022", rating: 8.9, votes: 512337,
        genres: &["动画", "喜剧", "动作"], regions: &["日本"],
        directors: &["古桥一浩"], actors: &["江口拓也", "早见沙织", "种崎敦美"],
        intro: "间谍、杀手与会读心的女儿组成临时家庭，各自隐藏身份，却在鸡飞狗跳的日常里长出了真正的羁绊。",
        cover: "/assets/img/32b235986aec4be58b4c7f26ee63c9d4.jpg", episodes: "全 25 集",
    },
    Builtin {
        cat: "anime", id: "db26654184", title: "你的名字。", original: "Your Name.",
        year: "2016", rating: 8.5, votes: 1420876,
        genres: &["动画", "爱情", "奇幻"], regions: &["日本"],
        directors: &["新海诚"], actors: &["神木隆之介", "上白石萌音"],
        intro: "相隔三年、身处两地的少年与少女在梦中交换身体，沿着彗星的轨迹寻找彼此。",
        cover: "/assets/img/3aaaa77be9dd460b83901ae658d40064.jpg", episodes: "",
    },
];

fn from_builtin(b: &Builtin, cat: &str) -> MetadataSubject {
    MetadataSubject {
        id: b.id.to_string(),
        source: "builtin".into(),
        cat: cat.to_string(),
        title: b.title.to_string(),
        original_title: non_empty(b.original),
        year: non_empty(b.year),
        rating: Some(b.rating),
        rating_count: Some(b.votes),
        genres: vec_str(b.genres),
        regions: vec_str(b.regions),
        directors: vec_str(b.directors),
        actors: vec_str(b.actors),
        intro: non_empty(b.intro),
        cover: non_empty(b.cover),
        douban_url: None,
        episodes: non_empty(b.episodes),
        kind: douban_kind(cat).to_string(),
    }
}

fn builtin_search(q: &str, cat: &str, limit: usize) -> Vec<MetadataSubject> {
    let needle = q.trim().to_lowercase();
    BUILTIN
        .iter()
        .filter(|b| b.cat == cat)
        .filter(|b| {
            needle.is_empty()
                || b.title.to_lowercase().contains(&needle)
                || b.original.to_lowercase().contains(&needle)
                || b.year.contains(&needle)
                || b.genres.iter().any(|g| g.to_lowercase().contains(&needle))
        })
        .take(limit)
        .map(|b| from_builtin(b, cat))
        .collect()
}

fn builtin_by_id(id: &str, cat: &str) -> Option<MetadataSubject> {
    BUILTIN
        .iter()
        .find(|b| b.id == id && b.cat == cat)
        .map(|b| from_builtin(b, cat))
}

// ---------------------------------------------------------------- 外部 HTTP 源

fn client() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .user_agent(
                "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) \
                 AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            )
            .build()
            .expect("reqwest client")
    })
}

const DOUBAN_MOBILE: &str = "https://m.douban.com/rexxar/api/v2";

pub fn config(env: &Env) -> MetadataConfig {
    let has_key = env.douban_api_key.is_some();
    let notice = match env.douban_provider.as_str() {
        "mobile" => "直连豆瓣移动端接口（无需 apikey）；仅供个人学习/本地演示，商用需取得豆瓣授权".to_string(),
        "custom" => "使用自建豆瓣数据服务".to_string(),
        _ => "内置演示条目库（离线可用）；配置 DOUBAN_PROVIDER=mobile 可切换为真实数据".to_string(),
    };
    MetadataConfig {
        enabled: true,
        provider: env.douban_provider.clone(),
        cats: METADATA_CATS.iter().map(|s| s.to_string()).collect(),
        has_api_key: has_key,
        notice,
    }
}

/// 统一搜索入口：按 provider 分发，外部源失败自动回退内置库。
pub async fn search(env: &Env, q: &str, cat: &str, limit: usize) -> AppResult<SearchResp> {
    if !is_supported(cat) {
        return Err(AppError::Validation("该分类不支持影视元数据填充".into()));
    }
    let limit = limit.clamp(1, 20);
    // 空关键词不打扰外部数据源，直接展示内置热门条目
    if q.trim().is_empty() {
        return fallback(q, cat, limit, "输入片名可检索实时数据；当前展示内置热门条目");
    }
    match env.douban_provider.as_str() {
        "mobile" => match mobile_search(q, cat, limit).await {
            Ok(items) if !items.is_empty() => Ok(SearchResp {
                items,
                provider: "mobile".into(),
                degraded: false,
                notice: "实时豆瓣数据".into(),
            }),
            Ok(_) => fallback(q, cat, limit, "未找到匹配条目"),
            Err(e) => {
                tracing::warn!(error = %e, "豆瓣移动端检索失败，回退内置库");
                fallback(q, cat, limit, "外部数据源暂不可用，已切换为内置演示库")
            }
        },
        "custom" => match custom_search(env, q, cat, limit).await {
            Ok(items) if !items.is_empty() => Ok(SearchResp {
                items,
                provider: "custom".into(),
                degraded: false,
                notice: "自建豆瓣数据服务".into(),
            }),
            Ok(_) => fallback(q, cat, limit, "未找到匹配条目"),
            Err(e) => {
                tracing::warn!(error = %e, "自建服务检索失败，回退内置库");
                fallback(q, cat, limit, "外部数据源暂不可用，已切换为内置演示库")
            }
        },
        _ => fallback(q, cat, limit, "内置演示条目库"),
    }
}

fn fallback(q: &str, cat: &str, limit: usize, notice: &str) -> AppResult<SearchResp> {
    Ok(SearchResp {
        items: builtin_search(q, cat, limit),
        provider: "builtin".into(),
        degraded: true,
        notice: notice.into(),
    })
}

/// 统一详情入口：优先外部源，失败回退内置库。
pub async fn detail(env: &Env, id: &str, cat: &str) -> AppResult<MetadataSubject> {
    if !is_supported(cat) {
        return Err(AppError::Validation("该分类不支持影视元数据填充".into()));
    }
    if id.starts_with("db") {
        match env.douban_provider.as_str() {
            "mobile" => {
                if let Ok(Some(s)) = mobile_detail(id, cat).await {
                    return Ok(s);
                }
            }
            "custom" => {
                if let Ok(Some(s)) = custom_detail(env, id, cat).await {
                    return Ok(s);
                }
            }
            _ => {}
        }
    }
    builtin_by_id(id, cat).ok_or(AppError::NotFound)
}

// ---- mobile ----

fn parse_card_subtitle(s: &str) -> (Vec<String>, Vec<String>, Vec<String>, Vec<String>) {
    let parts: Vec<&str> = s.split(" / ").map(str::trim).filter(|p| !p.is_empty()).collect();
    let mut regions = Vec::new();
    let mut genres = Vec::new();
    let mut directors = Vec::new();
    let mut actors = Vec::new();
    if let Some(p) = parts.first() {
        regions.push(p.to_string());
    }
    if let Some(p) = parts.get(1) {
        genres = p.split_whitespace().map(str::to_string).collect();
    }
    if let Some(p) = parts.get(2) {
        directors = p.split_whitespace().map(str::to_string).collect();
    }
    if let Some(p) = parts.get(3) {
        actors = p.split_whitespace().map(str::to_string).collect();
    }
    (regions, genres, directors, actors)
}

fn value_str(v: &Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(|x| x.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn value_f32(v: &Value, key: &str) -> Option<f32> {
    v.get(key).and_then(|x| x.as_f64()).map(|n| n as f32)
}

fn value_i64(v: &Value, key: &str) -> Option<i64> {
    v.get(key).and_then(|x| x.as_i64())
}

fn proxy_cover(url: &str) -> Option<String> {
    let u = url.trim();
    if u.is_empty() {
        return None;
    }
    Some(format!(
        "/api/v1/metadata/image?url={}",
        urlencoding_encode(u)
    ))
}

fn urlencoding_encode(s: &str) -> String {
    // 只做最小必要的百分号编码，避免引入额外依赖。
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

async fn mobile_search(q: &str, cat: &str, limit: usize) -> AppResult<Vec<MetadataSubject>> {
    let url = format!("{DOUBAN_MOBILE}/search/movie");
    let resp = client()
        .get(&url)
        .query(&[("q", q), ("count", &limit.to_string())])
        .header("Referer", "https://m.douban.com/")
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("豆瓣检索请求失败: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("豆瓣检索返回 {}", resp.status())));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| AppError::Internal(format!("豆瓣检索解析失败: {e}")))?;

    let mut out = Vec::new();
    if let Some(items) = body.get("items").and_then(|x| x.as_array()) {
        for it in items {
            let t = match it.get("target") {
                Some(t) => t,
                None => continue,
            };
            let id = value_str(t, "id").unwrap_or_default();
            let title = value_str(t, "title").unwrap_or_default();
            if id.is_empty() || title.is_empty() {
                continue;
            }
            let rating = t.get("rating");
            let (rg, ge, di, ac) = parse_card_subtitle(
                value_str(t, "card_subtitle").as_deref().unwrap_or(""),
            );
            let cover = value_str(t, "cover_url")
                .or_else(|| t.pointer("/cover_url").and_then(|x| x.as_str()).map(str::to_string))
                .and_then(|u| proxy_cover(&u));
            // 豆瓣条目类型来自 target.uri：douban://douban.com/movie/{id} 或 /tv/{id}
            let is_movie = value_str(t, "uri")
                .map(|u| u.contains("/movie/"))
                .unwrap_or(true);
            out.push(MetadataSubject {
                id: format!("db{id}"),
                source: "mobile".into(),
                cat: cat.to_string(),
                title,
                original_title: None,
                year: value_str(t, "year"),
                rating: rating.and_then(|r| value_f32(r, "value")),
                rating_count: rating.and_then(|r| value_i64(r, "count")),
                genres: ge,
                regions: rg,
                directors: di,
                actors: ac,
                intro: value_str(t, "abstract").filter(|s| !s.is_empty()),
                cover,
                douban_url: Some(format!("https://movie.douban.com/subject/{id}/")),
                episodes: None,
                kind: if is_movie { "movie" } else { "tv" }.to_string(),
            });
        }
    }
    // 豆瓣接口本身只有 movie / tv 两种条目类型（综艺、动漫都归 tv）：
    // 选电影分类只返回 movie 条目，选剧集/综艺/动漫只返回 tv 条目。
    let want = douban_kind(cat);
    out.retain(|s| s.kind == want);
    Ok(out)
}

async fn mobile_detail(id: &str, cat: &str) -> AppResult<Option<MetadataSubject>> {
    let raw = id.strip_prefix("db").unwrap_or(id);
    if !raw.chars().all(|c| c.is_ascii_digit()) {
        return Ok(None);
    }
    let url = format!("{DOUBAN_MOBILE}/subject/{raw}");
    let resp = client()
        .get(&url)
        .header("Referer", "https://m.douban.com/")
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("豆瓣详情请求失败: {e}")))?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let d: Value = resp.json().await.map_err(|e| AppError::Internal(e.to_string()))?;
    let title = value_str(&d, "title").unwrap_or_default();
    if title.is_empty() {
        return Ok(None);
    }
    let names = |k: &str| -> Vec<String> {
        d.get(k)
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|v| value_str(v, "name")).collect())
            .unwrap_or_default()
    };
    let cover = value_str(&d, "cover_url")
        .or_else(|| d.pointer("/pic/large").and_then(|x| x.as_str()).map(str::to_string))
        .and_then(|u| proxy_cover(&u));
    Ok(Some(MetadataSubject {
        id: id.to_string(),
        source: "mobile".into(),
        cat: cat.to_string(),
        title,
        original_title: value_str(&d, "original_title"),
        year: value_str(&d, "year"),
        rating: d.get("rating").and_then(|r| value_f32(r, "value")),
        rating_count: d.get("rating").and_then(|r| value_i64(r, "count")),
        genres: d
            .get("genres")
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default(),
        regions: d
            .get("countries")
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect())
            .unwrap_or_default(),
        directors: names("directors"),
        actors: names("actors"),
        intro: value_str(&d, "intro").or_else(|| value_str(&d, "summary")),
        cover,
        douban_url: Some(format!("https://movie.douban.com/subject/{raw}/")),
        episodes: d
            .get("episodes_count")
            .and_then(|x| x.as_i64())
            .map(|n| format!("全 {n} 集")),
        kind: douban_kind(cat).to_string(),
    }))
}

// ---- custom ----

fn custom_subjects(body: &Value) -> Vec<&Value> {
    if let Some(a) = body.get("subjects").and_then(|x| x.as_array()) {
        return a.iter().collect();
    }
    if let Some(a) = body.get("items").and_then(|x| x.as_array()) {
        return a.iter().collect();
    }
    if let Some(a) = body.pointer("/data/items").and_then(|x| x.as_array()) {
        return a.iter().collect();
    }
    if let Some(a) = body.pointer("/data/subjects").and_then(|x| x.as_array()) {
        return a.iter().collect();
    }
    if let Some(a) = body.as_array() {
        return a.iter().collect();
    }
    Vec::new()
}

fn parse_custom_subject(v: &Value, cat: &str) -> Option<MetadataSubject> {
    let inner = v.get("target").unwrap_or(v);
    let id = value_str(inner, "id").unwrap_or_default();
    let title = value_str(inner, "title").unwrap_or_default();
    if title.is_empty() {
        return None;
    }
    let rating = inner.get("rating");
    let names = |k: &str| -> Vec<String> {
        inner
            .get(k)
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|x| value_str(x, "name")).collect())
            .unwrap_or_default()
    };
    let cover = value_str(inner, "cover_url")
        .or_else(|| inner.pointer("/images/large").and_then(|x| x.as_str()).map(str::to_string))
        .or_else(|| inner.pointer("/pic/large").and_then(|x| x.as_str()).map(str::to_string))
        .and_then(|u| proxy_cover(&u));
    let douban_url = value_str(inner, "alt")
        .or_else(|| Some(format!("https://movie.douban.com/subject/{id}/")).filter(|_| !id.is_empty()));
    Some(MetadataSubject {
        id: if id.starts_with("db") { id.clone() } else { format!("db{id}") },
        source: "custom".into(),
        cat: cat.to_string(),
        title,
        original_title: value_str(inner, "original_title"),
        year: value_str(inner, "year"),
        rating: rating.and_then(|r| value_f32(r, "average")).or_else(|| rating.and_then(|r| value_f32(r, "value"))),
        rating_count: rating.and_then(|r| value_i64(r, "numRaters")).or_else(|| rating.and_then(|r| value_i64(r, "count"))),
        genres: inner
            .get("genres")
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
            .unwrap_or_default(),
        regions: inner
            .get("countries")
            .and_then(|x| x.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
            .unwrap_or_default(),
        directors: names("directors"),
        actors: names("casts").into_iter().chain(names("actors")).collect(),
        intro: value_str(inner, "intro").or_else(|| value_str(inner, "summary")).or_else(|| value_str(inner, "abstract")),
        cover,
        douban_url,
        episodes: value_str(inner, "episodes"),
        kind: douban_kind(cat).to_string(),
    })
}

async fn custom_search(env: &Env, q: &str, cat: &str, limit: usize) -> AppResult<Vec<MetadataSubject>> {
    let base = env
        .douban_api_base
        .as_deref()
        .ok_or_else(|| AppError::Internal("DOUBAN_PROVIDER=custom 但缺少 DOUBAN_API_BASE".into()))?;
    let url = format!("{}/movie/search", base.trim_end_matches('/'));
    let mut req = client()
        .get(&url)
        .query(&[("q", q), ("count", &limit.to_string()), ("cat", cat)])
        .header("Accept", "application/json");
    if let Some(key) = env.douban_api_key.as_deref() {
        req = req.query(&[("apikey", key)]).header("X-Api-Key", key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("自建服务检索失败: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("自建服务返回 {}", resp.status())));
    }
    let body: Value = resp.json().await.map_err(|e| AppError::Internal(e.to_string()))?;
    Ok(custom_subjects(&body)
        .iter()
        .filter_map(|v| parse_custom_subject(v, cat))
        .take(limit)
        .collect())
}

async fn custom_detail(env: &Env, id: &str, cat: &str) -> AppResult<Option<MetadataSubject>> {
    let base = env.douban_api_base.as_deref().unwrap_or("");
    if base.is_empty() {
        return Ok(None);
    }
    let raw = id.strip_prefix("db").unwrap_or(id);
    let url = format!("{}/movie/subject/{}", base.trim_end_matches('/'), raw);
    let mut req = client().get(&url).header("Accept", "application/json");
    if let Some(key) = env.douban_api_key.as_deref() {
        req = req.query(&[("apikey", key)]).header("X-Api-Key", key);
    }
    let resp = match req.send().await {
        Ok(r) if r.status().is_success() => r,
        _ => return Ok(None),
    };
    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => return Ok(None),
    };
    let v = body.get("data").unwrap_or(&body);
    Ok(parse_custom_subject(v, cat))
}

// ---------------------------------------------------------------- 图片代理

/// 仅代理豆瓣图片域名，避免被用作任意 URL 抓取（SSRF）。
pub fn allowed_image_host(url: &str) -> bool {
    let Ok(u) = reqwest::Url::parse(url) else { return false };
    if u.scheme() != "https" {
        return false;
    }
    let host = u.host_str().unwrap_or("").to_lowercase();
    host.ends_with(".doubanio.com")
        || host == "doubanio.com"
        || host.ends_with(".douban.com")
        || host == "douban.com"
}

pub async fn fetch_image(url: &str) -> AppResult<(Vec<u8>, String)> {
    if !allowed_image_host(url) {
        return Err(AppError::Validation("不允许的图片地址".into()));
    }
    let resp = client()
        .get(url)
        .header("Referer", "https://m.douban.com/")
        .header("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8")
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("图片拉取失败: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("图片返回 {}", resp.status())));
    }
    let ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/jpeg")
        .to_string();
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
        .to_vec();
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(AppError::Internal("图片过大".into()));
    }
    Ok((bytes, ct))
}

// ---------------------------------------------------------------- 小工具

fn non_empty(s: &str) -> Option<String> {
    if s.trim().is_empty() {
        None
    } else {
        Some(s.to_string())
    }
}

fn vec_str(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| s.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whitelist_only_media_cats() {
        assert!(is_supported("series"));
        assert!(is_supported("movie"));
        assert!(is_supported("variety"));
        assert!(is_supported("anime"));
        assert!(!is_supported("music"));
        assert!(!is_supported("book"));
        assert!(!is_supported("software"));
    }

    #[test]
    fn builtin_search_by_cat_and_keyword() {
        let all = builtin_search("", "movie", 20);
        assert_eq!(all.len(), 3);
        assert!(all.iter().all(|s| s.cat == "movie" && s.source == "builtin"));
        let hit = builtin_search("肖申克", "movie", 20);
        assert_eq!(hit.len(), 1);
        assert_eq!(hit[0].title, "肖申克的救赎");
        assert!(builtin_search("肖申克", "software", 20).is_empty());
    }

    #[test]
    fn image_host_whitelist() {
        assert!(allowed_image_host("https://img9.doubanio.com/view/photo/x.jpg"));
        assert!(allowed_image_host("https://qnmob3-sign.doubanio.com/x.jpg"));
        assert!(!allowed_image_host("http://img9.doubanio.com/x.jpg"));
        assert!(!allowed_image_host("https://evil.com/x.jpg"));
        assert!(!allowed_image_host("https://127.0.0.1/x.jpg"));
    }

    #[test]
    fn card_subtitle_parse() {
        let (rg, ge, di, ac) = parse_card_subtitle("中国大陆 / 剧情 家庭 犯罪 / 辛爽 / 范伟 秦昊");
        assert_eq!(rg, vec!["中国大陆"]);
        assert_eq!(ge, vec!["剧情", "家庭", "犯罪"]);
        assert_eq!(di, vec!["辛爽"]);
        assert_eq!(ac, vec!["范伟", "秦昊"]);
    }
}
