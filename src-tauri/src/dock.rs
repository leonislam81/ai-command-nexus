use orvian_core::Result;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{LazyLock, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Manager};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    time::{sleep, timeout},
};
use uuid::Uuid;

#[link(name = "user32")]
extern "system" {
    fn FindWindowExW(p: isize, after: isize, class: *const u16, title: *const u16) -> isize;
    fn GetWindowTextW(w: isize, b: *mut u16, n: i32) -> i32;
    fn GetWindowThreadProcessId(w: isize, p: *mut u32) -> u32;
    fn GetWindowLongPtrW(w: isize, i: i32) -> isize;
    fn SetWindowLongPtrW(w: isize, i: i32, l: isize) -> isize;
    fn GetWindow(w: isize, cmd: u32) -> isize;
    fn ShowWindow(w: isize, cmd: i32) -> i32;

    fn SetWindowPos(
        w: isize,
        order: isize,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> i32;

}
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn QueryFullProcessImageNameW(p: isize, flags: u32, path: *mut u16, n: *mut u32) -> i32;
    fn CloseHandle(h: isize) -> i32;
}

pub fn valid(s: &str) -> bool {
    s == "Default"
        || s.strip_prefix("Profile ")
            .is_some_and(|n| !n.is_empty() && n.len() <= 8 && n.bytes().all(|b| b.is_ascii_digit()))
}

