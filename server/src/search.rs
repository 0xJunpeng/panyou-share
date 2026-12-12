use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SearchParams {
    pub q: Option<String>,
    pub sort: Option<String>,
    pub page: u32,
    pub page_size: u32,
    // 通用筛选，各模块按需取用
    pub role: Option<String>,
    pub status: Option<String>,
    pub vip: Option<String>,
    pub category: Option<String>,
    pub price_type: Option<String>,
    pub author_id: Option<String>,
    pub action: Option<String>,
    pub admin_id: Option<String>,
    pub user_id: Option<String>,
    pub actor_id: Option<String>,
    pub target_type: Option<String>,
    pub resource_id: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
    pub include_deleted: Option<bool>,
}

impl Default for SearchParams {
    fn default() -> Self {
        Self {
            q: None,
            sort: None,
            page: 1,
            page_size: 20,
            role: None,
            status: None,
            vip: None,
            category: None,
            price_type: None,
            author_id: None,
            action: None,
            admin_id: None,
            user_id: None,
            actor_id: None,
            target_type: None,
            resource_id: None,
            from: None,
            to: None,
            include_deleted: None,
        }
    }
}

impl SearchParams {
    pub fn normalize(&mut self) {
        self.page = self.page.max(1);
        self.page_size = self.page_size.clamp(1, 50);
        if let Some(q) = &self.q {
            if q.trim().is_empty() {
                self.q = None;
            } else {
                self.q = Some(q.trim().to_string());
            }
        }
    }

    pub fn offset(&self) -> i64 {
        ((self.page - 1) * self.page_size) as i64
    }

    pub fn limit(&self) -> i64 {
        self.page_size as i64
    }

    pub fn like(&self) -> Option<String> {
        self.q.as_ref().map(|q| format!("%{}%", q.replace('%', "\\%").replace('_', "\\_")))
    }
}

#[derive(Debug, Serialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub total: i64,
    pub page: u32,
    #[serde(rename = "pageSize")]
    pub page_size: u32,
}

impl<T> Page<T> {
    pub fn new(items: Vec<T>, total: i64, p: &SearchParams) -> Self {
        Self {
            items,
            total,
            page: p.page,
            page_size: p.page_size,
        }
    }
}

// ---- 排序白名单：用户输入永远只映射到固定 SQL 片段，绝不拼进 SQL ----
pub fn user_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        "points_desc" => "points DESC",
        "points_asc" => "points ASC",
        "vip_until_asc" => "vip_until ASC NULLS LAST",
        "username_asc" => "username_lower ASC",
        _ => "created_at DESC",
    }
}

pub fn resource_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        "price_desc" => "price DESC",
        "title_asc" => "title ASC",
        _ => "created_at DESC",
    }
}

pub fn request_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        "reward_desc" => "reward DESC",
        "title_asc" => "title ASC",
        _ => "created_at DESC",
    }
}

pub fn grant_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        _ => "created_at DESC",
    }
}

pub fn report_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        _ => "created_at DESC",
    }
}

pub fn audit_sort(s: &str) -> &'static str {
    match s {
        "created_asc" => "created_at ASC",
        _ => "created_at DESC",
    }
}
