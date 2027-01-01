use orvian_core::{Catalog, ImportPlan, Result};
use rusqlite::{params, Connection};
use std::{fs, path::PathBuf};
use uuid::Uuid;

struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("orvian-test-{}", Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn legacy(&self) -> PathBuf {
        self.0.join("accounts.db")
    }
    fn catalog(&self) -> PathBuf {
        self.0.join("catalog-v2.sqlite3")
    }
    fn fixture(&self) -> Result<Connection> {
        let db = Connection::open(self.legacy())?;
        db.execute_batch(
            "PRAGMA user_version=1;
     CREATE TABLE accounts(owner TEXT,id TEXT,position INTEGER,payload TEXT);
     CREATE TABLE custom_providers(owner TEXT,id TEXT,position INTEGER,payload TEXT);",
        )?;
        let custom = serde_json::json!({"id":"custom-test","name":"Example",
     "entryUrl":"https://example.invalid/path?token=private-marker","allowedHosts":["*"]});
        db.execute(
            "INSERT INTO custom_providers VALUES ('','custom-test',0,?1)",
            [custom.to_string()],
        )?;
        for (i, provider) in ["muse", "muse", "custom-test", "retired"]
            .iter()
            .enumerate()
        {
            let id = Uuid::new_v4().to_string();
            let row = serde_json::json!({"uuid":id,"providerId":provider,"alias":"Same","createdAtMs":5,
       "authState":"authenticated","cookie":"private-marker","proxyUrl":"private-marker"});
            db.execute(
                "INSERT INTO accounts VALUES ('',?1,?2,?3)",
                params![format!("{provider}:{id}"), i, row.to_string()],
            )?;
        }
        Ok(db)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn separate_profiles_survive_restart() -> Result<()> {
    let dir = Temp::new();
    let mut db = Catalog::open(&dir.0)?;
    let a = db.add("gemini", "same", 0)?;
    let b = db.add("gemini", "same", 0)?;
    assert_ne!(a.directory(&dir.0), b.directory(&dir.0));
    assert!(db.add("unknown", "", 0).is_err());
    assert!(db.add("gemini", "", -1).is_err());
    drop(db);
    let db = Catalog::open(&dir.0)?;
    assert_eq!(db.account_count()?, 2);
    assert_eq!(db.profile(a.account_id())?, a);
    assert_eq!(db.profile(b.account_id())?, b);
    assert!(db.profile(Uuid::new_v4()).is_err());
    Ok(())
}
#[test]
fn migration_is_read_only_repeatable_and_does_not_copy_secrets() -> Result<()> {
    let dir = Temp::new();
    drop(dir.fixture()?);
    let before = fs::read(dir.legacy())?;
    let plan = ImportPlan::read(&dir.legacy())?;
    assert_eq!(plan.summary().accounts, 4);
    assert_eq!(plan.summary().unavailable_accounts, 2);
    let mut db = Catalog::open(&dir.0)?;
    assert_eq!(plan.apply(&mut db)?, 4);
    let check = Connection::open(dir.catalog())?;
    check.execute(
        "UPDATE accounts SET alias='Renamed' WHERE provider_id='muse'",
        [],
    )?;
    assert_eq!(ImportPlan::read(&dir.legacy())?.apply(&mut db)?, 0);
    assert_eq!(
        check.query_row(
            "SELECT count(*) FROM accounts WHERE alias='Renamed'",
            [],
            |r| r.get::<_, usize>(0)
        )?,
        2
    );
    assert_eq!(
        check.query_row("SELECT count(DISTINCT id) FROM profiles", [], |r| r
            .get::<_, usize>(0))?,
        4
    );
    assert_eq!(
        check.query_row(
            "SELECT origin FROM providers WHERE status='review'",
            [],
            |r| r.get::<_, String>(0)
        )?,
        "https://example.invalid"
    );
    let mut stmt =
        check.prepare("SELECT id FROM accounts WHERE provider_id IN ('custom-test','retired')")?;
    for id in stmt.query_map([], |r| r.get::<_, String>(0))? {
        assert!(db.profile(Uuid::parse_str(&id?)?).is_err());
    }
    assert_eq!(fs::read(dir.legacy())?, before);
    assert!(!String::from_utf8_lossy(&fs::read(dir.catalog())?).contains("private-marker"));
    Ok(())
}
#[test]
fn bad_version_identity_or_payload_stops_import() -> Result<()> {
    let dir = Temp::new();
    let src = dir.fixture()?;
    src.execute_batch("PRAGMA user_version=3")?;
    assert!(ImportPlan::read(&dir.legacy()).is_err());
    src.execute_batch(
        "PRAGMA user_version=1; INSERT INTO accounts SELECT * FROM accounts LIMIT 1",
    )?;
    assert!(ImportPlan::read(&dir.legacy()).is_err());
    src.execute("UPDATE accounts SET payload='not JSON'", [])?;
    assert!(ImportPlan::read(&dir.legacy()).is_err());
    assert!(!dir.catalog().exists());
    Ok(())
}
#[test]
fn failed_import_is_atomic() -> Result<()> {
    let dir = Temp::new();
    drop(dir.fixture()?);
    let mut db = Catalog::open(&dir.0)?;
    let check = Connection::open(dir.catalog())?;
    let before: usize = check.query_row("SELECT count(*) FROM providers", [], |r| r.get(0))?;
    check.execute_batch(
        "CREATE TRIGGER fail BEFORE INSERT ON accounts WHEN NEW.provider_id='retired'
    BEGIN SELECT RAISE(ABORT,'simulated failure'); END;",
    )?;
    assert!(ImportPlan::read(&dir.legacy())?.apply(&mut db).is_err());
    assert_eq!(db.account_count()?, 0);
    assert_eq!(
        check.query_row("SELECT count(*) FROM providers", [], |r| r
            .get::<_, usize>(0))?,
        before
    );
    Ok(())
}
#[test]
fn wrong_destination_is_not_reinitialized() -> Result<()> {
    let dir = Temp::new();
    drop(dir.fixture()?);
    fs::copy(dir.legacy(), dir.catalog())?;
    let bytes = fs::read(dir.catalog())?;
    assert!(Catalog::open(&dir.0).is_err());
    assert_eq!(bytes, fs::read(dir.catalog())?);
    Ok(())
}
