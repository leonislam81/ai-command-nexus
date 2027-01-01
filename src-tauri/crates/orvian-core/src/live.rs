use super::*;
#[derive(serde::Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub provider_id: String,
    pub alias: String,
    pub folder: u8,
    pub star: bool,
    pub used: i64,
    pub tag: String,
    pub oauth: bool,
    pub can_chat: bool,
    pub expires: i64,
    pub chrome: bool,
}
impl Catalog {
    pub(super) fn upgrade(mut self) -> Result<Self> {
        let tx = self.0.transaction()?;
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 2 {
            tx.execute_batch("ALTER TABLE accounts ADD COLUMN folder INTEGER NOT NULL DEFAULT 0 CHECK(folder BETWEEN 0 AND 2);
ALTER TABLE accounts ADD COLUMN star INTEGER NOT NULL DEFAULT 0 CHECK(star IN(0,1));
ALTER TABLE accounts ADD COLUMN used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN pending INTEGER NOT NULL DEFAULT 0;
CREATE TABLE retired(id TEXT PRIMARY KEY NOT NULL) STRICT;
INSERT OR IGNORE INTO providers VALUES ('openai','ChatGPT',NULL,'builtin'),('claude','Claude',NULL,'builtin'),('perplexity','Perplexity',NULL,'builtin'),('deepseek','DeepSeek',NULL,'builtin'),('grok','Grok',NULL,'builtin'),('manus','Manus',NULL,'builtin'),('copilot','Copilot',NULL,'builtin'),('qwen','Qwen',NULL,'builtin'),('mistral','Mistral',NULL,'builtin'),('kimi','Kimi',NULL,'builtin');
PRAGMA user_version=3;")?;
        }
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 3 {
            tx.execute_batch("ALTER TABLE profiles ADD COLUMN subject TEXT CHECK(subject IS NULL OR length(subject)=64); PRAGMA user_version=4;")?;
        }
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 4 {
            tx.execute_batch("CREATE TABLE oidc(account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, subject TEXT UNIQUE NOT NULL, client TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL) STRICT; PRAGMA user_version=5;")?;
        }
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 5 {
            tx.execute_batch("ALTER TABLE oidc RENAME TO old_oidc;CREATE TABLE oidc(account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, subject TEXT UNIQUE NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL) STRICT; INSERT INTO oidc SELECT * FROM old_oidc; DROP TABLE old_oidc; PRAGMA user_version=6;")?;
        }
        if tx.pragma_query_value(None, "user_version", |r| r.get::<_, i32>(0))? == 6 {
            tx.execute_batch("CREATE TABLE chrome_links(account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,provider TEXT NOT NULL,slot TEXT NOT NULL,UNIQUE(provider,slot)) STRICT;PRAGMA user_version=7;")?;
        }
        tx.execute_batch("CREATE TABLE IF NOT EXISTS grants(account_id TEXT PRIMARY KEY NOT NULL REFERENCES oidc(account_id) ON DELETE CASCADE, secret BLOB NOT NULL) STRICT;")?;
        tx.commit()?;
        Ok(self)
    }
    pub fn stage(&mut self, provider: &str, now: i64) -> Result<Profile> {
        let tx = self.0.transaction()?;
        let label: String = tx.query_row(
            "SELECT label FROM providers WHERE id=? AND status='builtin'",
            [provider],
            |r| r.get(0),
        )?;
        let p = insert(&tx, provider, &label, now, None)?;
        tx.execute(
            "UPDATE accounts SET pending=1,star=1 WHERE id=?",
            [p.account_id.to_string()],
        )?;
        tx.commit()?;
        Ok(p)
    }

    pub fn registration(&self, id: Uuid) -> Result<Option<String>> {
        use rusqlite::OptionalExtension;
        Ok(self
            .0
            .query_row(
                "SELECT client FROM oidc WHERE account_id=?",
                [id.to_string()],
                |r| r.get(0),
            )
            .optional()?)
    }
    pub fn link(
        &mut self,
        expected: Option<Uuid>,
        subject: &str,
        client: &str,
        expires: i64,
        now: i64,
    ) -> Result<Uuid> {
        self.link_grant(None, expected, subject, client, expires, now)
    }
    pub fn rotate(&self, id: Uuid, previous: &[u8], next: &[u8]) -> Result<()> {
        if self.0.execute(
            "UPDATE grants SET secret=? WHERE account_id=? AND secret=?",
            params![next, id.to_string(), previous],
        )? != 1
        {
            return Err("Session changed".into());
        }
        Ok(())
    }
    pub fn grant(&self, id: Uuid) -> Result<(String, String, Vec<u8>)> {
        Ok(self.0.query_row("SELECT subject,client,secret FROM oidc JOIN grants USING(account_id) WHERE account_id=?",[id.to_string()],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?)
    }
    pub fn link_grant(
        &mut self,
        secret: Option<Vec<u8>>,
        expected: Option<Uuid>,
        subject: &str,
        client: &str,
        expires: i64,
        now: i64,
    ) -> Result<Uuid> {
        use rusqlite::OptionalExtension;
        let tx = self.0.transaction()?;
        let old: Option<String> = tx
            .query_row(
                "SELECT account_id FROM oidc WHERE subject=?",
                [subject],
                |r| r.get(0),
            )
            .optional()?;
        let id = match (expected, old) {
            (Some(id), Some(old)) if old == id.to_string() => id,
            (Some(_), _) => return Err("Identity mismatch".into()),
            (None, Some(old)) => {
                if secret.is_none()
                    && tx.query_row(
                        "SELECT EXISTS(SELECT 1 FROM grants WHERE account_id=?)",
                        [&old],
                        |r| r.get::<_, bool>(0),
                    )?
                {
                    return Ok(Uuid::parse_str(&old)?);
                }
                Uuid::parse_str(&old)?
            }
            (None, None) => {
                let p = insert(&tx, "openai", "ChatGPT", now, None)?;
                tx.execute(
                    "UPDATE accounts SET star=1 WHERE id=?",
                    [p.account_id.to_string()],
                )?;
                p.account_id
            }
        };
        tx.execute("INSERT INTO oidc VALUES(?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET client=excluded.client,expires=excluded.expires",params![id.to_string(),subject,client,expires])?;
        tx.execute(
            "UPDATE accounts SET used=? WHERE id=?",
            params![now, id.to_string()],
        )?;
        tx.execute("DELETE FROM grants WHERE account_id=?", [id.to_string()])?;
        if let Some(bytes) = secret {
            tx.execute(
                "INSERT INTO grants VALUES(?,?)",
                params![id.to_string(), bytes],
            )?;
        }
        tx.commit()?;
        Ok(id)
    }

    pub fn chrome_slot(&self, id: Uuid) -> Result<Option<String>> {
        use rusqlite::OptionalExtension;
        Ok(self
            .0
            .query_row(
                "SELECT slot FROM chrome_links WHERE account_id=?",
                [id.to_string()],
                |r| r.get(0),
            )
            .optional()?)
    }
    pub fn save_chrome(
        &mut self,
        provider: &str,
        slot: &str,
        name: &str,
        time: i64,
    ) -> Result<Uuid> {
        use rusqlite::OptionalExtension;
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 48 || name.chars().any(char::is_control) {
            return Err("Invalid name".into());
        }
        let tx = self.0.transaction()?;
        let old: Option<String> = tx
            .query_row(
                "SELECT account_id FROM chrome_links WHERE provider=? AND slot=?",
                params![provider, slot],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(id) = old {
            return Ok(Uuid::parse_str(&id)?);
        }
        tx.query_row(
            "SELECT 1 FROM providers WHERE id=? AND status='builtin'",
            [provider],
            |_| Ok(()),
        )?;
        let id = insert(&tx, provider, name, time, None)?.account_id;
        tx.execute(
            "INSERT INTO chrome_links VALUES(?,?,?)",
            params![id.to_string(), provider, slot],
        )?;
        tx.execute(
            "UPDATE accounts SET star=1,used=? WHERE id=?",
            params![time, id.to_string()],
        )?;
        tx.commit()?;
        Ok(id)
    }
    pub fn entries(&self) -> Result<Vec<Entry>> {
        let mut stmt=self.0.prepare("SELECT a.id,a.provider_id,a.alias,a.folder,a.star,a.used,a.rowid,o.account_id IS NOT NULL,coalesce(o.expires,0),c.account_id IS NOT NULL, EXISTS(SELECT 1 FROM grants g WHERE g.account_id=a.id) FROM accounts a LEFT JOIN chrome_links c ON c.account_id=a.id LEFT JOIN oidc o ON a.id=o.account_id JOIN providers v ON a.provider_id=v.id JOIN profiles p ON p.account_id=a.id WHERE v.status='builtin' AND pending=0 ORDER BY used DESC,a.rowid DESC")?;
        let result = stmt
            .query_map([], |r| {
                Ok(Entry {
                    id: r.get(0)?,
                    provider_id: r.get(1)?,
                    alias: r.get(2)?,
                    folder: r.get(3)?,
                    star: r.get(4)?,
                    used: r.get(5)?,
                    oauth: r.get(7)?,
                    can_chat: r.get(10)?,
                    expires: r.get(8)?,
                    chrome: r.get(9)?,
                    tag: format!("#{:02}", r.get::<_, i64>(6)?),
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(result)
    }
    pub fn require(&self, id: Uuid, pending: bool) -> Result<Profile> {
        self.0.query_row(
            "SELECT 1 FROM accounts WHERE id=? AND pending=?",
            params![id.to_string(), pending],
            |_| Ok(()),
        )?;
        self.profile(id)
    }
    pub fn update(
        &self,
        id: Uuid,
        alias: &str,
        folder: u8,
        star: bool,
        activate: Option<i64>,
    ) -> Result<()> {
        let alias = alias.trim();
        if alias.is_empty()
            || alias.chars().count() > 48
            || alias.chars().any(char::is_control)
            || folder > 2
        {
            return Err("Invalid metadata".into());
        }
        self.require(id, activate.is_some())?;
        if self.0.execute("UPDATE accounts SET alias=?,folder=?,star=?,pending=0,used=coalesce(?,used) WHERE id=? AND pending=?",params![alias,folder,star,activate,id.to_string(),activate.is_some()])?!=1{return Err("Missing account".into())}
        Ok(())
    }
    // Bind only the exact local profile. Never reassign a previously seen identity.
    pub fn match_or_bind(&self, id: Uuid, subject: &str) -> Result<bool> {
        if subject.len() != 64 || !subject.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Invalid subject".into());
        }
        let p = self.profile(id)?;
        if p.provider_id() != "openai" {
            return Err("No verifier".into());
        }
        Ok(self.0.execute("UPDATE profiles SET subject=?1 WHERE account_id=?2 AND (subject IS NULL OR subject=?1)",params![subject,id.to_string()])?==1)
    }
    pub fn touch(&self, id: Uuid, now: i64) -> Result<()> {
        self.require(id, false)?;
        self.0.execute(
            "UPDATE accounts SET used=? WHERE id=?",
            params![now, id.to_string()],
        )?;
        Ok(())
    }
    pub fn retire(&mut self, id: Option<Uuid>) -> Result<()> {
        let tx = self.0.transaction()?;
        let key = id.map(|i| i.to_string());
        tx.execute("INSERT OR IGNORE INTO retired SELECT p.id FROM profiles p JOIN accounts a ON a.id=p.account_id WHERE a.id=?1 OR (?1 IS NULL AND pending=1)",[&key])?;
        tx.execute(
            "DELETE FROM accounts WHERE id=?1 OR (?1 IS NULL AND pending=1)",
            [&key],
        )?;
        tx.commit()?;
        Ok(())
    }
    pub fn sweep(&self, root: &Path) -> Result<usize> {
        let mut stmt = self
            .0
            .prepare("SELECT id FROM retired WHERE id NOT IN (SELECT id FROM profiles)")?;
        let ids = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        drop(stmt);
        let mut left = 0;
        for raw in ids {
            let id = Uuid::parse_str(&raw)?;
            let path = root.join("profiles-v2").join(id.to_string());
            if let Err(e) = std::fs::remove_dir_all(path) {
                if e.kind() != std::io::ErrorKind::NotFound {
                    left += 1;
                    continue;
                }
            }
            self.0.execute("DELETE FROM retired WHERE id=?", [raw])?;
        }
        Ok(left)
    }
}
#[test]
fn staged_profiles_are_private_until_saved() -> Result<()> {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let mut db = Catalog::open(&root)?;
    let a = db.stage("openai", 1)?;
    let b = db.stage("openai", 2)?;
    assert!(db.entries()?.is_empty());
    assert!(db.require(a.account_id, false).is_err());
    for p in [&a, &b] {
        std::fs::create_dir_all(p.directory(&root))?;
        db.update(p.account_id, "Same", 2, true, Some(3))?;
    }
    assert!(db.update(a.account_id, "Same", 2, true, Some(4)).is_err());
    assert!(db.update(a.account_id, "", 2, true, None).is_err());
    assert!(db.update(a.account_id, "x", 3, true, None).is_err());
    let c = db.stage("gemini", 4)?;
    std::fs::create_dir_all(c.directory(&root))?;
    drop(db);
    let mut db = Catalog::open(&root)?;
    db.retire(None)?;
    db.sweep(&root)?;
    assert!(!c.directory(&root).exists());
    assert_eq!(db.entries()?.len(), 2);
    db.retire(Some(a.account_id))?;
    db.sweep(&root)?;
    assert!(!a.directory(&root).exists());
    assert!(b.directory(&root).exists());
    assert_eq!(db.entries()?[0].alias, "Same");
    drop(db);
    std::fs::remove_dir_all(root)?;
    Ok(())
}
#[test]
fn subject_cannot_be_replaced_or_attached_to_wrong_provider() -> Result<()> {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let mut db = Catalog::open(&root)?;
    let a = db.stage("openai", 1)?.account_id();
    let b = db.stage("openai", 2)?.account_id();
    let c = db.stage("gemini", 3)?.account_id();
    let x = "a".repeat(64);
    let y = "b".repeat(64);
    assert!(db.match_or_bind(a, "").is_err());
    assert!(db.match_or_bind(c, &x).is_err());
    assert!(db.match_or_bind(a, &x)?);
    assert!(db.match_or_bind(b, &y)?);
    drop(db);
    let db = Catalog::open(&root)?;
    assert!(!db.match_or_bind(a, &y)?);
    assert!(!db.match_or_bind(b, &x)?);
    assert!(db.match_or_bind(a, &x)?);
    drop(db);
    std::fs::remove_dir_all(root)?;
    Ok(())
}

#[test]
fn identity_link_is_atomic() -> Result<()> {
    let mut c = Catalog::memory()?;
    let a = c.link_grant(Some(vec![1]), None, "A", "client1", 300, 1)?;
    let b = c.link_grant(Some(vec![2]), None, "B", "client1", 300, 2)?;
    assert_ne!(a, b);
    assert!(c.link(Some(a), "B", "client1", 300, 3).is_err());
    assert_eq!(c.grant(a)?.2, vec![1]);
    assert!(c.rotate(a, &[2], &[4]).is_err());
    c.rotate(a, &[1], &[4])?;
    assert_eq!(c.grant(a)?.2, vec![4]);
    assert_eq!(c.grant(b)?.2, vec![2]);
    assert_eq!(
        c.link_grant(Some(vec![3]), None, "A", "client3", 400, 4)?,
        a
    );
    assert_eq!(c.grant(a)?.2, vec![3]);
    assert_eq!(c.entries()?.len(), 2);
    assert_eq!(c.registration(a)?.as_deref(), Some("client3"));
    c.retire(Some(a))?;
    assert!(c.registration(a)?.is_none());
    assert!(c.grant(a).is_err());
    assert_eq!(c.grant(b)?.2, vec![2]);
    Ok(())
}

#[test]
fn chrome_links_persist_and_do_not_merge() -> Result<()> {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let mut db = Catalog::open(&root)?;
    let a = db.save_chrome("openai", "Default", "Work", 1)?;
    assert_eq!(db.save_chrome("openai", "Default", "Other", 2)?, a);
    let b = db.save_chrome("openai", "Profile 1", "Work", 3)?;
    assert_ne!(a, b);
    drop(db);
    let mut db = Catalog::open(&root)?;
    assert_eq!(db.chrome_slot(b)?.as_deref(), Some("Profile 1"));
    assert_eq!(db.entries()?.len(), 2);
    db.retire(Some(a))?;
    assert!(db.chrome_slot(a)?.is_none());
    assert!(db.entries()?[0].chrome);
    drop(db);
    std::fs::remove_dir_all(root)?;
    Ok(())
}
