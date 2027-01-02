use orvian_core::workspace::*;
use uuid::Uuid;
struct Temp(std::path::PathBuf);
impl Temp {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("orvian3-{}", Uuid::new_v4())))
    }
    fn open(&self) -> Hub {
        Hub::open(&self.0).unwrap()
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
const TG: Service = Service::Social(Social::Telegram);
#[test]
fn all_services_get_independent_profiles() {
    let root = Temp::new();
    let mut h = root.open();
    let s = h.create("Personal").unwrap();
    let mut paths = std::collections::HashSet::new();
    assert_eq!(Service::ALL.len(), 25);
    for &service in Service::ALL {
        assert_eq!(Service::parse(service.key()).unwrap(), service);
        for i in 1..=4 {
            let id = h.add(s, service, &format!("Account {i}")).unwrap();
            let (_, Storage::Persistent(path)) = h.select(s, id).unwrap() else {
                panic!()
            };
            assert!(paths.insert(path));
        }
    }
    assert_eq!(h.list(s).unwrap().len(), 100);
    assert!(Service::parse("../chrome").is_err());
}
#[test]
fn switch_rejects_stale_replies_even_after_return() {
    let root = Temp::new();
    let mut h = root.open();
    let s = h.create("Work").unwrap();
    let a = h.add(s, TG, "One").unwrap();
    let b = h.add(s, TG, "Two").unwrap();
    let (mut old, _) = h.select(s, a).unwrap();
    for i in 0..100 {
        let (next, _) = h.select(s, if i % 2 == 0 { b } else { a }).unwrap();
        assert!(!h.update(old, State::Ready));
        assert!(h.update(next, State::NeedsLogin));
        assert!(h.update(next, State::Ready));
        old = next;
    }
    assert!(h.update(old, State::Sleeping));
    assert!(!h.update(old, State::Ready));
    h.close();
    assert!(!h.update(old, State::Ready));
}
#[test]
fn private_sessions_leave_no_profile_or_selection() {
    let root = Temp::new();
    let mut h = root.open();
    let s = h.create("Work").unwrap();
    let a = h.add(s, TG, "A").unwrap();
    h.select(s, a).unwrap();
    let (x, p) = h.private(s).unwrap();
    let (_, q) = h.private(s).unwrap();
    assert_ne!(p, q);
    assert!(matches!(p, Storage::Ephemeral(_)));
    assert!(!h.update(x, State::Ready));
    h.close();
    drop(h);
    let h = root.open();
    assert_eq!(h.current(), None);
    assert_eq!(h.spaces().unwrap()[0].selected, Some(a));
    assert_eq!(h.list(s).unwrap().len(), 1);
}
#[test]
fn workspace_boundaries_and_archive() {
    let root = Temp::new();
    let mut h = root.open();
    let s = h.create("A").unwrap();
    let other = h.create("B").unwrap();
    let a = h.add(s, TG, "One").unwrap();
    let (t, p) = h.select(s, a).unwrap();
    assert!(h.select(other, a).is_err());
    assert!(h.archive(other, a, true).is_err());
    assert!(h.edit(other, a, "x", true).is_err());
    assert!(h.update(t, State::Ready));
    h.archive(s, a, true).unwrap();
    assert!(h.select(s, a).is_err());
    assert_eq!(h.current(), None);
    assert_eq!(h.spaces().unwrap()[0].selected, None);
    h.archive(s, a, false).unwrap();
    assert_eq!(h.select(s, a).unwrap().1, p);
}
#[test]
fn rename_pin_and_restart_preserve_v2() {
    let root = Temp::new();
    std::fs::create_dir_all(&root.0).unwrap();
    let file = root.0.join("catalog-v2.sqlite3");
    std::fs::write(&file, b"sentinel").unwrap();
    let mut h = root.open();
    let s = h.create("কাজ").unwrap();
    assert!(h.add(s, TG, "   ").is_err());
    h.add(s, TG, "A").unwrap();
    assert!(h.add(s, TG, "a").is_err());
    let id = h.add(s, TG, "B").unwrap();
    let (t, path) = h.select(s, id).unwrap();
    h.update(t, State::Ready);
    h.edit(s, id, "../../label", true).unwrap();
    drop(h);
    let mut h = root.open();
    assert_eq!(h.current(), None);
    assert_eq!(h.list(s).unwrap()[0].id, id);
    assert_eq!(h.select(s, id).unwrap().1, path);
    assert_eq!(std::fs::read(file).unwrap(), b"sentinel");
}
#[test]
fn future_schema_fails_closed() {
    let root = Temp::new();
    drop(root.open());
    let db = rusqlite::Connection::open(root.0.join("orvian-v3/workspace.sqlite3")).unwrap();
    db.pragma_update(None, "user_version", 99).unwrap();
    assert!(Hub::open(&root.0).is_err());
    assert_eq!(
        db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        99
    );
}
