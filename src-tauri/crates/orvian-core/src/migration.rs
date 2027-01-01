use super::*;
use serde::Deserialize;
use std::collections::HashSet;
use url::Url;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Platform {
    id: String,
    name: String,
    entry_url: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Account {
    provider_id: String,
    uuid: String,
    alias: String,
    created_at_ms: i64,
}

/// Never serialize legacy rows or their extra fields to the frontend.
pub struct ImportPlan {
    providers: Vec<(String, String, Option<String>)>,
    accounts: Vec<Account>,
}
#[derive(Debug, PartialEq, Eq)]
pub struct Summary {
    pub custom_providers: usize,
    pub accounts: usize,
    pub unavailable_accounts: usize,
}

fn rows<T: serde::de::DeserializeOwned>(db: &Connection, query: &str) -> Result<Vec<(String, T)>> {
    let mut stmt = db.prepare(query)?;
    let mut cursor = stmt.query([])?;
    let mut result = Vec::new();
    while let Some(row) = cursor.next()? {
        let payload: String = row.get(1)?;
        let parsed = serde_json::from_str(&payload).map_err(|_| "Invalid legacy record")?;
        result.push((row.get(0)?, parsed));
    }
    Ok(result)
}

impl ImportPlan {
    /// Build a consistent snapshot from the v1 database without modifying its tables.
    pub fn read(path: &Path) -> Result<Self> {
        let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        db.pragma_update(None, "trusted_schema", false)?;
        let tx = db.transaction()?;
        let version: i64 = tx.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version != 1 {
            return Err("Expected Orvian 1 SQLite schema".into());
        }
        let mut providers = Vec::new();
        for (key, p) in rows::<Platform>(
            &tx,
            "SELECT id,payload FROM custom_providers WHERE owner='' ORDER BY position",
        )? {
            if p.id != key || !key.starts_with("custom-") || key.len() <= 7 {
                return Err("Invalid custom provider identity".into());
            }
            // Drop all credentials, paths, queries and fragments. Never trust old wildcard host lists.
            let origin = Url::parse(&p.entry_url)
                .ok()
                .filter(|u| {
                    u.scheme() == "https"
                        && u.host().is_some()
                        && u.username().is_empty()
                        && u.password().is_none()
                })
                .map(|u| u.origin().ascii_serialization());
            providers.push((key, p.name, origin));
        }
        let mut accounts = Vec::new();
        let mut identities = HashSet::new();
        for (key, a) in rows::<Account>(
            &tx,
            "SELECT id,payload FROM accounts WHERE owner='' ORDER BY position",
        )? {
            let id = Uuid::parse_str(&a.uuid).map_err(|_| "Invalid legacy UUID")?;
            if a.provider_id.is_empty()
                || a.created_at_ms < 0
                || key != format!("{}:{}", a.provider_id, a.uuid)
                || !identities.insert((a.provider_id.clone(), id))
            {
                return Err("Invalid or duplicated account identity".into());
            }
            accounts.push(Account {
                uuid: id.to_string(),
                ..a
            });
        }
        tx.commit()?;
        Ok(Self {
            providers,
            accounts,
        })
    }

    pub fn summary(&self) -> Summary {
        Summary {
            custom_providers: self.providers.len(),
            accounts: self.accounts.len(),
            unavailable_accounts: self
                .accounts
                .iter()
                .filter(|a| !matches!(a.provider_id.as_str(), "muse" | "gemini"))
                .count(),
        }
    }

    /// Explicit offline import. Repeat runs never overwrite v2 edits, profiles or provider origins.
    pub fn apply(&self, to: &mut Catalog) -> Result<usize> {
        let tx = to.0.transaction()?;
        for (id, name, origin) in &self.providers {
            let status = if origin.is_some() {
                "review"
            } else {
                "unavailable"
            };
            tx.execute(
                "INSERT INTO providers VALUES (?1,?2,?3,?4) ON CONFLICT(id) DO NOTHING",
                params![id, name, origin, status],
            )?;
        }
        let mut count = 0;
        for a in &self.accounts {
            let exists: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM accounts WHERE provider_id=?1 AND legacy_uuid=?2)",
                params![a.provider_id, a.uuid],
                |r| r.get(0),
            )?;
            if exists {
                continue;
            }
            tx.execute("INSERT INTO providers VALUES (?1,?1,NULL,'unavailable') ON CONFLICT(id) DO NOTHING",[&a.provider_id])?;
            insert(
                &tx,
                &a.provider_id,
                &a.alias,
                a.created_at_ms,
                Some(&a.uuid),
            )?;
            count += 1;
        }
        tx.commit()?;
        Ok(count)
    }
}
