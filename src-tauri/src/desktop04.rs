use crate::verify::{verify, Verdict};
use orvian_core::{Catalog, Entry, Profile, PREVIEW_ID};
use std::{
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use uuid::Uuid;
type Result<T> = orvian_core::Result<T>;

fn hosts(id: &str) -> Result<&'static [&'static str]> {
    Ok(match id {
        "openai" => &[
            "chatgpt.com",
            "auth.openai.com",
            "auth0.openai.com",
            "accounts.google.com",
            "login.live.com",
            "login.microsoftonline.com",
            "appleid.apple.com",
            "account.apple.com",
        ],
        "gemini" => &["gemini.google.com", "accounts.google.com"],
        "claude" => &["claude.ai", "accounts.google.com"],
        "perplexity" => &["www.perplexity.ai", "perplexity.ai", "accounts.google.com"],
        "deepseek" => &["chat.deepseek.com", "accounts.google.com"],
        "grok" => &["grok.com", "accounts.x.ai", "accounts.google.com"],
        "muse" => &["www.meta.ai", "meta.ai", "auth.meta.com"],
        "manus" => &["manus.im", "accounts.google.com"],
        "copilot" => &[
            "copilot.microsoft.com",
            "login.live.com",
            "login.microsoftonline.com",
        ],
        "qwen" => &["chat.qwen.ai", "accounts.google.com"],
        "mistral" => &["chat.mistral.ai", "auth.mistral.ai", "accounts.google.com"],
        "kimi" => &["www.kimi.com", "accounts.google.com"],
        _ => return Err("Unavailable".into()),
    })
}
pub(crate) fn allowed(url: &Url, domains: &[&str]) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.host_str().is_some_and(|h| domains.contains(&h))
}
fn login_target(url: &Url, domains: &[&str]) -> bool {
    url.as_str() == "about:blank" || allowed(url, domains)
}
fn child_label(id: Uuid) -> String {
    format!("profile-{id}-signin")
}
fn dismiss(app: &AppHandle, id: Uuid) -> Result<()> {
    if let Some(w) = app.get_webview_window(&child_label(id)) {
        w.destroy()?;
    }
    Ok(())
}
fn local(url: &Url) -> bool {
    matches!(
        (url.scheme(), url.host_str()),
        ("http" | "https", Some("tauri.localhost"))
    ) && url.port().is_none()
        || (cfg!(debug_assertions)
            && url.scheme() == "http"
            && url.host_str() == Some("localhost")
            && url.port() == Some(1420))
}

