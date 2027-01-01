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

pub fn rows() -> Vec<BrowserRow> {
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
fn marked(w: isize, marker: &str) -> bool {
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
pub async fn open(root: &Path, id: &str, private: bool) -> Result<Win> {
    let row = rows()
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
    let url = tauri::Url::from_file_path(&page.0).map_err(|_| "Invalid start page")?;
    let before: Vec<_> = windows().iter().map(|w| w.win.w).collect();
    let mut cmd = Command::new(&row.exe);
    if row.browser == "Firefox" {
        if !row.slot.is_empty() {
            cmd.arg("-P").arg(&row.slot);
        }
        cmd.arg(if private {
            "-private-window"
        } else {
            "-new-window"
        });
    } else {
        if !row.slot.is_empty() {
            cmd.arg(format!("--profile-directory={}", row.slot));
        }
        cmd.arg("--new-window");
        if private {
            cmd.arg(match row.browser.as_str() {
                "Edge" => "--inprivate",
                "Opera" => "--private",
                _ => "--incognito",
            });
        }
    }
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
                if !private {
                    OPEN.lock().unwrap().insert(id.into(), w.win);
                }
                return Ok(w.win);
            }
        }
    }
    Err("Browser window not identified".into())
}
