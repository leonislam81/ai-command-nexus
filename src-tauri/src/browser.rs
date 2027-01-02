use super::*;
use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::sync::LazyLock;

static OPEN: LazyLock<Mutex<HashMap<String, Win>>> = LazyLock::new(Default::default);
#[derive(Serialize)]
pub struct BrowserRow {
    pub id: String,
    pub browser: String,
    pub label: String,
    pub slot: String,
    pub running: bool,
    #[serde(skip)]
    exe: PathBuf,
}
const ENGINES: [(&str, &str, &str); 5] = [
    (
        "Chrome",
        "Google/Chrome/Application/chrome.exe",
        "Google/Chrome/User Data",
    ),
    (
        "Edge",
        "Microsoft/Edge/Application/msedge.exe",
        "Microsoft/Edge/User Data",
    ),
    (
        "Brave",
        "BraveSoftware/Brave-Browser/Application/brave.exe",
        "BraveSoftware/Brave-Browser/User Data",
    ),
    ("Opera", "Opera/opera.exe", "Opera Software/Opera Stable"),
    ("Firefox", "Mozilla Firefox/firefox.exe", "Mozilla/Firefox"),
];

fn installed_rows() -> Vec<BrowserRow> {
    let mut out = vec![];
    for (browser, rel, data) in ENGINES {
        let Some(exe) = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
            .into_iter()
            .filter_map(std::env::var_os)
            .map(PathBuf::from)
            .flat_map(|p| [p.join(rel), p.join("Programs").join(rel)])
            .find(|p| p.is_file())
        else {
            continue;
        };
        let base = PathBuf::from(
            std::env::var_os(if matches!(browser, "Firefox" | "Opera") {
                "APPDATA"
            } else {
                "LOCALAPPDATA"
            })
            .unwrap_or_default(),
        )
        .join(data);
        let mut add = |slot: String, label: String| {
            let id = format!("{browser}/{slot}");
            let running = OPEN.lock().unwrap().get(&id).is_some_and(|w| w.alive());
            out.push(BrowserRow {
                id,
                browser: browser.into(),
                label,
                slot,
                running,
                exe: exe.clone(),
            })
        };
        if browser == "Firefox" {
            let ini = std::fs::read_to_string(base.join("profiles.ini")).unwrap_or_default();
            let mut names = std::collections::HashSet::new();
            for section in ini.split('[').filter(|s| s.starts_with("Profile")) {
                let field = |k: &str| section.lines().find_map(|l| l.strip_prefix(k));
                if let (Some(name), Some(path)) = (field("Name="), field("Path=")) {
                    if name.is_empty()
                        || name.starts_with('-')
                        || name.chars().any(char::is_control)
                        || !names.insert(name.to_string())
                    {
                        continue;
                    }
                    if base.join(path).is_dir() {
                        add(name.into(), name.into())
                    }
                }
            }
        } else {
            let dir = crate::dock::directory_at(base);
            for slot in dir.slots {
                let label = dir
                    .labels
                    .get(&slot)
                    .cloned()
                    .unwrap_or_else(|| slot.clone());
                add(slot, label)
            }
        }
        if !out.iter().any(|r| r.browser == browser) {
            out.push(BrowserRow {
                id: format!("{browser}/"),
                browser: browser.into(),
                slot: String::new(),
                label: "Default".into(),
                running: false,
                exe,
            })
        }
    }
    out
}
#[link(name = "user32")]
extern "system" {
    fn GetWindowTextW(w: isize, b: *mut u16, n: i32) -> i32;
}
pub(super) fn marked(w: isize, marker: &str) -> bool {
    let mut text = [0; 512];
    let n = unsafe { GetWindowTextW(w, text.as_mut_ptr(), 512) };
    n > 0 && String::from_utf16_lossy(&text[..n as usize]).contains(marker)
}
struct Page(PathBuf);
impl Drop for Page {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
use orvian_core::workspace::{Hub, Service, Social, Storage};
const SOCIAL: [(&str, Social); 15] = [
    ("WhatsApp", Social::WhatsApp),
    ("WhatsApp Business", Social::WhatsAppBusiness),
    ("Telegram", Social::Telegram),
    ("Facebook", Social::Facebook),
    ("Messenger", Social::Messenger),
    ("Instagram", Social::Instagram),
    ("X", Social::X),
    ("LinkedIn", Social::LinkedIn),
    ("Discord", Social::Discord),
    ("Pinterest", Social::Pinterest),
    ("Reddit", Social::Reddit),
    ("TikTok", Social::TikTok),
    ("YouTube", Social::YouTube),
    ("Microsoft Teams", Social::Teams),
    ("Slack", Social::Slack),
];
fn social_space(root: &Path) -> orvian_core::Result<(Hub, Uuid)> {
    let hub = Hub::open(&root.join("messaging"))?;
    let space = match hub.spaces()?.first() {
        Some(s) => s.id,
        None => hub.create("Social")?,
    };
    Ok((hub, space))
}
fn destination(root: &Path, key: &str) -> orvian_core::Result<(PathBuf, &'static str)> {
    let (mut hub, space) = social_space(root)?;
    let (_, storage, url) = hub.select_messaging(space, Uuid::parse_str(key)?)?;
    match storage {
        Storage::Persistent(dir) => Ok((dir, url)),
        _ => Err("Missing account storage".into()),
    }
}
pub async fn open(root: &Path, id: &str, private: bool) -> Result<Win> {
    let row = rows(root)
        .into_iter()
        .find(|r| r.id == id)
        .ok_or("Unknown browser profile")?;
    if !private {
        if let Some(win) = OPEN
            .lock()
            .unwrap()
            .get(id)
            .copied()
            .filter(|w| w.alive() && unsafe { GetWindow(w.w, 4) == 0 })
        {
            return Ok(win);
        }
    }
    let marker = format!("Orvian-{}", Uuid::new_v4());
    let folder = root.join("browser-start");
    std::fs::create_dir_all(&folder).map_err(|_| "No launch directory")?;
    let page = Page(folder.join(format!("{marker}.html")));
    std::fs::write(&page.0,format!("<!doctype html><meta charset=utf-8><title>{marker}</title><style>body{{background:#0c101b;color:#edf5fc;display:grid;place-content:center;height:90vh;text-align:center;font:16px Segoe UI}}b{{color:#72eed9;font-size:32px}}</style><b>Orvian · {}</b><p>Press Ctrl + L to browse or Ctrl + T for a new tab.</p>",row.browser)).map_err(|_|"Cannot write start page")?;
    let mut dir = directory(root, id, private);
    if let Some(key) = id.strip_prefix("social/") {
        if private {
            return Err("Social accounts require persistent storage".into());
        }
        let (path, target) = destination(root, key).map_err(|e| e.to_string())?;
        dir = Some(path);
        std::fs::write(&page.0,format!(r#"<!doctype html><meta charset="utf-8"><title>{marker}</title><meta http-equiv="refresh" content="3;url={target}"><body style="background:#101923;color:white;font:18px Segoe UI;text-align:center;padding:20vh">Orvian · {}…"#,row.browser)).map_err(|_|"Cannot start account")?;
    }
    let url = tauri::Url::from_file_path(&page.0).map_err(|_| "Invalid start page")?;
    let before: Vec<_> = windows().iter().map(|w| w.win.w).collect();

    let mut cmd = command(&row, dir.as_deref(), private)?;
    let mut child = cmd
        .arg(url.as_str())
        .creation_flags(0x08000000)
        .spawn()
        .map_err(|_| "Browser launch failed")?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    for _ in 0..120 {
        tokio::time::sleep(Duration::from_millis(160)).await;
        for w in windows() {
            if before.contains(&w.win.w)
                || !(same(&w.path, &row.exe)
                    || (row.browser == "Opera"
                        && w.path.starts_with(row.exe.parent().unwrap())
                        && w.path.file_name() == row.exe.file_name()))
            {
                continue;
            }
            if marked(w.win.w, &marker) {
                if private {
                    if let Some(path) = dir.clone() {
                        watch_private(w.win.pid, path);
                    }
                }
                if !private {
                    OPEN.lock().unwrap().insert(id.into(), w.win);
                }
                return Ok(w.win);
            }
        }
    }
    Err("Browser window not identified".into())
}

#[derive(Serialize, Deserialize)]
struct Managed {
    key: UuidKey,
    engine: String,
    name: String,
}
type UuidKey = String;
fn managed(root: &Path) -> Result<Vec<Managed>> {
    let path = root.join("browser-profiles.json");
    if !path.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&std::fs::read(path).map_err(|_| "Cannot read profiles")?)
        .map_err(|_| "Invalid profile index".into())
}
pub fn create(root: &Path, args: &[String]) -> Result<String> {
    let [browser, label] = args else {
        return Err("Choose a browser and name".into());
    };
    let name = label.trim();
    if let Some((_, kind)) = SOCIAL.iter().find(|(n, _)| *n == browser) {
        if !installed_rows().iter().any(|r| r.browser == "Chrome") {
            return Err("Chrome required".into());
        }
        let (hub, space) = social_space(root).map_err(|e| e.to_string())?;
        let service = Service::Social(*kind);
        if hub
            .list(space)
            .map_err(|e| e.to_string())?
            .iter()
            .any(|i| i.service == service && i.name.to_lowercase() == name.to_lowercase())
        {
            return Err("Account name already used".into());
        }
        let id = hub.add(space, service, name).map_err(|e| e.to_string())?;
        return Ok(format!("social/{id}"));
    }
    if name.is_empty()
        || name.chars().count() > 60
        || name.chars().any(char::is_control)
        || !installed_rows().iter().any(|r| &r.browser == browser)
    {
        return Err("Invalid profile".into());
    }
    let mut items = managed(root)?;
    if items
        .iter()
        .any(|r| r.engine == *browser && r.name.to_lowercase() == name.to_lowercase())
    {
        return Err("Profile name already in use".into());
    }
    let key = Uuid::new_v4().to_string();
    items.push(Managed {
        key: key.clone(),
        engine: browser.clone(),
        name: name.into(),
    });
    std::fs::create_dir_all(root).map_err(|_| "Cannot create profile directory")?;
    let tmp = root.join(format!("index-{key}.tmp"));
    std::fs::write(
        &tmp,
        serde_json::to_vec(&items).map_err(|_| "Invalid profile")?,
    )
    .and_then(|_| std::fs::rename(tmp, root.join("browser-profiles.json")))
    .map_err(|_| "Cannot save profile")?;
    Ok(format!("managed:{key}"))
}
pub fn rows(root: &Path) -> Vec<BrowserRow> {
    let mut out = installed_rows();
    for m in managed(root).unwrap_or_default() {
        if Uuid::parse_str(&m.key).is_err() {
            continue;
        }
        let Some(exe) = out
            .iter()
            .find(|r| r.browser == m.engine)
            .map(|r| r.exe.clone())
        else {
            continue;
        };
        let id = format!("managed:{}", m.key);
        let running = OPEN.lock().unwrap().get(&id).is_some_and(|w| w.alive());
        out.push(BrowserRow {
            id,
            browser: m.engine,
            label: m.name,
            slot: "Orvian".into(),
            running,
            exe,
        })
    }
    if !root.join("messaging").exists() {
        return out;
    }
    if let Some(exe) = out
        .iter()
        .find(|r| r.browser == "Chrome")
        .map(|r| r.exe.clone())
    {
        if let Ok(accounts) = social_space(root).and_then(|(hub, space)| hub.list(space)) {
            for item in accounts {
                if let Some((name, _)) = SOCIAL
                    .iter()
                    .find(|(_, s)| Service::Social(*s) == item.service)
                {
                    let id = format!("social/{}", item.id);
                    let running = OPEN.lock().unwrap().get(&id).is_some_and(|w| w.alive());
                    out.push(BrowserRow {
                        id,
                        browser: name.to_string(),
                        label: item.name,
                        slot: String::new(),
                        running,
                        exe: exe.clone(),
                    });
                }
            }
        }
    }
    out
}
fn directory(root: &Path, id: &str, private: bool) -> Option<PathBuf> {
    if private {
        return Some(
            root.join("private-windows")
                .join(Uuid::new_v4().to_string()),
        );
    }
    let uuid = Uuid::parse_str(id.strip_prefix("managed:")?).ok()?;
    Some(root.join("browser-data").join(uuid.to_string()))
}
fn command(row: &BrowserRow, dir: Option<&Path>, private: bool) -> Result<Command> {
    let mut cmd = Command::new(&row.exe);
    if let Some(folder) = dir {
        std::fs::create_dir_all(folder).map_err(|_| "Cannot create browser storage")?;
        if row.browser == "Firefox" {
            cmd.args(["-no-remote", "-profile"]).arg(folder);
        } else {
            cmd.arg(format!("--user-data-dir={}", folder.display()))
                .args(["--no-first-run", "--no-default-browser-check"]);
        }
    } else if !row.slot.is_empty() {
        if row.browser == "Firefox" {
            cmd.arg("-P").arg(&row.slot);
        } else {
            cmd.arg(format!("--profile-directory={}", row.slot));
        }
    }
    if row.browser == "Firefox" {
        cmd.arg(if private {
            "-private-window"
        } else {
            "-new-window"
        });
    } else {
        cmd.arg("--new-window");
        if private {
            cmd.arg("--disable-background-mode")
                .arg(match row.browser.as_str() {
                    "Edge" => "--inprivate",
                    "Opera" => "--private",
                    _ => "--incognito",
                });
        }
    }
    Ok(cmd)
}
#[test]
fn profile_boundaries() {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let Some(browser) = installed_rows().into_iter().next() else {
        return;
    };
    let args = [browser.browser.clone(), "../A".into()];
    let a = create(&root, &args).unwrap();
    assert!(create(&root, &args).is_err());
    let b = create(&root, &[browser.browser, "B".into()]).unwrap();
    let normal = directory(&root, &a, false).unwrap();
    assert!(normal.starts_with(root.join("browser-data")));
    assert_ne!(Some(normal.clone()), directory(&root, &b, false));
    assert_ne!(Some(normal), directory(&root, &a, true));
    assert_ne!(directory(&root, &a, true), directory(&root, &a, true));
    assert!(directory(&root, "managed:../A", false).is_none());
    assert!(rows(&root).iter().any(|r| r.id == a));
    std::fs::remove_file(root.join("browser-profiles.json")).unwrap();
    std::fs::remove_dir(root).unwrap();
}

#[test]
#[ignore = "launches real browsers with empty test directories"]
fn live_storage() {
    if std::env::var_os("ORVIAN_STORAGE_TEST").is_none() {
        return;
    }
    use std::io::{Read, Write};
    use std::net::TcpListener;
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let nonce = Uuid::new_v4().simple().to_string();
    let key = nonce.clone();
    std::thread::spawn(move || {
        for socket in listener.incoming().flatten() {
            let key = key.clone();
            std::thread::spawn(move || {
                let mut s = socket;
                let mut buf = [0; 8192];
                let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
                let n = s.read(&mut buf).unwrap_or(0);
                if !buf[..n].starts_with(format!("GET /{key} HTTP/1.1").as_bytes()) {
                    return;
                }
                let html=format!("<title>Testing</title><script>let k='test{key}';let clean=!localStorage.getItem(k)&&!document.cookie.includes(k+'=');localStorage.setItem(k,'sample');document.cookie=k+'=sample; SameSite=Strict';document.title=(clean&&localStorage.getItem(k)==='sample'&&document.cookie.includes(k+'=sample')?'PASS':'FAIL')+'{key}';</script>Orvian disposable storage test. You may close this window.");
                let _=write!(s,"HTTP/1.1 200 OK\r\nCache-Control: no-store\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{html}",html.len());
            });
        }
    });
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let mut seen = std::collections::HashSet::new();
    let mut all = true;
    for row in installed_rows() {
        if !seen.insert(row.browser.clone()) {
            continue;
        }
        let mut handles = vec![];
        let mut cleanup = None;
        for step in 0..3 {
            let private = step == 2;
            let folder = directory(&root, &format!("managed:{}", Uuid::new_v4()), private).unwrap();
            let mut child = command(&row, Some(&folder), private)
                .unwrap()
                .arg(format!("http://{addr}/{nonce}"))
                .spawn()
                .unwrap();
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            let mut ok = false;
            for _ in 0..75 {
                std::thread::sleep(Duration::from_millis(200));
                if let Some(w) = windows().into_iter().find(|w| {
                    !handles.contains(&w.win.w) && marked(w.win.w, &format!("PASS{nonce}"))
                }) {
                    if private {
                        watch_private(w.win.pid, folder.clone());
                        cleanup = Some(folder.clone());
                    }
                    handles.push(w.win.w);
                    ok = true;
                    break;
                }
            }
            println!("STORAGE {} {step} {ok}", row.browser);
            all &= ok;
        }
        for h in handles {
            if marked(h, &format!("PASS{nonce}")) {
                #[link(name = "user32")]
                extern "system" {
                    fn PostMessageW(h: isize, m: u32, w: usize, l: isize) -> i32;
                }
                unsafe {
                    PostMessageW(h, 0x10, 0, 0);
                }
            }
        }
        if let Some(path) = cleanup {
            for _ in 0..100 {
                if !path.exists() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
            }
            println!("CLEAN {} {}", row.browser, !path.exists());
            all &= !path.exists();
        } else {
            all = false
        }
    }
    assert!(all && seen.len() == 5);
}

#[link(name = "kernel32")]
extern "system" {
    fn WaitForSingleObject(h: isize, timeout: u32) -> u32;
}
// Only clean up a newly allocated private directory, after its browser process exits.
fn watch_private(pid: u32, folder: PathBuf) {
    if folder
        .parent()
        .and_then(Path::file_name)
        .and_then(|n| n.to_str())
        != Some("private-windows")
        || folder
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(|s| Uuid::parse_str(s).ok())
            .is_none()
    {
        return;
    }
    let h = unsafe { OpenProcess(0x100000, 0, pid) };
    if h == 0 {
        return;
    }
    std::thread::spawn(move || {
        let result = unsafe {
            let r = WaitForSingleObject(h, u32::MAX);
            CloseHandle(h);
            r
        };
        if result != 0 {
            return;
        }
        for _ in 0..60 {
            if !folder
                .symlink_metadata()
                .is_ok_and(|m| m.is_dir() && !m.is_symlink())
            {
                return;
            }
            if std::fs::remove_dir_all(&folder).is_ok() {
                return;
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    });
}
#[test]
#[ignore = "explicitly selected local Chrome profile"]
fn selected_profile_window() {
    let Ok(slot) = std::env::var("ORVIAN_CHECK_PROFILE") else {
        return;
    };
    assert!(crate::dock::valid(&slot));
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let win =
        tauri::async_runtime::block_on(open(&root, &format!("Chrome/{slot}"), false)).unwrap();
    win.focus();
    println!("SELECTED {}", win.w);
}

#[test]
fn social_switch_storage() {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    if !installed_rows().iter().any(|r| r.browser == "Chrome") {
        return;
    }
    let mut dirs = vec![];
    for &(name, _) in &SOCIAL[..3] {
        for i in 1..=3 {
            let args = [name.into(), format!("Account {i}")];
            let id = create(&root, &args).unwrap();
            assert!(create(&root, &args).is_err());
            let key = id.strip_prefix("social/").unwrap();
            let (path, url) = destination(&root, key).unwrap();
            assert!(path.starts_with(root.join("messaging")));
            assert!(!dirs.contains(&path));
            assert!(rows(&root).iter().any(|r| r.id == id && r.browser == name));
            assert_eq!(
                url,
                if name == "Telegram" {
                    "https://web.telegram.org/"
                } else {
                    "https://web.whatsapp.com/"
                }
            );
            dirs.push(path);
        }
    }
    assert!(destination(&root, "../bad").is_err());
    std::fs::remove_dir_all(root).unwrap();
}
