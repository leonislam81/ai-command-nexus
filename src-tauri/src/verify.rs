use orvian_core::Catalog;
use std::{
    sync::mpsc,
    time::{Duration, Instant},
};
use tauri::WebviewWindow;
use uuid::Uuid;
#[derive(Debug, serde::Serialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Verdict {
    Verified,
    Expired,
    Unknown,
    Mismatch,
    Manual,
}

fn read(w: &WebviewWindow, key: Uuid, start: bool) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    w.eval_with_callback(
        format!("window.__orvianCheck?.('{key}',{start})"),
        move |s| {
            let _ = tx.send(s);
        },
    )
    .ok()?;
    serde_json::from_str::<String>(&rx.recv_timeout(Duration::from_millis(900)).ok()?).ok()
}
fn home(w: &WebviewWindow) -> bool {
    w.url()
        .is_ok_and(|u| super::desktop04::allowed(&u, &["chatgpt.com"]))
}
pub fn verify(db: &Catalog, w: &WebviewWindow, id: Uuid) -> Verdict {
    let key = Uuid::new_v4();
    let deadline = Instant::now() + Duration::from_secs(6);
    let mut start = true;
    while Instant::now() < deadline {
        if home(w) {
            let value = read(w, key, start);
            match value.as_deref() {
                Some("waiting") => start = false,
                Some("expired") => return Verdict::Expired,
                Some(s) if s.len() == 64 && home(w) => {
                    return match db.match_or_bind(id, s) {
                        Ok(true) => Verdict::Verified,
                        Ok(false) => Verdict::Mismatch,
                        Err(_) => Verdict::Unknown,
                    }
                }
                Some(_) => return Verdict::Unknown,
                None if !start => return Verdict::Unknown,
                _ => {}
            }
        } else if !start || w.url().is_ok_and(|u| u.scheme() == "https") {
            return Verdict::Unknown;
        }
        std::thread::sleep(Duration::from_millis(120))
    }
    Verdict::Unknown
}