#[derive(serde::Serialize, Default)]
pub struct Directory {
    pub slots: Vec<String>,
    pub labels: HashMap<String, String>,
}
#[derive(serde::Deserialize, Default)]
#[serde(default)]
struct ChromeInfo {
    user_name: String,
    name: String,
}
impl ChromeInfo {
    fn label(&self) -> Option<String> {
        let email = self.user_name.trim();
        let name = self.name.trim();
        let label = if email.contains('@') && !email.chars().any(char::is_whitespace) {
            email
        } else {
            name
        };
        (!label.is_empty() && label.len() <= 320 && !label.chars().any(char::is_control))
            .then(|| label.to_owned())
    }
}
#[derive(serde::Deserialize, Default)]
#[serde(default)]
struct ChromeProfiles {
    last_used: String,
    info_cache: HashMap<String, ChromeInfo>,
}
#[derive(serde::Deserialize, Default)]
struct LocalState {
    profile: ChromeProfiles,
}
pub fn directory() -> Directory {
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {
        return Directory::default();
    };
    let base = PathBuf::from(local).join("Google/Chrome/User Data");
    directory_at(base)
}
pub fn directory_at(base: PathBuf) -> Directory {
    // Deserialize only display metadata, never credentials or browsing data.
    let meta = std::fs::File::open(base.join("Local State"))
        .ok()
        .and_then(|file| {
            serde_json::from_reader::<_, LocalState>(std::io::BufReader::new(file)).ok()
        })
        .unwrap_or_default()
        .profile;
    let mut slots: Vec<_> = std::fs::read_dir(base)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|f| f.is_dir()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|s| valid(s))
        .collect();
    slots.sort_by_key(|key| {
        (
            key != &meta.last_used,
            key.strip_prefix("Profile ")
                .and_then(|s| s.parse::<u32>().ok())
                .unwrap_or_default(),
        )
    });
    let labels = slots
        .iter()
        .filter_map(|slot| Some((slot.clone(), meta.info_cache.get(slot)?.label()?)))
        .collect();
    Directory { slots, labels }
}
pub fn profiles() -> Vec<String> {
    directory().slots
}
#[test]
fn chrome_display_labels() {
    let info:LocalState=serde_json::from_str(r#"{"profile":{"info_cache":{"Profile 25":{"name":"Work","user_name":"work@example.test"},"Default":{"name":"Personal"},"Profile 3":{}}}}"#).unwrap();
    let map = info.profile.info_cache;
    assert_eq!(
        map["Profile 25"].label().as_deref(),
        Some("work@example.test")
    );
    assert_eq!(map["Default"].label().as_deref(), Some("Personal"));
    assert_eq!(map["Profile 3"].label(), None);
}
struct Pane {
    w: isize,
    pid: u32,
    parent: isize,
    style: isize,
}
impl Pane {
    fn live(&self) -> bool {
        unsafe {
            let mut pid = 0;
            GetWindowThreadProcessId(self.w, &mut pid);
            pid == self.pid && GetWindow(self.w, 4) == self.parent
        }
    }
    fn detach(&self) {
        if self.live() {
            unsafe {
                SetWindowLongPtrW(self.w, -8, 0);
                SetWindowLongPtrW(self.w, -16, self.style);
                SetWindowPos(self.w, 0, 80, 80, 1040, 740, 0x70);
            }
        }
    }
}
#[derive(Default)]
struct Panes {
    items: HashMap<String, Pane>,
    active: Option<String>,
}
static PANES: LazyLock<Mutex<Panes>> = LazyLock::new(Default::default);
pub fn hide() {
    if let Ok(mut p) = PANES.lock() {
        p.active = None;
        for w in p.items.values() {
            if w.live() {
                unsafe {
                    ShowWindow(w.w, 0);
                }
            }
        }
    }
}
pub fn detach(slot: &str) {
    if let Ok(mut p) = PANES.lock() {
        if let Some(w) = p.items.remove(slot) {
            w.detach()
        }
    }
}
pub fn shutdown() {
    if let Ok(mut p) = PANES.lock() {
        for (_, w) in p.items.drain() {
            w.detach()
        }
        p.active = None;
    }
}
pub fn layout(app: &AppHandle) -> Result<()> {
    let host = app.get_window("workspace").ok_or("No workspace")?;
    if host.is_minimized()? {
        return Ok(());
    }
    let origin = host.inner_position()?;
    let size = host.inner_size()?;
    let left = (284. * host.scale_factor()?).round() as i32;
    let p = PANES.lock().map_err(|_| "Busy")?;
    if let Some(w) = p
        .active
        .as_ref()
        .and_then(|k| p.items.get(k))
        .filter(|w| w.live())
    {
        unsafe {
            if SetWindowPos(
                w.w,
                0,
                origin.x + left,
                origin.y,
                (size.width as i32 - left).max(1),
                size.height as i32,
                0x70,
            ) == 0
            {
                return Err("Cannot fit Chrome".into());
            }
        }
    }
    Ok(())
}
fn find(title: &str, exe: &std::path::Path) -> Option<(isize, u32)> {
    let class: Vec<u16> = "Chrome_WidgetWin_1\0".encode_utf16().collect();
    let mut w = 0;
    unsafe {
        for _ in 0..128 {
            w = FindWindowExW(0, w, class.as_ptr(), std::ptr::null());
            if w == 0 {
                break;
            }
            let mut name = [0u16; 512];
            let len = GetWindowTextW(w, name.as_mut_ptr(), 512);
            if len <= 0 || !String::from_utf16_lossy(&name[..len as usize]).contains(title) {
                continue;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(w, &mut pid);
            let h = OpenProcess(0x1000, 0, pid);
            if h == 0 {
                continue;
            }
            let mut path = [0u16; 1024];
            let mut n = 1024;
            let ok = QueryFullProcessImageNameW(h, 0, path.as_mut_ptr(), &mut n);
            CloseHandle(h);
            if ok != 0
                && String::from_utf16_lossy(&path[..n as usize])
                    .replace('/', "\\")
                    .eq_ignore_ascii_case(&exe.to_string_lossy().replace('/', "\\"))
            {
                return Some((w, pid));
            }
        }
    }
    None
}

pub async fn open(app: &AppHandle, slot: &str, profile: &str, domain: &str) -> Result<()> {
    if !valid(profile) || !profiles().iter().any(|v| v == profile) {
        return Err("Profile unavailable".into());
    }
    let reuse = PANES
        .lock()
        .map_err(|_| "Busy")?
        .items
        .get(slot)
        .is_some_and(Pane::live);
    if !reuse {
        timeout(Duration::from_secs(18), launch(app, slot, profile, domain)).await??;
    }
    PANES.lock().map_err(|_| "Busy")?.active = Some(slot.to_owned());
    layout(app)
}
async fn launch(app: &AppHandle, slot: &str, profile: &str, domain: &str) -> Result<()> {
    let parent = app
        .get_window("workspace")
        .ok_or("Missing workspace")?
        .hwnd()?
        .0 as isize;
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?;
    let key = Uuid::new_v4().simple().to_string();
    let exe = super::desktop04::chrome_path()?;
    let mut child = std::process::Command::new(&exe)
        .arg(format!("--profile-directory={profile}"))
        .arg(format!("--app=http://{addr}/{key}"))
        .spawn()?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    loop {
        let (mut socket, _) = listener.accept().await?;
        let mut bytes = [0u8; 8192];
        let mut n = 0;
        while n < bytes.len() {
            let Ok(Ok(size)) = timeout(Duration::from_secs(2), socket.read(&mut bytes[n..])).await
            else {
                break;
            };
            if size == 0 {
                break;
            }
            n += size;
            if bytes[..n].windows(4).any(|b| b == b"\r\n\r\n") {
                break;
            }
        }
        let req = std::str::from_utf8(&bytes[..n]).unwrap_or("");
        if !req.starts_with(&format!("GET /{key} HTTP/1.1\r\n"))
            || !req
                .lines()
                .any(|line| line.eq_ignore_ascii_case(&format!("Host: {addr}")))
        {
            continue;
        }
        let html=format!("<title>Orvian-{key}</title><body style='background:#10151d;color:white;font:16px system-ui;padding:6vw'>Opening your Chrome profile…");
        let path = if domain == "gemini.google.com" {
            "app"
        } else {
            ""
        };
        let end = format!("<script>location.replace('https://{domain}/{path}')</script>");
        let response=format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{html}{}",html.len()+4096+end.len()," ".repeat(4096));
        socket.write_all(response.as_bytes()).await?;
        for _ in 0..100 {
            if let Some((w, pid)) = find(&key, &exe) {
                let style = unsafe { GetWindowLongPtrW(w, -16) };
                unsafe {
                    // Keep Chromium as a top-level owned window so its renderer retains keyboard focus.
                    SetWindowLongPtrW(w, -8, parent);
                    SetWindowLongPtrW(w, -16, (style & !0x00cf0000isize) | 0x80000000);
                }
                let pane = Pane {
                    w,
                    parent,
                    pid,
                    style,
                };
                if !pane.live() {
                    unsafe {
                        SetWindowLongPtrW(w, -16, style);
                    }
                    return Err("Dock failed".into());
                }
                if socket.write_all(end.as_bytes()).await.is_err() {
                    pane.detach();
                    return Err("Closed".into());
                }
                PANES
                    .lock()
                    .map_err(|_| "Busy")?
                    .items
                    .insert(slot.to_string(), pane);
                return Ok(());
            }
            sleep(Duration::from_millis(60)).await;
        }
        return Err("Chrome did not create a separate app window".into());
    }
}
#[test]
fn slot_validation() {
    assert!(valid("Default") && valid("Profile 12"));
    for s in [
        "",
        "Profile ",
        "Profile 1/..",
        "--remote-debugging-port",
        "Guest Profile",
        "..",
    ] {
        assert!(!valid(s))
    }
}