#[derive(serde::Serialize)]
struct Choice {
    key: String,
    name: String,
    recent: bool,
}
#[derive(serde::Deserialize)]
struct ChromeMeta {
    profile: ProfileIndex,
}
#[derive(serde::Deserialize)]
struct ProfileIndex {
    #[serde(default)]
    last_used: String,
    info_cache: std::collections::BTreeMap<String, ProfileName>,
}
#[derive(serde::Deserialize)]
struct ProfileName {
    #[serde(default)]
    name: String,
}
fn valid_slot(key: &str) -> bool {
    key == "Default"
        || key
            .strip_prefix("Profile ")
            .is_some_and(|v| !v.is_empty() && v.len() <= 9 && v.bytes().all(|b| b.is_ascii_digit()))
}
fn choices() -> Result<Vec<Choice>> {
    let root = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("Chrome not found")?)
        .join("Google/Chrome/User Data");
    let data: ChromeMeta = serde_json::from_reader(std::io::BufReader::new(std::fs::File::open(
        root.join("Local State"),
    )?))?;
    let mut out = vec![];
    for (key, meta) in data.profile.info_cache {
        if valid_slot(&key) && root.join(&key).join("Preferences").is_file() {
            let name = if meta.name.trim().is_empty() {
                key.clone()
            } else {
                meta.name
            };
            out.push(Choice {
                recent: key == data.profile.last_used,
                key,
                name,
            });
        }
    }
    out.sort_by_key(|p| !p.recent);
    Ok(out)
}
fn resolve(key: &str) -> Result<Choice> {
    choices()?
        .into_iter()
        .find(|v| v.key == key)
        .ok_or_else(|| "Profile unavailable".into())
}
pub(crate) fn chrome(url: &str) -> Result<()> {
    launch_chrome(url, None)
}
fn launch_chrome(url: &str, slot: Option<&str>) -> Result<()> {
    let exe = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(|v| PathBuf::from(v).join("Google/Chrome/Application/chrome.exe"))
        .find(|p| p.is_file())
        .ok_or("Chrome unavailable")?;
    let mut command = std::process::Command::new(exe);
    if let Some(key) = slot {
        let profile = resolve(key)?;
        command.arg(format!("--profile-directory={}", profile.key));
    }
    let child = command.arg(url).spawn()?;
    std::thread::spawn(move || {
        let mut child = child;
        let _ = child.wait();
    });
    Ok(())
}
pub(crate) fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
fn label(id: Uuid) -> String {
    format!("profile-{id}")
}
fn window(app: &AppHandle, id: Uuid) -> Option<WebviewWindow> {
    app.get_webview_window(&label(id))
}
struct Desktop {
    db: Catalog,
    root: PathBuf,
    pending: Option<Uuid>,
}
#[derive(serde::Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
enum Action {
    OAuth {
        id: Option<UuidString>,
    },
    Profiles,
    Chrome {
        provider: String,
        slot: String,
    },
    SaveChrome {
        provider: String,
        slot: String,
        alias: String,
    },
    List,
    Check {
        id: UuidString,
    },
    Add {
        provider: String,
    },
    Open {
        id: UuidString,
    },
    Save {
        id: UuidString,
        alias: String,
        folder: u8,
        star: bool,
    },
    Edit {
        id: UuidString,
        alias: String,
        folder: u8,
        star: bool,
    },
    Remove {
        id: UuidString,
    },
    Resume {
        id: UuidString,
    },
    Cancel {
        id: UuidString,
    },
    Hide,
}
#[derive(serde::Deserialize, Copy, Clone)]
#[serde(try_from = "String")]
struct UuidString(Uuid);
impl TryFrom<String> for UuidString {
    type Error = uuid::Error;
    fn try_from(s: String) -> std::result::Result<Self, Self::Error> {
        Uuid::parse_str(&s).map(Self)
    }
}
#[derive(serde::Serialize)]
struct Reply {
    accounts: Vec<Entry>,
    pending: Option<String>,
    cleanup: usize,
    verdict: Option<Verdict>,
    linked: Option<String>,
    choices: Vec<Choice>,
    registered: bool,
}
impl Desktop {
    fn prepare(&self, app: &AppHandle, p: &Profile) -> Result<WebviewWindow> {
        let id = p.account_id();
        let domains = hosts(p.provider_id())?;
        let dir = p.directory(&self.root);
        std::fs::create_dir_all(&dir)?;
        if dir.canonicalize()?.parent()
            != Some(self.root.canonicalize()?.join("profiles-v2").as_path())
        {
            return Err("Invalid profile".into());
        }
        let w = if let Some(w) = window(app, id) {
            w
        } else {
            let url = Url::parse(&format!("https://{}/", domains[0]))?;
            let builder =
                WebviewWindowBuilder::new(app, label(id), WebviewUrl::External(url)).visible(false);
            let builder = if p.provider_id() == "openai" {
                builder.initialization_script(
                    include_str!("login-check.js").replace("__SLOT__", &id.to_string()),
                )
            } else {
                builder
            };
            let handle = app.clone();
            let can_popup = p.provider_id() == "openai";
            builder
                .title(format!(
                    "Orvian · {} · {}",
                    domains[0],
                    &id.to_string()[..8]
                ))
                .inner_size(1080., 760.)
                .data_directory(dir)
                .disable_drag_drop_handler()
                .on_navigation(move |url| allowed(url, domains))
                .on_new_window(move |target, features| {
                    use tauri::webview::NewWindowResponse;
                    if !can_popup || !login_target(&target, domains) {
                        return NewWindowResponse::Deny;
                    }
                    if let Some(existing) = handle.get_webview_window(&child_label(id)) {
                        let _ = existing.show();
                        let _ = existing.set_focus();
                        return NewWindowResponse::Deny;
                    }
                    // Use the opener's WebView2 environment, never the manager's or a default browser.
                    let Ok(blank) = "about:blank".parse() else {
                        return NewWindowResponse::Deny;
                    };
                    let win = WebviewWindowBuilder::new(
                        &handle,
                        child_label(id),
                        WebviewUrl::External(blank),
                    )
                    .title("Orvian · Sign in")
                    .inner_size(620., 760.)
                    .window_features(features)
                    .disable_drag_drop_handler()
                    .on_navigation(move |u| login_target(u, domains))
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .build();
                    match win {
                        Ok(window) => NewWindowResponse::Create { window },
                        Err(_) => NewWindowResponse::Deny,
                    }
                })
                .build()?
        };
        Ok(w)
    }
    fn reveal(&self, app: &AppHandle, id: Uuid, w: WebviewWindow) -> Result<()> {
        for (k, other) in app.webview_windows() {
            if k.starts_with("profile-") && k != label(id) {
                other.hide()?;
            }
        }
        w.unminimize()?;
        w.show()?;
        w.set_focus()?;
        if let Some(child) = app.get_webview_window(&child_label(id)) {
            child.show()?;
            child.set_focus()?;
        }
        Ok(())
    }
    fn launch(&self, app: &AppHandle, p: Profile) -> Result<()> {
        self.reveal(app, p.account_id(), self.prepare(app, &p)?)
    }
    fn check(&self, p: &Profile, w: &WebviewWindow) -> Verdict {
        if p.provider_id() == "openai" {
            verify(&self.db, w, p.account_id())
        } else {
            Verdict::Manual
        }
    }
    fn reply(&self, verdict: Option<Verdict>) -> Result<Reply> {
        let mut accounts = self.db.entries()?;
        accounts.retain(|a| hosts(&a.provider_id).is_ok());
        Ok(Reply {
            accounts,
            pending: self.pending.map(|id| id.to_string()),
            cleanup: self.db.sweep(&self.root).unwrap_or(1),
            verdict,
            linked: None,
            choices: vec![],
            registered: crate::oauth::registration(&self.root).is_ok(),
        })
    }
    fn dispose(&mut self, app: &AppHandle, id: Uuid) -> Result<()> {
        dismiss(app, id)?;
        if let Some(w) = window(app, id) {
            w.destroy()?;
        }
        self.db.retire(Some(id))?;
        if self.pending == Some(id) {
            self.pending = None
        }
        Ok(())
    }
    fn run(&mut self, app: &AppHandle, action: Action) -> Result<Reply> {
        let mut verdict = None;
        match action {
            Action::Check { id } => {
                let p = self.db.require(id.0, self.pending == Some(id.0))?;
                let Some(w) = window(app, id.0) else {
                    return self.reply(Some(Verdict::Unknown));
                };
                let v = self.check(&p, &w);
                if v == Verdict::Mismatch {
                    dismiss(app, id.0)?;
                    w.hide()?;
                }
                verdict = Some(v);
            }
            Action::Profiles => {
                let mut r = self.reply(None)?;
                r.choices = choices()?;
                return Ok(r);
            }
            Action::Chrome { provider, slot } if self.pending.is_none() => {
                launch_chrome(&format!("https://{}/", hosts(&provider)?[0]), Some(&slot))?;
            }
            Action::SaveChrome {
                provider,
                slot,
                alias,
            } if self.pending.is_none() => {
                hosts(&provider)?;
                resolve(&slot)?;
                let id = self.db.save_chrome(&provider, &slot, &alias, now())?;
                let mut r = self.reply(None)?;
                r.linked = Some(id.to_string());
                return Ok(r);
            }
            Action::List => {}
            Action::Hide => {
                for (k, w) in app.webview_windows() {
                    if k.starts_with("profile-") {
                        w.hide()?;
                    }
                }
            }
            Action::Add { provider } if self.pending.is_none() => {
                hosts(&provider)?;
                let p = self.db.stage(&provider, now())?;
                let id = p.account_id();
                self.pending = Some(id);
                if let Err(e) = self.launch(app, p) {
                    self.dispose(app, id)?;
                    return Err(e);
                }
            }
            Action::Resume { id } if self.pending == Some(id.0) => {
                self.launch(app, self.db.require(id.0, true)?)?
            }
            Action::Cancel { id } if self.pending == Some(id.0) => self.dispose(app, id.0)?,
            Action::Save {
                id,
                alias,
                folder,
                star,
            } if self.pending == Some(id.0) => {
                let p = self.db.require(id.0, true)?;
                let w = window(app, id.0).ok_or("Window closed")?;
                let origin = hosts(p.provider_id())?;
                if !allowed(&w.url()?, &origin[..1]) {
                    return Err("Return to provider".into());
                }
                let v = self.check(&p, &w);
                if !matches!(v, Verdict::Manual | Verdict::Verified) {
                    return self.reply(Some(v));
                }
                verdict = Some(v);
                self.db.update(id.0, &alias, folder, star, Some(now()))?;
                self.pending = None;
            }
            Action::Open { id } if self.pending.is_none() => {
                if let Some(slot) = self.db.chrome_slot(id.0)? {
                    let p = self.db.require(id.0, false)?;
                    launch_chrome(
                        &format!("https://{}/", hosts(p.provider_id())?[0]),
                        Some(&slot),
                    )?;
                    self.db.touch(id.0, now())?;
                    return self.reply(Some(Verdict::Manual));
                }
                if self.db.registration(id.0)?.is_some() {
                    return Err("OAuth only".into());
                }
                let p = self.db.require(id.0, false)?;
                let w = self.prepare(app, &p)?;
                let v = self.check(&p, &w);
                if matches!(v, Verdict::Mismatch | Verdict::Unknown) {
                    dismiss(app, id.0)?;
                    w.hide()?;
                    return self.reply(Some(v));
                }
                self.reveal(app, id.0, w)?;
                if v == Verdict::Expired {
                    return self.reply(Some(v));
                }
                verdict = Some(v);
                self.db.touch(id.0, now())?;
            }
            Action::Edit {
                id,
                alias,
                folder,
                star,
            } => self.db.update(id.0, &alias, folder, star, None)?,
            Action::Remove { id } => {
                self.db.require(id.0, false)?;
                self.dispose(app, id.0)?;
            }
            _ => return Err("Unexpected operation".into()),
        }
        self.reply(verdict)
    }
}
#[tauri::command]
async fn profile_action(
    webview: tauri::Webview,
    app: AppHandle,
    action: Action,
    state: tauri::State<'_, Mutex<Desktop>>,
) -> std::result::Result<Reply, String> {
    if webview.label() != "manager"
        || !webview.url().is_ok_and(|u| local(&u))
        || app.config().identifier != PREVIEW_ID
    {
        return Err("Access denied".into());
    }
    static CONNECTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if let Action::OAuth { id } = action {
        use std::sync::atomic::Ordering;
        if CONNECTING.swap(true, Ordering::SeqCst) {
            return Err("Busy".into());
        }
        struct Reset;
        impl Drop for Reset {
            fn drop(&mut self) {
                CONNECTING.store(false, Ordering::SeqCst);
            }
        }
        let _reset = Reset;
        let expected = id.map(|x| x.0);
        let (root, prior) = {
            let d = state.try_lock().map_err(|_| "Busy")?;
            if d.pending.is_some() {
                return Err("Finish pending profile".into());
            }
            let client = match expected {
                Some(key) => Some(
                    d.db.registration(key)
                        .map_err(|_| "Unavailable")?
                        .ok_or("Missing registration")?,
                ),
                None => None,
            };
            (d.root.clone(), client)
        };
        let registered = crate::oauth::registration(&root).map_err(|_| "Registration required")?;
        let result = tokio::time::timeout(
            std::time::Duration::from_secs(240),
            crate::oauth::authorize(&registered, prior.as_deref()),
        )
        .await;
        if let Some(manager) = app.get_webview_window("manager") {
            let _ = manager.unminimize();
            let _ = manager.set_focus();
        }
        let (subject, client, exp) = result
            .map_err(|_| "Timeout")?
            .map_err(|_| "Identity not verified")?;
        let mut d = state.try_lock().map_err(|_| "Busy")?;
        let linked =
            d.db.link(expected, &subject, &client, exp, now())
                .map_err(|_| "Identity mismatch")?;
        let mut reply = d
            .reply(Some(Verdict::Verified))
            .map_err(|_| "Catalog unavailable")?;
        reply.linked = Some(linked.to_string());
        return Ok(reply);
    }
    if CONNECTING.load(std::sync::atomic::Ordering::SeqCst) {
        return Err("Busy".into());
    }
    state
        .try_lock()
        .map_err(|_| "Busy")?
        .run(&app, action)
        .map_err(|_| "Profile operation failed".to_string())
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("manager") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            if app.config().identifier != PREVIEW_ID {
                return Err("Preview identity required".into());
            }
            let root = app.path().app_local_data_dir()?;
            let mut db = Catalog::open(&root).map_err(|e| e.to_string())?;
            db.retire(None).map_err(|e| e.to_string())?;
            db.sweep(&root).map_err(|e| e.to_string())?;
            app.manage(Mutex::new(Desktop {
                db,
                root,
                pending: None,
            }));
            let w = WebviewWindowBuilder::new(app, "manager", WebviewUrl::App("index.html".into()))
                .title("Orvian 2 · Accounts")
                .inner_size(1300., 850.)
                .min_inner_size(760., 520.)
                .on_navigation(local)
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            let handle = app.handle().clone();
            w.on_window_event(move |e| {
                if matches!(e, tauri::WindowEvent::Destroyed) {
                    handle.exit(0)
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![profile_action])
        .run(tauri::generate_context!())
        .expect("Orvian preview startup failed")
}
#[test]
fn exact_origins_only() {
    let d = hosts("openai").unwrap();
    for url in [
        "http://chatgpt.com",
        "https://chatgpt.com.test",
        "https://evil.com@chatgpt.com",
        "https://chatgpt.com:8443",
        "file:///test",
        "https://tauri.localhost",
    ] {
        assert!(!allowed(&Url::parse(url).unwrap(), d))
    }
    assert!(allowed(&Url::parse("https://chatgpt.com/").unwrap(), d));
    assert!(hosts("../").is_err());
    assert!(!valid_slot("Profile 1/../Default"));
    assert!(!valid_slot("--incognito"));
    assert!(valid_slot("Profile 15"));
    assert!(login_target(
        &Url::parse("https://accounts.google.com/").unwrap(),
        d
    ));
    assert!(!login_target(
        &Url::parse("https://accounts.google.com.evil.invalid/").unwrap(),
        d
    ));
    assert!(!login_target(
        &Url::parse("https://tauri.localhost").unwrap(),
        d
    ));
    assert!(!login_target(&Url::parse("javascript:void(0)").unwrap(), d));
    assert!(!local(&Url::parse("https://chatgpt.com").unwrap()))
}

// Only a random test marker is accessed in disposable anonymous WebViews.
#[cfg(test)]
fn marker(w: &WebviewWindow, key: Uuid, value: Option<Uuid>) -> Result<String> {
    let set = value
        .map(|v| format!("localStorage.setItem('{key}','{v}');"))
        .unwrap_or_default();
    let (tx, rx) = std::sync::mpsc::channel();
    w.eval_with_callback(
        format!("(()=>{{{set}return localStorage.getItem('{key}')}})()"),
        move |s| {
            let _ = tx.send(s);
        },
    )?;
    Ok(serde_json::from_str(
        &rx.recv_timeout(std::time::Duration::from_secs(4))?,
    )?)
}

#[test]
#[ignore = "Requires a Windows desktop and access to provider home pages"]
fn windows_profile_roundtrip() {
    let (tx, rx) = std::sync::mpsc::channel();
    let app = tauri::Builder::default()
        .any_thread()
        .setup(move |app| {
            tauri::WindowBuilder::new(app, "test")
                .visible(false)
                .build()?;
            let app = app.handle().clone();
            std::thread::spawn(move || {
                let check = || -> Result<()> {
                    let root = std::env::temp_dir().join(format!("orvian-test-{}", Uuid::new_v4()));
                    let mut d = Desktop {
                        db: Catalog::open(&root)?,
                        root: root.clone(),
                        pending: None,
                    };
                    let mut ids = vec![];
                    let key = Uuid::new_v4();
                    for _ in 0..2 {
                        let r = d.run(
                            &app,
                            Action::Add {
                                provider: "gemini".into(),
                            },
                        )?;
                        let id = UuidString(Uuid::parse_str(&r.pending.unwrap())?);
                        let w = window(&app, id.0).unwrap();
                        for _ in 0..100 {
                            if allowed(&w.url()?, &["gemini.google.com"]) {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(100));
                        }
                        d.run(
                            &app,
                            Action::Save {
                                id,
                                alias: "Test".into(),
                                folder: 1,
                                star: true,
                            },
                        )?;
                        for _ in 0..25 {
                            if marker(&w, key, Some(id.0)).is_ok() {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(250));
                        }
                        assert_eq!(marker(&w, key, None)?, id.0.to_string());
                        ids.push(id);
                    }
                    d.db = Catalog::open(&root)?;
                    if d.db.entries()?.len() != 2 {
                        return Err("Persistence failed".into());
                    }
                    for i in [0, 1, 0] {
                        d.run(&app, Action::Open { id: ids[i] })?;
                        assert_eq!(
                            marker(&window(&app, ids[i].0).unwrap(), key, None)?,
                            ids[i].0.to_string()
                        );
                        std::thread::sleep(std::time::Duration::from_millis(300));
                        if !window(&app, ids[i].0)
                            .ok_or("Missing profile")?
                            .is_visible()?
                            || window(&app, ids[1 - i].0)
                                .ok_or("Missing profile")?
                                .is_visible()?
                        {
                            return Err("Visibility mismatch".into());
                        }
                    }
                    d.run(&app, Action::Hide)?;
                    for id in ids {
                        d.run(&app, Action::Remove { id })?;
                    }
                    let pending = d
                        .run(
                            &app,
                            Action::Add {
                                provider: "openai".into(),
                            },
                        )?
                        .pending
                        .unwrap();
                    let id = UuidString(Uuid::parse_str(&pending)?);
                    d.run(&app, Action::Resume { id })?;
                    let response = d.run(&app, Action::Check { id })?;
                    assert!(matches!(
                        response.verdict,
                        Some(Verdict::Expired | Verdict::Unknown)
                    ));
                    assert!(response.accounts.is_empty());
                    d.run(&app, Action::Cancel { id })?;
                    if d.db.account_count()? != 0 {
                        return Err("Cancellation failed".into());
                    }
                    drop(d);
                    for _ in 0..20 {
                        if std::fs::remove_dir_all(&root).is_ok() {
                            break;
                        }
                        std::thread::sleep(std::time::Duration::from_millis(250));
                    }
                    Ok(())
                };
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(check))
                    .map_err(|_| "Window test panicked".to_string())
                    .and_then(|r| r.map_err(|e| e.to_string()));
                let _ = tx.send(result);
                app.exit(0);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .unwrap();
    app.run_return(|_, _| {});
    rx.recv().unwrap().unwrap();
}
