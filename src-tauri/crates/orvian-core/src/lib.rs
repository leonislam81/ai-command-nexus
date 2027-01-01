//! Orvian 2 domain. No IPC, credential storage or network requests.
mod live;
mod migration;
pub use live::Entry;
pub use migration::{ImportPlan, Summary};
use rusqlite::{params, Connection, OpenFlags};
use std::{
    error::Error,
    path::{Path, PathBuf},
};
use uuid::Uuid;

pub const PREVIEW_ID: &str = "com.orvian.desktop.preview";

#[test]
fn preview_does_not_share_release_identity() {
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../../../tauri.windows.conf.json")).unwrap();
    let stable: serde_json::Value =
        serde_json::from_str(include_str!("../../../tauri.conf.json")).unwrap();
    assert_eq!(config["identifier"], PREVIEW_ID);
    assert_ne!(config["identifier"], stable["identifier"]);
}
pub type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

/// Only constructed from the catalog. Neither aliases nor legacy IDs are path components.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Profile {
    account_id: Uuid,
    provider_id: String,
    id: Uuid,
}
impl Profile {
    pub fn account_id(&self) -> Uuid {
        self.account_id
    }
    pub fn provider_id(&self) -> &str {
        &self.provider_id
    }
    pub fn directory(&self, preview_root: &Path) -> PathBuf {
        preview_root.join("profiles-v2").join(self.id.to_string())
    }
}

pub struct Catalog(Connection);
impl Catalog {
    pub fn memory() -> Result<Self> {
        Self::initialize(Connection::open_in_memory()?)
    }

    /// The caller supplies the private v2 app-data directory, never a file from IPC.
    pub fn open(root: &Path) -> Result<Self> {
        let file = root.join("catalog-v2.sqlite3");
        if !file.try_exists()? {
            std::fs::create_dir_all(root)?;
            std::fs::File::create_new(&file)?;
            return Self::initialize(Connection::open(&file)?);
        }
        let db = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        let valid: bool = db.query_row(
            "SELECT (SELECT application_id FROM pragma_application_id)=1330796082
             AND (SELECT user_version FROM pragma_user_version) IN (2,3,4,5,6,7)",
            [],
            |r| r.get(0),
        )?;
        if !valid {
            return Err("Unexpected catalog format".into());
        }
        db.pragma_update(None, "foreign_keys", true)?;
        Self(db).upgrade()
    }

    fn initialize(mut db: Connection) -> Result<Self> {
        db.pragma_update(None, "foreign_keys", true)?;
        let tx = db.transaction()?;
        tx.execute_batch(include_str!("schema.sql"))?;
        tx.commit()?;
        Self(db).upgrade()
    }

    /// A fresh slot is not proof of login. Never reuse another profile for the same provider.
    pub fn add(&mut self, provider: &str, alias: &str, created_ms: i64) -> Result<Profile> {
        let tx = self.0.transaction()?;
        let label: String = tx.query_row(
            "SELECT label FROM providers WHERE id=?1 AND status='builtin'",
            [provider],
            |r| r.get(0),
        )?;
        let alias = if alias.trim().is_empty() {
            label.as_str()
        } else {
            alias.trim()
        };
        let profile = insert(&tx, provider, alias, created_ms, None)?;
        tx.commit()?;
        Ok(profile)
    }

    pub fn profile(&self, account: Uuid) -> Result<Profile> {
        let (provider_id, id): (String, String) = self.0.query_row(
            "SELECT a.provider_id,p.id FROM accounts a JOIN profiles p ON p.account_id=a.id
           JOIN providers v ON v.id=a.provider_id WHERE a.id=?1 AND v.status='builtin'",
            [account.to_string()],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        Ok(Profile {
            account_id: account,
            provider_id,
            id: Uuid::parse_str(&id)?,
        })
    }

    pub fn account_count(&self) -> Result<usize> {
        Ok(self
            .0
            .query_row("SELECT count(*) FROM accounts", [], |r| r.get(0))?)
    }
}

fn insert(
    db: &Connection,
    provider: &str,
    alias: &str,
    created_ms: i64,
    legacy: Option<&str>,
) -> Result<Profile> {
    let profile = Profile {
        account_id: Uuid::new_v4(),
        provider_id: provider.into(),
        id: Uuid::new_v4(),
    };
    db.execute(
        "INSERT INTO accounts(id,provider_id,alias,created_ms,legacy_uuid) VALUES (?1,?2,?3,?4,?5)",
        params![
            profile.account_id.to_string(),
            provider,
            alias,
            created_ms,
            legacy
        ],
    )?;
    db.execute(
        "INSERT INTO profiles(id,account_id) VALUES (?1,?2)",
        params![profile.id.to_string(), profile.account_id.to_string()],
    )?;
    Ok(profile)
}
pub mod workspace;
