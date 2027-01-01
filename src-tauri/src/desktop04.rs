use crate::verify::{verify, Verdict};
use orvian_core::{Catalog, Entry, Profile, PREVIEW_ID};
use std::{
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};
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

use tauri::{webview::WebviewBuilder, PhysicalPosition, PhysicalSize, Webview};
fn layout(app: &AppHandle) -> Result<()> {
    let host = app.get_window("workspace").ok_or("Missing host")?;
    let size = host.inner_size()?;
    if size.width == 0 || size.height == 0 {
        return Ok(());
    }
    let left = (284. * host.scale_factor()?).round() as u32;
    for (label, w) in app.webviews() {
        if label == "manager" {
            w.set_size(size)?;
        } else if label.starts_with("profile-") && !label.ends_with("-signin") {
            w.set_position(PhysicalPosition::new(left as i32, 0))?;
            w.set_size(PhysicalSize::new(
                size.width.saturating_sub(left).max(1),
                size.height,
            ))?;
        }
    }
    Ok(())
}
fn hide_all(app: &AppHandle) -> Result<()> {
    crate::dock::hide();
    for (k, w) in app.webviews() {
        if k.starts_with("profile-") && !k.ends_with("-signin") {
            w.hide()?;
        }
    }
    for (k, w) in app.webview_windows() {
        if k.ends_with("-signin") {
            w.hide()?;
        }
    }
    Ok(())
}
pub(crate) fn chrome_path() -> Result<PathBuf> {
    let exe = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(|v| PathBuf::from(v).join("Google/Chrome/Application/chrome.exe"))
        .find(|p| p.is_file())
        .ok_or("Chrome unavailable")?;
    Ok(exe)
}
pub(crate) fn chrome(url: &str) -> Result<()> {
    let child = std::process::Command::new(chrome_path()?)
        .arg(url)
        .spawn()?;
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
fn window(app: &AppHandle, id: Uuid) -> Option<Webview> {
    app.get_webview(&label(id))
}
struct Desktop {
    db: Catalog,
    root: PathBuf,
    pending: Option<Uuid>,
}
#[derive(serde::Deserialize)]
#[serde(tag = "type", rename_all = "lowercase", deny_unknown_fields)]
enum Action {
    Apps {
        op: crate::native_apps::Op,
        ids: Vec<String>,
    },
    Dock {
        provider: Option<String>,
        id: Option<UuidString>,
        slot: Option<String>,
    },
    StopLogin,
    OAuth {
        retry: Option<bool>,
        identity_only: Option<bool>,
        id: Option<UuidString>,
    },
    Chat {
        id: UuidString,
        messages: Vec<crate::oauth::Message>,
    },
    Reload {
        id: UuidString,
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
    apps: Option<crate::native_apps::Listing>,
    #[serde(flatten)]
    directory: crate::dock::Directory,
    profile_keys: std::collections::HashMap<String, String>,
    linked: Option<String>,
    answer: Option<String>,
    accounts: Vec<Entry>,
    pending: Option<String>,
    cleanup: usize,
    verdict: Option<Verdict>,
}
impl Desktop {
    fn prepare(&self, app: &AppHandle, p: &Profile) -> Result<Webview> {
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
            let builder = WebviewBuilder::new(label(id), WebviewUrl::External(url));
            let builder = if p.provider_id() == "openai" {
                builder.initialization_script(
                    include_str!("login-check.js").replace("__SLOT__", &id.to_string()),
                )
            } else {
                builder
            };
            let handle = app.clone();
            let builder = builder
                .data_directory(dir)
                .disable_drag_drop_handler()
                .on_navigation(move |url| allowed(url, domains))
                .on_new_window(move |target, features| {
                    use tauri::webview::NewWindowResponse;
                    if !login_target(&target, domains) {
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
                });
            let host = app.get_window("workspace").ok_or("Missing host")?;
            let child = host.add_child(
                builder,
                PhysicalPosition::new(-3000, 0),
                PhysicalSize::new(1024u32, 720u32),
            )?;
            child.hide()?;
            layout(app)?;
            child
        };
        Ok(w)
    }
    fn reveal(&self, app: &AppHandle, id: Uuid, w: Webview) -> Result<()> {
        hide_all(app)?;
        layout(app)?;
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
    fn check(&self, p: &Profile, w: &Webview) -> Verdict {
        if p.provider_id() == "openai" {
            verify(&self.db, w, p.account_id())
        } else {
            Verdict::Manual
        }
    }
    fn reply(&self, verdict: Option<Verdict>) -> Result<Reply> {
        let mut accounts = self.db.entries()?;
        accounts.retain(|a| {
            (!a.chrome
                || self
                    .db
                    .chrome_slot(Uuid::parse_str(&a.id).unwrap_or_default())
                    .ok()
                    .flatten()
                    .is_some_and(|v| v.starts_with("dock:")))
                && hosts(&a.provider_id).is_ok()
        });
        let profile_keys = accounts
            .iter()
            .filter(|a| a.chrome)
            .filter_map(|a| {
                let key = self.db.chrome_slot(Uuid::parse_str(&a.id).ok()?).ok()??;
                Some((a.id.clone(), key.rsplit(':').next()?.to_owned()))
            })
            .collect();
        Ok(Reply {
            apps: None,
            directory: crate::dock::directory(),
            profile_keys,
            linked: None,
            answer: None,
            accounts,
            pending: self.pending.map(|id| id.to_string()),
            cleanup: self.db.sweep(&self.root).unwrap_or(1),
            verdict,
        })
    }
    fn dispose(&mut self, app: &AppHandle, id: Uuid) -> Result<()> {
        dismiss(app, id)?;
        if let Some(w) = window(app, id) {
            w.close()?;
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
            Action::List => {}
            Action::Hide => hide_all(app)?,
            Action::Reload { id } => {
                window(app, id.0).ok_or("Missing profile")?.reload()?;
            }
            Action::Add { provider } if provider != "openai" && self.pending.is_none() => {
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
                if self.db.chrome_slot(id.0)?.is_some() || self.db.registration(id.0)?.is_some() {
                    return Err("Not an embedded profile".into());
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
                if let Some(slot) = self.db.chrome_slot(id.0)? {
                    if let Some(key) = slot.strip_prefix("dock:") {
                        crate::dock::detach(key)
                    }
                }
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
    if let Action::Apps { op, ids } = action {
        let root = state.try_lock().map_err(|_| "Busy")?.root.clone();
        let apps = crate::native_apps::handle(&app, root, op, ids).await?;
        return Ok(Reply {
            apps: Some(apps),
            directory: Default::default(),
            profile_keys: Default::default(),
            linked: None,
            answer: None,
            accounts: vec![],
            pending: None,
            cleanup: 0,
            verdict: None,
        });
    }
    if !matches!(
        &action,
        Action::Check { .. } | Action::Chat { .. } | Action::List
    ) {
        crate::native_apps::release(&app);
    }
    static CONNECTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    static ABORT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if matches!(action, Action::StopLogin) {
        ABORT.store(true, std::sync::atomic::Ordering::SeqCst);
        return state
            .try_lock()
            .map_err(|_| "Busy")?
            .reply(None)
            .map_err(|_| "Busy".into());
    }
    if let Action::OAuth {
        id,
        retry,
        identity_only,
    } = action
    {
        static LAST: Mutex<Option<(Option<Uuid>, String)>> = Mutex::new(None);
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
        ABORT.store(false, Ordering::SeqCst);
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
        let last = LAST.lock().map_err(|_| "Busy")?.take();
        let prior = if retry == Some(true) {
            Some(
                last.filter(|(key, _)| *key == expected)
                    .ok_or("Retry unavailable")?
                    .1,
            )
        } else {
            prior
        };
        let mut rejected = None;
        let result = tokio::time::timeout(
            std::time::Duration::from_secs(600),
            crate::oauth::authorize(
                &root,
                prior.as_deref(),
                &mut rejected,
                identity_only.unwrap_or(false),
                &ABORT,
            ),
        )
        .await;
        {
            let manager = webview.window();
            let _ = manager.unminimize();
            let _ = manager.set_focus();
        }
        if let Some(client) = rejected {
            *LAST.lock().map_err(|_| "Busy")? = Some((expected, client));
        }
        if ABORT.load(Ordering::SeqCst) {
            return Err("Cancelled".into());
        }
        let (subject, client, exp, secret) = result.map_err(|_| "Timeout")?.map_err(|e| match e
            .to_string()
            .as_str()
        {
            "Denied" => "Denied",
            "Plan" => "Plan",
            "Token network error" => "Token network error",
            "Token response unreadable" => "Token response unreadable",
            "Grant rejected" => "Grant rejected",
            "Client rejected" => "Client rejected",
            "Scope rejected" => "Scope rejected",
            "Token exchange rejected" => "Token exchange rejected",
            "Signing keys unavailable" => "Signing keys unavailable",
            "Missing access" => "Missing access",
            "Issuer mismatch" => "Issuer mismatch",
            "Audience mismatch" => "Audience mismatch",
            "Nonce mismatch" => "Nonce mismatch",
            "Check Windows clock" => "Check Windows clock",
            "No identity" => "No identity",
            "Missing subject" => "Missing subject",
            "Missing expiry" => "Missing expiry",
            "Invalid token" => "Invalid token",
            "Unexpected signing algorithm" => "Unexpected signing algorithm",
            "Unknown signer" => "Unknown signer",
            "Invalid signature" => "Invalid signature",
            "Reconnect" => "Reconnect",
            _ => "Identity not verified",
        })?;
        let mut d = state.try_lock().map_err(|_| "Busy")?;
        let linked =
            d.db.link_grant(secret, expected, &subject, &client, exp, now())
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

    if let Action::Dock { id, slot, provider } = action {
        static SERIAL: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
        let _guard = SERIAL.try_lock().map_err(|_| "Busy")?;
        let key = if let Some(id) = id {
            state
                .try_lock()
                .map_err(|_| "Busy")?
                .db
                .chrome_slot(id.0)
                .map_err(|_| "Unavailable")?
                .and_then(|s| s.strip_prefix("dock:").map(str::to_owned))
                .ok_or("Not docked")?
        } else {
            let profile = slot
                .or_else(|| crate::dock::profiles().into_iter().next())
                .ok_or("Chrome profile missing")?;
            if !crate::dock::valid(&profile) {
                return Err("Profile unavailable".into());
            }
            match provider.as_deref().unwrap_or("openai") {
                "openai" => profile,
                p => format!("{p}:{profile}"),
            }
        };
        hide_all(&app).map_err(|_| "Busy")?;
        let (provider, profile) = key.split_once(':').unwrap_or(("openai", &key));
        let domain = hosts(provider).map_err(|_| "Unknown provider")?[0];
        crate::dock::open(&app, &key, profile, domain)
            .await
            .map_err(|e| match e.to_string().as_str() {
                "Profile unavailable" => "Profile unavailable",
                "Dock failed" => "Dock failed",
                "Chrome did not create a separate app window" => "Window unavailable",
                _ => "Chrome unavailable",
            })?;
        let mut d = state.try_lock().map_err(|_| "Busy")?;
        let linked =
            d.db.save_chrome(
                provider,
                &format!("dock:{key}"),
                &format!(
                    "{} · {profile}",
                    match provider {
                        "openai" => "ChatGPT",
                        "gemini" => "Gemini",
                        "claude" => "Claude",
                        "perplexity" => "Perplexity",
                        "deepseek" => "DeepSeek",
                        "grok" => "Grok",
                        "muse" => "Muse",
                        "manus" => "Manus",
                        "copilot" => "Copilot",
                        "qwen" => "Qwen",
                        "mistral" => "Mistral",
                        "kimi" => "Kimi",
                        _ => "Chrome",
                    }
                ),
                now(),
            )
            .map_err(|_| "Save failed")?;
        let mut reply = d.reply(None).map_err(|_| "Busy")?;
        reply.linked = Some(linked.to_string());
        return Ok(reply);
    }
    if let Action::Chat { id, messages } = action {
        static RENEW: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
        let guard = RENEW.lock().await;
        let mut grant = state
            .try_lock()
            .map_err(|_| "Busy")?
            .db
            .grant(id.0)
            .map_err(|_| "Reconnect")?;
        if let Some(next) = crate::oauth::renew(&grant.0, &grant.1, &grant.2)
            .await
            .map_err(|e| match e.to_string().as_str() {
                "Plan" => "Plan",
                "Reconnect" => "Reconnect",
                _ => "Temporary",
            })?
        {
            state
                .try_lock()
                .map_err(|_| "Busy")?
                .db
                .rotate(id.0, &grant.2, &next)
                .map_err(|_| "Session changed")?;
            grant.2 = next;
        }
        drop(guard);
        let answer = crate::oauth::chat(grant, messages).await.map_err(|e| {
            match e.to_string().as_str() {
                "Reconnect" => "Reconnect",
                "Limit" => "Limit",
                "Plan" => "Plan",
                _ => "Chat failed",
            }
        })?;
        let mut reply = state
            .try_lock()
            .map_err(|_| "Busy")?
            .reply(None)
            .map_err(|_| "Unavailable")?;
        reply.answer = Some(answer);
        return Ok(reply);
    }
    state
        .try_lock()
        .map_err(|_| "Busy")?
        .run(&app, action)
        .map_err(|_| "Profile operation failed".to_string())
}
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_window("workspace") {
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
            let w = tauri::WindowBuilder::new(app, "workspace")
                .title("Orvian 2 · Workspace")
                .inner_size(1300., 850.)
                .min_inner_size(840., 560.)
                .build()?;
            let manager = WebviewBuilder::new("manager", WebviewUrl::App("index.html".into()))
                .on_navigation(local)
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny);
            w.add_child(manager, PhysicalPosition::new(0, 0), w.inner_size()?)?;
            let handle = app.handle().clone();
            crate::native_apps::follow(handle.clone());
            w.on_window_event(move |e| {
                if matches!(
                    e,
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::ScaleFactorChanged { .. }
                ) {
                    let _ = layout(&handle);
                    let _ = crate::dock::layout(&handle);
                }
                if matches!(e, tauri::WindowEvent::Moved(_)) {
                    let _ = crate::dock::layout(&handle);
                }
                if matches!(
                    e,
                    tauri::WindowEvent::Focused(true)
                        | tauri::WindowEvent::Moved(_)
                        | tauri::WindowEvent::Resized(_)
                        | tauri::WindowEvent::ScaleFactorChanged { .. }
                ) {
                    let _ = crate::native_apps::layout(&handle);
                }
                if matches!(e, tauri::WindowEvent::CloseRequested { .. }) {
                    crate::native_apps::release(&handle);
                    crate::dock::shutdown()
                }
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
fn marker(w: &Webview, key: Uuid, value: Option<Uuid>) -> Result<String> {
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
            tauri::WindowBuilder::new(app, "workspace")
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
                        assert_eq!(
                            window(&app, ids[i].0).unwrap().window().label(),
                            "workspace"
                        );
                    }
                    d.run(&app, Action::Hide)?;
                    for id in ids {
                        d.run(&app, Action::Remove { id })?;
                    }
                    assert!(d
                        .run(
                            &app,
                            Action::Add {
                                provider: "openai".into()
                            }
                        )
                        .is_err());
                    let pending = d
                        .run(
                            &app,
                            Action::Add {
                                provider: "gemini".into(),
                            },
                        )?
                        .pending
                        .unwrap();
                    let id = UuidString(Uuid::parse_str(&pending)?);
                    d.run(&app, Action::Resume { id })?;
                    let response = d.run(&app, Action::Check { id })?;
                    assert!(matches!(response.verdict, Some(Verdict::Manual)));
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
