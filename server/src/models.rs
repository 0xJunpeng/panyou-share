use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

// ============================================================ 枚举
macro_rules! pg_enum {
    ($name:ident, $type_name:literal, { $($variant:ident => $db:literal),* $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
        #[sqlx(type_name = $type_name)]
        #[serde(rename_all = "SCREAMING_SNAKE_CASE")]
        pub enum $name { $( #[sqlx(rename = $db)] $variant ),* }
        impl $name {
            pub fn as_str(&self) -> &'static str {
                match self { $( Self::$variant => $db ),* }
            }
        }
    };
}

pg_enum!(Role, "user_role", { User => "USER", Moderator => "MODERATOR", Admin => "ADMIN" });
pg_enum!(UserStatus, "user_status", { Active => "ACTIVE", Suspended => "SUSPENDED" });
pg_enum!(ResStatus, "res_status", { Pending => "PENDING", Approved => "APPROVED", Rejected => "REJECTED" });
pg_enum!(PriceType, "price_type", { Coin => "COIN", Vip => "VIP", Free => "FREE" });
pg_enum!(ReqStatus, "req_status", { Open => "OPEN", Solved => "SOLVED", Closed => "CLOSED" });
pg_enum!(VipAction, "vip_action", {
    Grant => "GRANT", Extend => "EXTEND", SetUntil => "SET_UNTIL",
    Permanent => "PERMANENT", Revoke => "REVOKE", Expire => "EXPIRE"
});
pg_enum!(PointReason, "point_reason", {
    Checkin => "CHECKIN", Publish => "PUBLISH", Adopt => "ADOPT", Invite => "INVITE",
    Comment => "COMMENT", Browse => "BROWSE", DownloadMilestone => "DOWNLOAD_MILESTONE",
    Redeem => "REDEEM", Refund => "REFUND", AdminAdjust => "ADMIN_ADJUST", VipGrant => "VIP_GRANT"
});

impl PriceType {
    pub fn from_ui(s: &str) -> Option<Self> {
        match s.to_ascii_lowercase().as_str() {
            "coin" => Some(Self::Coin),
            "vip" => Some(Self::Vip),
            "free" => Some(Self::Free),
            _ => None,
        }
    }
    pub fn as_ui(&self) -> &'static str {
        match self {
            Self::Coin => "coin",
            Self::Vip => "vip",
            Self::Free => "free",
        }
    }
}

impl Role {
    pub fn parse(s: &str) -> Option<Self> {
        match s.to_ascii_uppercase().as_str() {
            "USER" => Some(Self::User),
            "MODERATOR" => Some(Self::Moderator),
            "ADMIN" => Some(Self::Admin),
            _ => None,
        }
    }
}

// ============================================================ 行结构
pub const RES_COLUMNS: &str = "r.id, r.category_slug, r.title, r.description, r.cover, r.tag, \
  r.badges, r.netdisk, r.size, r.quality, r.episodes, r.series_status, r.price, r.price_type, r.status, \
  r.author_id, r.rating, r.reject_reason, r.deleted_at, r.created_at, \
  r.approved_at, r.legacy_key, u.nickname AS author_nickname, \
  u.vip_permanent AS author_vip_permanent, u.vip_until AS author_vip_until";

#[derive(Debug, Clone, FromRow)]
pub struct ResourceRow {
    pub id: Uuid,
    pub category_slug: String,
    pub title: String,
    pub description: String,
    pub cover: String,
    pub tag: Option<String>,
    pub badges: serde_json::Value,
    pub netdisk: String,
    pub size: String,
    pub quality: Option<String>,
    pub episodes: Option<String>,
    pub series_status: Option<String>,
    pub price: i32,
    pub price_type: PriceType,
    pub status: ResStatus,
    pub author_id: Uuid,
    pub rating: f32,
    pub reject_reason: Option<String>,
    pub deleted_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub approved_at: Option<DateTime<Utc>>,
    pub legacy_key: Option<String>,
    pub author_nickname: String,
    /// 作者 VIP 状态原始字段，to_dto 时与当前时间比较得出实时结果（过期自动失效）
    pub author_vip_permanent: bool,
    pub author_vip_until: Option<DateTime<Utc>>,
}

impl ResourceRow {
    /// 实时判断发布者是否为有效 VIP：每次请求都按服务器当前时间比较，过期即返回 false
    pub fn author_vip_active(&self) -> bool {
        self.author_vip_permanent
            || self.author_vip_until.is_some_and(|t| t > Utc::now())
    }
}

#[derive(Debug, Serialize)]
pub struct ResourceDto {
    pub id: String,
    pub uuid: String,
    pub cat: String,
    pub title: String,
    pub desc: String,
    pub cover: String,
    pub tag: Option<String>,
    pub price: i32,
    #[serde(rename = "priceType")]
    pub price_type: String,
    pub badges: serde_json::Value,
    pub user: String,
    pub rating: String,
    pub time: String,
    #[serde(rename = "detailCovers")]
    pub detail_covers: Vec<String>,
    pub disk: String,
    pub size: String,
    pub quality: Option<String>,
    /// 点击量（详情页访问次数）与兑换数（提取码兑换次数），默认 0，由列表/详情接口填充
    #[serde(default)]
    pub views: i64,
    #[serde(default)]
    pub redeems: i64,
    pub episodes: Option<String>,
    /// 剧集类（电视剧/综艺/动漫）播放状态：ONGOING / COMPLETED；电影等分类为 NULL
    #[serde(rename = "seriesStatus")]
    pub series_status: Option<String>,
    pub status: String,
    pub author_id: String,
    /// 发布者是否为有效 VIP（实时计算，过期自动变 false）
    #[serde(rename = "authorVip")]
    pub author_vip: bool,
    /// 资源说明是否为富文本（软件分类支持插图等富文本，前端据此选择渲染方式）
    #[serde(rename = "richDesc")]
    pub rich_desc: bool,
    /// 资源包含的全部网盘（按发布顺序去重），详情页按此分组展示
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub disks: Vec<String>,
    /// 贡献过链接的网友昵称（含资源作者），详情页可展示「谁上传了这个资源」
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub contributors: Vec<String>,
    /// 本次发布被合并进已有资源时返回 true，前端据此给出不同提示
    #[serde(default, skip_serializing_if = "is_false")]
    pub merged: bool,
}

fn is_false(v: &bool) -> bool { !*v }

impl ResourceRow {
    pub fn public_id(&self) -> String {
        self.legacy_key.clone().unwrap_or_else(|| self.id.to_string())
    }

    pub fn to_dto(&self, covers: Vec<String>) -> ResourceDto {
        ResourceDto {
            disks: vec![self.netdisk.clone()],
            contributors: vec![],
            merged: false,
            id: self.public_id(),
            uuid: self.id.to_string(),
            cat: self.category_slug.clone(),
            title: self.title.clone(),
            desc: self.description.clone(),
            cover: self.cover.clone(),
            tag: self.tag.clone(),
            price: self.price,
            price_type: self.price_type.as_ui().to_string(),
            badges: self.badges.clone(),
            user: format!("@{}", self.author_nickname),
            rating: format!("{:.1}", self.rating),
            time: human_time(self.created_at),
            detail_covers: covers,
            disk: self.netdisk.clone(),
            size: self.size.clone(),
            quality: self.quality.clone(),
            views: 0,
            redeems: 0,
            episodes: self.episodes.clone(),
            series_status: self.series_status.clone(),
            status: self.status.as_str().to_string(),
            author_id: self.author_id.to_string(),
            author_vip: self.author_vip_active(),
            rich_desc: self.category_slug == "software",
        }
    }
}

pub const REQ_COLUMNS: &str = "q.id, q.category_slug, q.title, q.description, q.reward, q.status, \
  q.author_id, q.adopted_reply_id, q.deleted_at, q.created_at, q.legacy_key, \
  u.nickname AS author_nickname, \
  (SELECT count(*) FROM request_replies rp WHERE rp.request_id = q.id AND rp.deleted_at IS NULL) AS reply_count";

#[derive(Debug, Clone, FromRow)]
pub struct RequestRow {
    pub id: Uuid,
    pub category_slug: String,
    pub title: String,
    pub description: String,
    pub reward: i32,
    pub status: ReqStatus,
    pub author_id: Uuid,
    pub adopted_reply_id: Option<Uuid>,
    pub deleted_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub legacy_key: Option<String>,
    pub author_nickname: String,
    pub reply_count: i64,
}

#[derive(Debug, Serialize)]
pub struct RequestDto {
    pub id: String,
    pub uuid: String,
    pub cat: String,
    pub title: String,
    pub desc: String,
    pub user: String,
    pub time: String,
    pub replies: i64,
    pub status: String,
    pub reward: i32,
    pub adopted: Option<String>,
    pub author_id: String,
}

impl RequestRow {
    pub fn public_id(&self) -> String {
        self.legacy_key.clone().unwrap_or_else(|| self.id.to_string())
    }
    pub fn status_ui(&self) -> String {
        match self.status {
            ReqStatus::Open => "求片中".into(),
            ReqStatus::Solved => "已解决".into(),
            ReqStatus::Closed => "已关闭".into(),
        }
    }
    pub fn to_dto(&self, adopted: Option<String>) -> RequestDto {
        RequestDto {
            id: self.public_id(),
            uuid: self.id.to_string(),
            cat: self.category_slug.clone(),
            title: self.title.clone(),
            desc: self.description.clone(),
            user: format!("@{}", self.author_nickname),
            time: human_time(self.created_at),
            replies: self.reply_count,
            status: self.status_ui(),
            reward: self.reward,
            adopted,
            author_id: self.author_id.to_string(),
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct UserRow {
    pub id: Uuid,
    pub username: String,
    pub username_lower: String,
    pub password_hash: String,
    pub nickname: String,
    pub avatar: Option<String>,
    pub role: Role,
    pub status: UserStatus,
    pub suspend_until: Option<DateTime<Utc>>,
    pub suspend_reason: Option<String>,
    pub points: i32,
    pub level: i16,
    pub title: String,
    pub vip_until: Option<DateTime<Utc>>,
    pub vip_permanent: bool,
    pub vip_plan_slug: Option<String>,
    pub must_change_password: bool,
    pub invite_code: String,
    pub invited_by: Option<Uuid>,
    pub email: Option<String>,
    pub email_lower: Option<String>,
    pub email_verified: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// 自助注销时间；非空表示账号已注销，认证层拒绝其登录与请求
    pub deleted_at: Option<DateTime<Utc>>,
}

impl UserRow {
    pub fn vip_active(&self) -> bool {
        self.vip_permanent
            || self.vip_until.is_some_and(|t| t > Utc::now())
    }
    pub fn days_remaining(&self) -> i64 {
        match self.vip_until {
            Some(t) if !self.vip_permanent && t > Utc::now() => (t - Utc::now()).num_days() + 1,
            _ => 0,
        }
    }
    pub fn vip_state(&self) -> &'static str {
        if self.vip_permanent {
            "permanent"
        } else if self.vip_active() {
            if self.days_remaining() <= 7 { "expiring" } else { "active" }
        } else if self.vip_until.is_some() {
            "expired"
        } else {
            "none"
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MeResp {
    pub id: String,
    pub username: String,
    pub nickname: String,
    pub avatar: Option<String>,
    pub role: Role,
    pub status: UserStatus,
    pub points: i32,
    pub level: i16,
    pub title: String,
    pub vip_active: bool,
    pub vip_permanent: bool,
    pub vip_until: Option<DateTime<Utc>>,
    pub days_remaining: i64,
    pub must_change_password: bool,
    pub invite_code: String,
    pub email: Option<String>,
    pub email_verified: bool,
    pub created_at: DateTime<Utc>,
}

impl MeResp {
    pub fn from_row(u: &UserRow) -> Self {
        Self {
            id: u.id.to_string(),
            username: u.username.clone(),
            nickname: u.nickname.clone(),
            avatar: u.avatar.clone(),
            role: u.role,
            status: u.status,
            points: u.points,
            level: u.level,
            title: u.title.clone(),
            vip_active: u.vip_active(),
            vip_permanent: u.vip_permanent,
            vip_until: u.vip_until,
            days_remaining: u.days_remaining(),
            must_change_password: u.must_change_password,
            invite_code: u.invite_code.clone(),
            email: u.email.clone(),
            email_verified: u.email_verified,
            created_at: u.created_at,
        }
    }
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminUserRow {
    pub id: Uuid,
    pub username: String,
    pub nickname: String,
    pub avatar: Option<String>,
    pub role: Role,
    pub status: UserStatus,
    pub points: i32,
    pub level: i16,
    pub vip_permanent: bool,
    pub vip_until: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    #[sqlx(rename = "vip_active")]
    pub vip_active: bool,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VipGrantRow {
    pub id: Uuid,
    pub admin_id: Uuid,
    pub user_id: Uuid,
    pub action: VipAction,
    pub plan_slug: Option<String>,
    pub days: Option<i32>,
    pub before_until: Option<DateTime<Utc>>,
    pub after_until: Option<DateTime<Utc>>,
    pub before_perm: Option<bool>,
    pub after_perm: Option<bool>,
    pub reason: String,
    pub created_at: DateTime<Utc>,
    pub admin_name: String,
    pub user_name: String,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditRow {
    pub id: Uuid,
    pub actor_id: Option<Uuid>,
    pub action: String,
    pub target_type: Option<String>,
    pub target_id: Option<Uuid>,
    pub ip: Option<String>,
    pub meta: Option<serde_json::Value>,
    pub created_at: DateTime<Utc>,
    pub actor_name: Option<String>,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportRow {
    pub id: Uuid,
    pub resource_id: Uuid,
    pub user_id: Uuid,
    pub reason: String,
    pub status: String,
    pub resolved_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub resource_title: String,
    pub reporter_name: String,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerRow {
    pub id: Uuid,
    pub delta: i32,
    pub reason: PointReason,
    pub balance_after: i32,
    pub memo: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct CheckinRow {
    pub check_date: chrono::NaiveDate,
    pub streak_day: i16,
    pub reward: i32,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedemptionRow {
    pub id: Uuid,
    pub resource_id: Uuid,
    pub cost: i32,
    pub created_at: DateTime<Utc>,
    pub title: String,
    pub netdisk: String,
    pub public_id: String,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplyRow {
    pub id: Uuid,
    pub request_id: Uuid,
    pub author_id: Uuid,
    pub body: String,
    pub is_adopted: bool,
    pub likes: i32,
    pub created_at: DateTime<Utc>,
    pub author_name: String,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRow {
    pub slug: String,
    pub name: String,
    pub icon: String,
    pub color: Option<String>,
    pub bg: Option<String>,
    pub sort: i16,
}

#[derive(Debug, Clone, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanRow {
    pub slug: String,
    pub name: String,
    pub description: String,
    pub price: i32,
    pub days: i32,
    pub perks: serde_json::Value,
    pub badge: Option<String>,
    pub featured: bool,
    pub active: bool,
    pub sort: i16,
}

// ============================================================ 请求 DTO
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterReq {
    pub username: String,
    pub password: String,
    pub nickname: Option<String>,
    pub invite_code: Option<String>,
    /// 邮箱验证码注册：邮箱 + 6 位验证码必填
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub code: String,
}

/// 人机验证挑战响应：svg 为点阵图形（不含文本节点），devAnswer 仅开发模式返回，
/// 用于本地演示与自动化端到端测试；生产模式恒为 null。
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptchaResp {
    pub id: String,
    pub svg: String,
    pub ttl: i64,
    pub dev_answer: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendCodeReq {
    pub email: String,
    #[serde(default = "default_purpose")]
    pub purpose: String,
    pub captcha_id: String,
    pub captcha_answer: String,
}

fn default_purpose() -> String {
    "REGISTER".into()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendCodeResp {
    pub ok: bool,
    pub expires_in: i64,
    /// 开发模式（未配置 SMTP_HOST）返回验证码，方便零配置演示；生产模式恒为 null
    pub dev_code: Option<String>,
    /// 开发模式下把邮件写入了哪个文件
    pub outbox_hint: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LoginReq {
    pub username: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshReq {
    pub refresh_token: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangePasswordReq {
    pub old_password: String,
    pub new_password: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMeReq {
    pub nickname: Option<String>,
    pub avatar: Option<String>,
}

/// 自助注销账号：必须携带发到已绑定邮箱的验证码
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteAccountReq {
    pub code: String,
}

/// 一条网盘分享链接。一个资源可以携带多条（123云盘 / 夸克 / 阿里 / 百度…），
/// 每条可附提取码；123 云盘等还支持秒传链接（quickLink）。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkInput {
    pub netdisk: String,
    pub share_url: Option<String>,
    pub extract_code: Option<String>,
    pub quick_link: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateResourceReq {
    pub title: String,
    pub cat: String,
    pub desc: Option<String>,
    pub cover: Option<String>,
    pub tag: Option<String>,
    pub netdisk: String,
    pub size: Option<String>,
    pub quality: Option<String>,
    pub episodes: Option<String>,
    /// 剧集类播放状态（电视剧/综艺/动漫）：ONGOING = 连载中，COMPLETED = 已完结；电影忽略
    pub series_status: Option<String>,
    pub price: Option<i32>,
    pub price_type: Option<String>,
    pub extract_code: String,
    pub share_url: Option<String>,
    pub badges: Option<Vec<String>>,
    /// 综合评分（发布时由豆瓣元数据填充；0–10，缺省为 0 表示暂无评分）
    pub rating: Option<f32>,
    /// 豆瓣元数据条目的 ID（影视同片合并优先用此键，手工填写时留空）
    #[serde(default)]
    pub source_id: Option<String>,
    /// 多网盘链接（可选）；为空时退化为单链接模式（netdisk + shareUrl + extractCode）
    #[serde(default)]
    pub links: Vec<LinkInput>,
}

/// 编辑已发布资源：全字段可选，只更新提交的字段；分类不可改
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResourceReq {
    pub title: Option<String>,
    pub desc: Option<String>,
    pub cover: Option<String>,
    pub tag: Option<String>,
    pub badges: Option<Vec<String>>,
    pub size: Option<String>,
    pub quality: Option<String>,
    pub episodes: Option<String>,
    pub series_status: Option<String>,
    /// 0–10；区间外忽略
    pub rating: Option<f32>,
    /// 非空时整体替换全部网盘链接
    #[serde(default)]
    pub links: Vec<LinkInput>,
}

/// 「我发布的资源」编辑数据：链接为服务端解密后的明文，仅作者本人/管理员可见
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditLink {
    pub netdisk: String,
    pub share_url: Option<String>,
    pub extract_code: Option<String>,
    pub quick_link: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MyResourceEdit {
    pub id: String,
    pub cat: String,
    pub title: String,
    pub desc: String,
    pub cover: String,
    pub tag: Option<String>,
    pub badges: serde_json::Value,
    pub size: String,
    pub quality: Option<String>,
    pub episodes: Option<String>,
    pub series_status: Option<String>,
    pub rating: String,
    pub status: String,
    pub links: Vec<EditLink>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRequestReq {
    pub cat: String,
    pub title: String,
    pub desc: String,
    pub reward: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct ReplyReq {
    pub body: String,
}

#[derive(Debug, Deserialize)]
pub struct ReportReq {
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VipGrantReq {
    pub mode: String,
    pub days: Option<i32>,
    pub until: Option<DateTime<Utc>>,
    pub plan_slug: Option<String>,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkVipReq {
    pub user_ids: Vec<String>,
    pub mode: String,
    pub days: Option<i32>,
    pub until: Option<DateTime<Utc>>,
    pub plan_slug: Option<String>,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateUserReq {
    pub nickname: Option<String>,
    pub points_delta: Option<i32>,
    pub status: Option<String>,
    pub suspend_until: Option<DateTime<Utc>>,
    pub suspend_reason: Option<String>,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
pub struct RoleReq {
    pub role: String,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewReq {
    pub approve: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminResourcePatch {
    pub title: Option<String>,
    pub description: Option<String>,
    pub price: Option<i32>,
    pub price_type: Option<String>,
    pub category: Option<String>,
    pub extract_code: Option<String>,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveReportReq {
    pub action: String, // resolve | dismiss
    pub refund: Option<bool>,
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminRequestPatch {
    pub title: Option<String>,
    pub description: Option<String>,
    pub status: Option<String>,
    pub reason: String,
}

// ============================================================ 响应 DTO
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenResp {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: i64,
    pub user: MeResp,
}

/// 兑换成功后下发的单条网盘链接（按网盘分组展示）
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedeemLink {
    pub netdisk: String,
    pub share_url: Option<String>,
    pub extract_code: Option<String>,
    pub quick_link: Option<String>,
    /// 这条链接是谁上传的（合并后可能是别的网友）
    pub uploader: String,
    #[serde(rename = "uploaderId")]
    pub uploader_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedeemResp {
    pub extract_code: String,
    pub share_url: Option<String>,
    pub cost: i32,
    pub balance: i32,
    pub resource_id: String,
    pub already_redeemed: bool,
    /// 多网盘模式：资源包含的全部链接（含 123 秒传）；旧数据为空数组
    pub links: Vec<RedeemLink>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckinResp {
    pub reward: i32,
    pub streak: i16,
    pub balance: i32,
    pub check_date: String,
    pub days: Vec<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VipMutationResp {
    pub user_id: String,
    pub vip_active: bool,
    pub vip_permanent: bool,
    pub vip_until: Option<DateTime<Utc>>,
    pub days_remaining: i64,
    pub action: String,
    pub grant_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminStats {
    pub total_users: i64,
    pub total_resources: i64,
    pub total_requests: i64,
    pub active_vip: i64,
    pub expiring_vip: i64,
    pub pending_resources: i64,
    pub open_reports: i64,
    pub total_points: i64,
}

// ============================================================ 工具
pub fn format_number(n: i32) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

pub fn human_time(dt: DateTime<Utc>) -> String {
    let d = Utc::now() - dt;
    let mins = d.num_minutes();
    if mins < 1 { "刚刚".into() }
    else if mins < 60 { format!("{} 分钟前", mins) }
    else if d.num_hours() < 24 { format!("{} 小时前", d.num_hours()) }
    else if d.num_days() == 1 { "昨天".into() }
    else if d.num_days() < 30 { format!("{} 天前", d.num_days()) }
    else { dt.format("%Y-%m-%d").to_string() }
}

pub fn parse_uuid(s: &str) -> Option<Uuid> {
    Uuid::parse_str(s).ok()
}

/// 对外 id 既接受 seed 的 legacy_key（r1/q1），也接受 UUID。
pub fn id_condition(alias: &str) -> String {
    format!("({alias}.legacy_key = $1 OR {alias}.id::text = $1)")
}

/// 用户细粒度权限：缺省（无记录）全部允许
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserPermissions {
    pub can_publish: bool,
    pub can_request: bool,
    pub can_comment: bool,
    pub can_redeem: bool,
    pub can_favorite: bool,
    pub can_message: bool,
}

impl Default for UserPermissions {
    fn default() -> Self {
        Self {
            can_publish: true,
            can_request: true,
            can_comment: true,
            can_redeem: true,
            can_favorite: true,
            can_message: true,
        }
    }
}

pub fn add_days(from: DateTime<Utc>, days: i64) -> DateTime<Utc> {
    from + Duration::days(days)
}
