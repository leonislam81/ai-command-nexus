//! Windows desktop launcher. IPC receives IDs only. A native picker is the only
//! way to register a custom path. Apps retain their own process, UI and login.
#[path = "browser.rs"]
mod browser;
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;
type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Serialize, Deserialize)]
struct Custom {
    id: String,
    path: PathBuf,
}
enum Target {
    Exe(PathBuf),
    Package(&'static str, &'static str, &'static str),
}
struct App {
    id: String,
    name: String,
    target: Target,
    custom: bool,
}
#[derive(Serialize)]
pub struct Item {
    id: String,
    name: String,
    custom: bool,
    running: bool,
    available: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Browsers,
    CreateProfile,
    Browse,
    Private,
    List,
    Add,
    Remove,
    Dock,
    Split,
    Release,
}
#[derive(Serialize)]
pub struct Listing {
    browsers: Vec<browser::BrowserRow>,
    created: Option<String>,
    items: Vec<Item>,
    docked: Vec<String>,
}
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Placement {
    length: u32,
    flags: u32,
    show: u32,
    min: [i32; 2],
    max: [i32; 2],
    rect: [i32; 4],
}
#[link(name = "user32")]
extern "system" {
    fn GetClientRect(w: isize, r: *mut [i32; 4]) -> i32;
    fn ClientToScreen(w: isize, p: *mut [i32; 2]) -> i32;
    fn GetDpiForWindow(w: isize) -> u32;
    fn SetWindowLongPtrW(w: isize, index: i32, value: isize) -> isize;
    fn GetWindowRect(w: isize, rect: *mut [i32; 4]) -> i32;
    fn IsZoomed(w: isize) -> i32;
    fn EnumWindows(callback: unsafe extern "system" fn(isize, isize) -> i32, arg: isize) -> i32;
    fn GetWindowThreadProcessId(w: isize, pid: *mut u32) -> u32;
    fn GetWindow(w: isize, cmd: u32) -> isize;
    fn IsWindowVisible(w: isize) -> i32;
    fn IsIconic(w: isize) -> i32;
    fn GetWindowTextLengthW(w: isize) -> i32;
    fn GetWindowPlacement(w: isize, p: *mut Placement) -> i32;
    fn SetWindowPlacement(w: isize, p: *const Placement) -> i32;
    fn SetWindowPos(
        w: isize,
        order: isize,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> i32;
    fn ShowWindowAsync(w: isize, mode: i32) -> i32;
    fn SetForegroundWindow(w: isize) -> i32;
}
#[link(name = "kernel32")]
extern "system" {
    fn GetPackagesByPackageFamily(
        family: *const u16,
        count: *mut u32,
        names: *mut *mut u16,
        len: *mut u32,
        buffer: *mut u16,
    ) -> u32;
    fn GetPackageFamilyName(process: isize, len: *mut u32, family: *mut u16) -> u32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn QueryFullProcessImageNameW(p: isize, flags: u32, path: *mut u16, n: *mut u32) -> i32;
    fn CloseHandle(h: isize) -> i32;
}
fn installed(family: &str) -> bool {
    let name: Vec<_> = family.encode_utf16().chain([0]).collect();
    let (mut n, mut len) = (0, 0);
    unsafe {
        GetPackagesByPackageFamily(
            name.as_ptr(),
            &mut n,
            std::ptr::null_mut(),
            &mut len,
            std::ptr::null_mut(),
        );
    }
    n > 0 && len > 0
}
fn exe_ok(path: &Path) -> bool {
    use std::path::{Component, Prefix};
    matches!(path.components().next(),Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_)|Prefix::VerbatimDisk(_)))
        && path.is_absolute()
        && path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("exe"))
        && path.is_file()
}
fn custom_file(root: &Path) -> PathBuf {
    root.join("desktop-apps.json")
}
fn load(root: &Path) -> Result<Vec<Custom>> {
    let file = custom_file(root);
    if !file.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&std::fs::read(file).map_err(|_| "Read failed")?)
        .map_err(|_| "Invalid library".into())
}
fn save(root: &Path, items: &[Custom]) -> Result<()> {
    let temp = root.join(format!("{}.tmp", Uuid::new_v4()));
    std::fs::write(&temp, serde_json::to_vec(items).map_err(|_| "Save failed")?)
        .map_err(|_| "Save failed")?;
    std::fs::rename(&temp, custom_file(root)).map_err(|_| "Save failed".into())
}
fn catalog(custom: &[Custom]) -> Vec<App> {
    let mut apps = Vec::new();
    for (id, name, family, entry, exe) in [
        (
            "muse",
            "Muse",
            "Facebook.Muse_8xx8rvfyw5nnt",
            "App",
            "Muse.Root.exe",
        ),
        (
            "chatgpt",
            "ChatGPT",
            "OpenAI.Codex_2p2nqsd0c76g0",
            "App",
            "ChatGPT.exe",
        ),
        (
            "claude",
            "Claude",
            "Claude_pzs8sxrjxfjjc",
            "Claude",
            "Claude.exe",
        ),
    ] {
        if installed(family) {
            apps.push(App {
                id: id.into(),
                name: name.into(),
                target: Target::Package(family, entry, exe),
                custom: false,
            })
        }
    }
    for (id, name, rel) in [
        ("gemini", "Gemini", "Google/Gemini/Gemini.exe"),
        ("antigravity", "Antigravity", "Antigravity/Antigravity.exe"),
        ("vscode", "Visual Studio Code", "Microsoft VS Code/Code.exe"),
        ("cursor", "Cursor", "Cursor/Cursor.exe"),
        ("claude", "Claude", "Claude/Claude.exe"),
        ("chatgpt", "ChatGPT", "ChatGPT/ChatGPT.exe"),
        ("codex", "Codex", "Codex/Codex.exe"),
        ("telegram", "Telegram Desktop", "Telegram Desktop/Telegram.exe"),
        ("discord", "Discord", "Discord/Discord.exe"),
        ("slack", "Slack", "slack/slack.exe"),
        ("notion", "Notion", "Notion/Notion.exe"),
        ("github-desktop", "GitHub Desktop", "GitHubDesktop/GitHubDesktop.exe"),
        ("spotify", "Spotify", "Spotify/Spotify.exe"),
    ] {
        if apps.iter().any(|a| a.id == id) {
            continue;
        }
        let Some(path) = ["LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"]
            .into_iter()
            .filter_map(std::env::var_os)
            .map(PathBuf::from)
            .flat_map(|b| [b.join(rel), b.join("Programs").join(rel)])
            .find(|p| exe_ok(p))
        else {
            continue;
        };
        apps.push(App {
            id: id.into(),
            name: name.into(),
            target: Target::Exe(path),
            custom: false,
        });
    }
    for c in custom {
        apps.push(App {
            id: c.id.clone(),
            name: c
                .path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            target: Target::Exe(c.path.clone()),
            custom: true,
        });
    }
    apps
}
// Squirrel launches the actual executable from a versioned child folder.
fn versioned(launcher: &Path, actual: &Path) -> bool {
    let (Some(base), Some(parent), Some(name)) =
        (launcher.parent(), actual.parent(), launcher.file_name())
    else {
        return false;
    };
    parent.parent().is_some_and(|p| same(p, base))
        && actual
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case(name))
        && parent
            .file_name()
            .and_then(|s| s.to_str())
            .and_then(|s| s.strip_prefix("app-"))
            .is_some_and(|v| {
                v.starts_with(|c: char| c.is_ascii_digit())
                    && v.bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b".-+".contains(&c))
            })
}
#[test]
fn launcher_targets() {
    let base = Path::new("C:/Google/Gemini/Gemini.exe");
    assert!(versioned(
        base,
        Path::new("C:/Google/Gemini/app-1.29.3/Gemini.exe")
    ));
    for path in [
        "C:/other/app-1/Gemini.exe",
        "C:/Google/Gemini/app-1/other.exe",
        "C:/Google/Gemini/Downloads/Gemini.exe",
    ] {
        assert!(!versioned(base, Path::new(path)))
    }
}
fn same(a: &Path, b: &Path) -> bool {
    let normalize = |p: &Path| {
        p.to_string_lossy()
            .trim_start_matches(r"\\?\")
            .replace('/', "\\")
            .to_lowercase()
    };
    normalize(a) == normalize(b)
}
#[derive(Clone, Copy)]
struct Win {
    w: isize,
    pid: u32,
}
impl Win {
    fn alive(self) -> bool {
        let mut pid = 0;
        unsafe {
            GetWindowThreadProcessId(self.w, &mut pid);
        }
        pid != 0 && pid == self.pid
    }
    fn focus(self) {
        if self.alive() {
            unsafe {
                if IsIconic(self.w) != 0 {
                    ShowWindowAsync(self.w, 9);
                }
                SetForegroundWindow(self.w);
            }
        }
    }
}
struct ProcessWindow {
    win: Win,
    path: PathBuf,
    family: String,
}
unsafe extern "system" fn visit(w: isize, data: isize) -> i32 {
    if IsWindowVisible(w) == 0 || GetWindow(w, 4) != 0 || GetWindowTextLengthW(w) == 0 {
        return 1;
    }
    let mut pid = 0;
    GetWindowThreadProcessId(w, &mut pid);
    if pid == 0 || pid == std::process::id() {
        return 1;
    }
    let h = OpenProcess(0x1000, 0, pid);
    if h == 0 {
        return 1;
    }
    let mut path = [0u16; 2048];
    let mut n = 2048;
    let ok = QueryFullProcessImageNameW(h, 0, path.as_mut_ptr(), &mut n);
    let mut family = [0u16; 256];
    let mut size = 256;
    let packaged = GetPackageFamilyName(h, &mut size, family.as_mut_ptr()) == 0;
    CloseHandle(h);
    if ok != 0 {
        let out = &mut *(data as *mut Vec<ProcessWindow>);
        out.push(ProcessWindow {
            win: Win { w, pid },
            path: PathBuf::from(String::from_utf16_lossy(&path[..n as usize])),
            family: if packaged {
                String::from_utf16_lossy(&family[..size.saturating_sub(1) as usize])
            } else {
                String::new()
            },
        })
    }
    1
}
fn windows() -> Vec<ProcessWindow> {
    let mut list: Vec<ProcessWindow> = vec![];
    // EnumWindows is synchronous. No window text is collected.
    unsafe {
        EnumWindows(visit, &mut list as *mut _ as isize);
    }
    list
}
impl App {
    fn find(&self, list: &[ProcessWindow]) -> Option<Win> {
        list.iter()
            .find(|w| match &self.target {
                Target::Package(f, _, exe) => {
                    w.family == *f
                        && w.path.file_name().is_some_and(|x| {
                            x.eq_ignore_ascii_case(exe)
                                || (self.id == "muse"
                                    && x.eq_ignore_ascii_case("Muse.ChromeHost.exe"))
                        })
                }
                Target::Exe(path) => {
                    same(path, &w.path)
                        || matches!(self.id.as_str(), "gemini" | "claude")
                            && versioned(path, &w.path)
                }
            })
            .map(|x| x.win)
    }
    fn available(&self) -> bool {
        match &self.target {
            Target::Exe(p) => exe_ok(p),
            _ => true,
        }
    }
    fn launch(&self) -> Result<()> {
        if !self.available() {
            return Err("Missing application".into());
        }
        let mut child = match &self.target {
            Target::Exe(p) => Command::new(p)
                .current_dir(p.parent().ok_or("Missing folder")?)
                .spawn(),
            Target::Package(f, entry, _) => Command::new(
                PathBuf::from(std::env::var_os("SystemRoot").ok_or("Missing Windows")?)
                    .join("explorer.exe"),
            )
            .arg(format!("shell:AppsFolder\\{f}!{entry}"))
            .spawn(),
        }
        .map_err(|_| "Launch failed")?;
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    }
}
#[derive(Clone)]
struct Tile {
    id: String,
    win: Win,
    original: Placement,
    host: isize,
}
static TILES: Mutex<Vec<Tile>> = Mutex::new(Vec::new());
// Reserve client space for applications whose native resize limits exceed
// the smallest Orvian panel. Sizes include the rail, toolbar and tile gaps.
fn minimum<'a>(ids: impl ExactSizeIterator<Item = &'a str>) -> (f64, f64) {
    let count = ids.len();
    let mut w = 0.;
    let mut h = 0.;
    for id in ids {
        let (mw, mh) = match id {
            "chatgpt" => (540., 600.),
            "claude" => (616., 500.),
            "muse" => (656., 492.),
            _ if (id.contains('/') || id.starts_with("managed:")) => (800., 560.),
            _ => (538., 492.),
        };
        w = f64::max(w, mw);
        h = f64::max(h, mh);
    }
    (
        840f64.max(296. + (w + 6.) * count as f64),
        560f64.max(h + 68.),
    )
}
fn constrain(app: &AppHandle, ids: &[String]) -> Result<()> {
    let host = app.get_window("workspace").ok_or("Missing workspace")?;
    let (w, h) = minimum(ids.iter().map(String::as_str));
    host.set_min_size(Some(tauri::LogicalSize::new(w, h)))
        .map_err(|e| e.to_string())?;
    if !ids.is_empty() && !host.is_maximized().unwrap_or(false) {
        let size = host
            .inner_size()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(host.scale_factor().unwrap_or(1.));
        if size.width < w || size.height < h {
            host.set_size(tauri::LogicalSize::new(
                w.max(size.width),
                h.max(size.height),
            ))
            .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
pub fn release(app: &AppHandle) {
    let items = std::mem::take(&mut *TILES.lock().unwrap());
    if !items.is_empty() {
        let _ = constrain(app, &[]);
    }
    for item in items {
        if item.win.alive() {
            unsafe {
                if GetWindow(item.win.w, 4) == item.host {
                    SetWindowLongPtrW(item.win.w, -8, 0);
                }
                SetWindowPlacement(item.win.w, &item.original);
            }
        }
    }
}
fn bounds(width: i32, height: i32, dpi: f64, n: usize, index: usize) -> [i32; 4] {
    let x = (290. * dpi) as i32;
    let y = (62. * dpi) as i32;
    let gap = (6. * dpi) as i32;
    let w = ((width - x - gap) / n as i32 - gap).max(1);
    [
        x + index as i32 * (w + gap),
        y,
        w,
        (height - y - gap).max(1),
    ]
}
// Use the live client rectangle even during the Windows modal move/size loop.
// Never wait on the Tauri UI thread while holding the tile lock.
pub fn follow(app: AppHandle) {
    std::thread::spawn(move || loop {
        let idle = TILES.lock().unwrap().is_empty();
        std::thread::sleep(Duration::from_millis(if idle { 150 } else { 16 }));
        if !idle {
            let _ = layout(&app);
        }
    });
}
fn target_rect(host: isize, n: usize, i: usize) -> Option<[i32; 4]> {
    let mut r = [0; 4];
    let mut origin = [0; 2];
    unsafe {
        if IsIconic(host) != 0
            || GetClientRect(host, &mut r) == 0
            || ClientToScreen(host, &mut origin) == 0
            || r[2] <= 0
            || r[3] <= 0
        {
            return None;
        }
        let dpi = GetDpiForWindow(host).max(96) as f64 / 96.;
        let [x, y, w, h] = bounds(r[2], r[3], dpi, n, i);
        Some([
            origin[0] + x,
            origin[1] + y,
            origin[0] + x + w,
            origin[1] + y + h,
        ])
    }
}
pub fn layout(_app: &AppHandle) -> Result<()> {
    let tiles = TILES.lock().unwrap();
    // Programmatic resizing and shell snapping can bypass WM_GETMINMAXINFO.
    // Expand only the missing client area, preserving the current screen position.
    if let Some(first) = tiles.first() {
        let host = first.host;
        unsafe {
            let mut client = [0; 4];
            let mut outer = [0; 4];
            if IsIconic(host) == 0
                && IsZoomed(host) == 0
                && GetClientRect(host, &mut client) != 0
                && GetWindowRect(host, &mut outer) != 0
            {
                let (mw, mh) = minimum(tiles.iter().map(|t| t.id.as_str()));
                let scale = GetDpiForWindow(host).max(96) as f64 / 96.;
                let dx = ((mw * scale).ceil() as i32 - client[2]).max(0);
                let dy = ((mh * scale).ceil() as i32 - client[3]).max(0);
                if dx > 0 || dy > 0 {
                    drop(tiles);
                    SetWindowPos(
                        host,
                        0,
                        0,
                        0,
                        outer[2] - outer[0] + dx,
                        outer[3] - outer[1] + dy,
                        0x4216,
                    );
                    return Ok(());
                }
            }
        }
    }
    for (i, t) in tiles.iter().enumerate() {
        let w = t.win.w;
        if !t.win.alive() {
            continue;
        }
        let Some(target) = target_rect(t.host, tiles.len(), i) else {
            continue;
        };
        unsafe {
            if GetWindow(w, 4) != t.host {
                continue;
            }
            let mut actual = [0; 4];
            let restore = IsZoomed(w) != 0 || IsIconic(w) != 0;
            if !restore && GetWindowRect(w, &mut actual) != 0 && actual == target {
                continue;
            }
            if restore {
                ShowWindowAsync(w, 9);
            }
            let [x, y, r, b] = target;
            // SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS
            if SetWindowPos(w, 0, x, y, r - x, b - y, 0x4214) == 0 {
                return Err("Cannot arrange this app".into());
            }
        }
    }
    Ok(())
}
fn listing(apps: &[App]) -> Listing {
    let list = windows();
    let items = apps
        .iter()
        .map(|a| Item {
            id: a.id.clone(),
            name: a.name.clone(),
            running: a.find(&list).is_some(),
            custom: a.custom,
            available: a.available(),
        })
        .collect();
    let docked = TILES
        .lock()
        .unwrap()
        .iter()
        .filter(|t| t.win.alive())
        .map(|t| t.id.clone())
        .collect();
    Listing {
        items,
        docked,
        browsers: vec![],
        created: None,
    }
}
pub async fn handle(app: &AppHandle, root: PathBuf, op: Op, ids: Vec<String>) -> Result<Listing> {
    static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _lock = BUSY.try_lock().map_err(|_| "Busy")?;
    let mut custom = load(&root)?;
    let apps = catalog(&custom);
    match op {
        Op::CreateProfile => {
            let id = browser::create(&root, &ids)?;
            let mut l = listing(&[]);
            l.browsers = browser::rows(&root);
            l.created = Some(id);
            return Ok(l);
        }
        Op::Browsers => {
            let mut l = listing(&[]);
            l.browsers = browser::rows(&root);
            return Ok(l);
        }
        Op::List => {}
        Op::Release => release(app),
        Op::Add => {
            let handle = app.clone();
            let picked = tauri::async_runtime::spawn_blocking(move || {
                handle
                    .dialog()
                    .file()
                    .add_filter("Windows applications", &["exe"])
                    .blocking_pick_file()
            })
            .await
            .map_err(|_| "Picker failed")?;
            if let Some(p) = picked {
                let path = p.into_path().map_err(|_| "Not a local app")?;
                if !exe_ok(&path) || std::env::current_exe().is_ok_and(|e| same(&e, &path)) {
                    return Err("Choose another executable".into());
                }
                if !apps
                    .iter()
                    .any(|a| matches!(&a.target,Target::Exe(x) if same(x,&path)))
                {
                    custom.push(Custom {
                        id: Uuid::new_v4().to_string(),
                        path,
                    });
                    save(&root, &custom)?;
                }
            }
        }
        Op::Remove => {
            if ids.len() != 1 || !custom.iter().any(|c| c.id == ids[0]) {
                return Err("Custom apps only".into());
            }
            custom.retain(|c| c.id != ids[0]);
            save(&root, &custom)?;
        }
        Op::Browse | Op::Private | Op::Dock | Op::Split => {
            let count = if matches!(op, Op::Split) { 2 } else { 1 };
            if ids.len() != count || count == 2 && ids[0] == ids[1] {
                return Err("Select distinct apps".into());
            }
            let previous = TILES
                .lock()
                .unwrap()
                .first()
                .filter(|t| t.id.contains('/') || t.id.starts_with("managed:"))
                .map(|t| t.win);
            release(app);
            let browsing = matches!(op, Op::Browse | Op::Private);
            let wins = if browsing {
                vec![browser::open(&root, &ids[0], matches!(op, Op::Private)).await?]
            } else {
                let selection = ids
                    .iter()
                    .map(|id| apps.iter().find(|a| a.id == *id).ok_or("Unknown app"))
                    .collect::<std::result::Result<Vec<_>, _>>()?;

                let list = windows();
                for target in &selection {
                    if target.find(&list).is_none() {
                        target.launch()?;
                    }
                }
                let mut found = None;
                for _ in 0..60 {
                    let list = windows();
                    let wins: Vec<_> = selection.iter().filter_map(|a| a.find(&list)).collect();
                    if wins.len() == count {
                        found = Some(wins);
                        break;
                    }
                    tokio::time::sleep(Duration::from_millis(250)).await;
                }
                found.ok_or("Window unavailable")?
            };
            {
                let host = app
                    .get_window("workspace")
                    .ok_or("No workspace")?
                    .hwnd()
                    .map_err(|_| "Window unavailable")?
                    .0 as isize;
                let mut tiles = vec![];
                for (id, win) in ids.iter().zip(&wins) {
                    let mut original = Placement {
                        length: std::mem::size_of::<Placement>() as u32,
                        ..Default::default()
                    };
                    if !win.alive()
                        || unsafe { GetWindowPlacement(win.w, &mut original) } == 0
                        || tiles.iter().any(|t: &Tile| t.win.w == win.w)
                    {
                        return Err("Window unavailable".into());
                    }
                    tiles.push(Tile {
                        id: id.clone(),
                        win: *win,
                        host,
                        original,
                    });
                }
                // Only unowned top-level windows are eligible. Ownership keeps
                // them above the workspace without making them globally topmost.
                {
                    let mut attached = TILES.lock().unwrap();
                    for t in tiles {
                        unsafe {
                            if !t.win.alive() || GetWindow(t.win.w, 4) != 0 {
                                drop(attached);
                                release(app);
                                return Err("Window unavailable".into());
                            }
                            SetWindowLongPtrW(t.win.w, -8, host);
                            if GetWindow(t.win.w, 4) != host {
                                drop(attached);
                                release(app);
                                return Err("Cannot dock this window".into());
                            }
                            if matches!(t.original.show, 2 | 3) {
                                ShowWindowAsync(t.win.w, 9);
                            }
                        }
                        attached.push(t);
                    }
                    drop(attached);
                }
                if let Err(e) = constrain(app, &ids) {
                    release(app);
                    return Err(e);
                }
                tokio::time::sleep(Duration::from_millis(160)).await;
                if let Err(e) = layout(app) {
                    release(app);
                    return Err(e);
                }
            }
            if browsing {
                if let Some(w) = previous.filter(|w| w.w != wins[0].w && w.alive()) {
                    unsafe {
                        ShowWindowAsync(w.w, 7);
                    }
                }
            }
            wins[0].focus();
            if browsing {
                let mut l = listing(&[]);
                l.browsers = browser::rows(&root);
                return Ok(l);
            }
            return Ok(listing(&apps));
        }
    }
    Ok(listing(&catalog(&custom)))
}
#[test]
fn desktop_tiles_fit() {
    for n in [1, 2] {
        for scale in [1., 1.25, 1.5] {
            let a = bounds(1600, 1000, scale, n, n - 1);
            assert!(a[0] + a[2] <= 1600 && a[1] + a[3] <= 1000);
            assert!(a[0] >= (284. * scale) as i32);
        }
    }
}
#[test]
fn local_executables_only() {
    assert!(!exe_ok(Path::new(r"\\server\share\app.exe")));
    assert!(!exe_ok(Path::new("start.cmd")));
    assert!(same(
        Path::new("C:/Apps/Tool.exe"),
        Path::new(r"c:\Apps\tool.exe")
    ));
}

#[test]
#[ignore = "opens local desktop apps and resizes a real Windows host"]
fn desktop_live_resize() {
    if std::env::var("ORVIAN_TEST_DESKTOP").as_deref() != Ok("1") {
        return;
    }
    let (tx, rx) = std::sync::mpsc::channel();
    let app = tauri::Builder::default()
        .any_thread()
        .setup(move |app| {
            let host = tauri::WindowBuilder::new(app, "workspace")
                .title("Orvian · Desktop fit test")
                .inner_size(1300., 850.)
                .build()?;
            let app = app.handle().clone();
            follow(app.clone());
            let copy = app.clone();
            host.on_window_event(move |e| match e {
                tauri::WindowEvent::CloseRequested { .. } => release(&copy),
                tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) => {
                    let _ = layout(&copy);
                }
                _ => {}
            });
            std::thread::spawn(move || {
                let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
                let mut ok = true;
                let social = std::env::var_os("ORVIAN_SOCIAL_TEST").is_some();
                let browsers = social || std::env::var_os("ORVIAN_BROWSERS").is_some();
                let ids: Vec<String> = if social {
                    vec![
                        "WhatsApp".into(),
                        "WhatsApp Business".into(),
                        "Telegram".into(),
                    ]
                } else if browsers {
                    let mut seen = std::collections::HashSet::new();
                    browser::rows(&root)
                        .into_iter()
                        .filter(|r| seen.insert(r.browser.clone()))
                        .map(|r| r.id)
                        .collect()
                } else {
                    catalog(&[]).into_iter().map(|a| a.id).collect()
                };
                ok &= if social {
                    ids.len() == 3
                } else if browsers {
                    ids.len() == 5
                } else {
                    !ids.is_empty()
                };
                let mut ids = ids;
                let mut first = None;
                if browsers && !social {
                    let chrome = ids
                        .iter()
                        .find(|s| s.starts_with("Chrome/"))
                        .unwrap()
                        .clone();
                    let second = browser::rows(&root)
                        .into_iter()
                        .find(|r| r.browser == "Chrome" && r.id != chrome)
                        .unwrap();
                    ids.push(second.id);
                    ids.push(chrome);
                }
                let managed =
                    social || std::env::var_os("ORVIAN_MANAGED_TEST").is_some() && browsers;
                if managed {
                    let mut group = vec![];
                    for id in ids.iter().take(5) {
                        let engine = id.split('/').next().unwrap();
                        let a = browser::create(&root, &[engine.into(), "Test A".into()]).unwrap();
                        let b = browser::create(&root, &[engine.into(), "Test B".into()]).unwrap();
                        group.extend([a.clone(), b, a]);
                    }
                    ids = group;
                }
                let mut test_windows = Vec::new();
                for (index, id) in ids.into_iter().enumerate() {
                    let mut check = || -> Result<()> {
                        tauri::async_runtime::block_on(handle(
                            &app,
                            root.clone(),
                            if browsers { Op::Browse } else { Op::Dock },
                            vec![id.clone()],
                        ))?;
                        let tile = TILES.lock().unwrap().first().cloned().ok_or("not docked")?;
                        if social {
                            test_windows.push(tile.win);
                            let expected = if index < 6 { "WhatsApp" } else { "Telegram" };
                            for _ in 0..240 {
                                if browser::marked(tile.win.w, expected) {
                                    break;
                                }
                                std::thread::sleep(Duration::from_millis(250));
                            }
                            if !browser::marked(tile.win.w, expected) {
                                return Err("Site title missing".into());
                            }
                        }
                        if browsers {
                            match if managed { [0, 5, 6][index % 3] } else { index } {
                                0 => first = Some(tile.win.w),
                                5 if Some(tile.win.w) == first => {
                                    return Err("shared window".into())
                                }
                                6 if Some(tile.win.w) != first => {
                                    return Err("did not restore original".into())
                                }
                                _ => {}
                            }
                        }
                        for step in 0..if managed { 2 } else { 8 } {
                            match step {
                                0 => host.set_size(tauri::LogicalSize::new(1300., 850.)),
                                1 => host.maximize(),
                                2 => host.unmaximize(),
                                3 => host.set_size(tauri::LogicalSize::new(1100., 700.)),
                                4 => host.set_position(tauri::LogicalPosition::new(50., 60.)),
                                5 => host.set_size(tauri::LogicalSize::new(840., 560.)),
                                6 => {
                                    host.minimize().map_err(|e| e.to_string())?;
                                    std::thread::sleep(Duration::from_millis(450));
                                    host.unminimize()
                                }
                                _ => host.set_size(tauri::LogicalSize::new(1300., 850.)),
                            }
                            .map_err(|e| e.to_string())?;
                            std::thread::sleep(Duration::from_millis(if step == 0 {
                                1200
                            } else {
                                600
                            }));
                            let target = target_rect(tile.host, 1, 0).ok_or("no target")?;
                            let mut actual = [0; 4];
                            if !tile.win.alive()
                                || unsafe {
                                    GetWindowRect(tile.win.w, &mut actual) == 0
                                        || GetWindow(tile.win.w, 4) != tile.host
                                        || IsWindowVisible(tile.win.w) == 0
                                }
                                || actual != target
                            {
                                return Err(format!(
                                    "step {step} expected {target:?} got {actual:?}"
                                ));
                            }
                        }
                        Ok(())
                    };
                    let r = check();
                    if !browsers {
                        release(&app);
                    }
                    println!("FIT {index} {r:?}");
                    ok &= r.is_ok();
                }
                release(&app);
                if social {
                    #[link(name = "user32")]
                    extern "system" {
                        fn PostMessageW(w: isize, m: u32, a: usize, b: isize) -> i32;
                    }
                    for win in &test_windows {
                        if win.alive() {
                            unsafe {
                                PostMessageW(win.w, 0x10, 0, 0);
                            }
                        }
                    }
                    for _ in 0..60 {
                        if test_windows.iter().all(|w| !w.alive())
                            && std::fs::remove_dir_all(&root).is_ok()
                        {
                            break;
                        }
                        std::thread::sleep(Duration::from_millis(250));
                    }
                    ok &= !root.exists();
                }
                let _ = tx.send(ok);
                app.exit(0);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .unwrap();
    app.run_return(|_, _| {});
    assert!(rx.recv().unwrap())
}
