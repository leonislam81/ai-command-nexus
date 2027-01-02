//! v3 domain only. Native adapters own browser processes and authentication.
use crate::Result;
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Browser {
    Chrome,
    Edge,
    Firefox,
    Brave,
    Opera,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Social {
    WhatsApp,
    WhatsAppBusiness,
    Telegram,
    Facebook,
    Messenger,
    Instagram,
    X,
    Discord,
    LinkedIn,
    Pinterest,
    Reddit,
    TikTok,
    Teams,
    Slack,
    Gmail,
    YouTube,
    Outlook,
    YahooMail,
    ProtonMail,
    ZohoMail,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Service {
    Browser(Browser),
    Social(Social),
}

macro_rules! services {
    ($($group:ident::$kind:ident => $key:literal),+ $(,)?) => {
        impl Service {
            pub const ALL:&'static [Self]=&[$(Self::$group($group::$kind)),+];
            pub fn key(self)->&'static str { match self {$(Self::$group($group::$kind)=>$key),+} }
            pub fn parse(key:&str)->Result<Self>{ Self::ALL.iter().copied().find(|v|v.key()==key).ok_or_else(||"Unsupported service".into()) }
        }
    }
}
services! {
Browser::Chrome=>"chrome",Browser::Edge=>"edge",Browser::Firefox=>"firefox",Browser::Brave=>"brave",Browser::Opera=>"opera",
Social::WhatsApp=>"whatsapp",Social::WhatsAppBusiness=>"whatsapp-business",Social::Telegram=>"telegram",
Social::Facebook=>"facebook",Social::Messenger=>"messenger",Social::Instagram=>"instagram",Social::X=>"x",
Social::Discord=>"discord",Social::LinkedIn=>"linkedin",Social::Pinterest=>"pinterest",Social::Reddit=>"reddit",
Social::TikTok=>"tiktok",Social::Teams=>"teams",Social::Slack=>"slack",
Social::Gmail=>"gmail",Social::YouTube=>"youtube",Social::Outlook=>"outlook",
Social::YahooMail=>"yahoo-mail",Social::ProtonMail=>"proton-mail",Social::ZohoMail=>"zoho-mail"
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Item {
    pub id: Uuid,
    pub name: String,
    pub service: Service,
    pub pinned: bool,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Space {
    pub id: Uuid,
    pub name: String,
    pub selected: Option<Uuid>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Opening,
    Ready,
    NeedsLogin,
    Sleeping,
    Failed,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ticket {
    space: Uuid,
    profile: Uuid,
    generation: Uuid,
}
impl Ticket {
    pub fn profile(self) -> Uuid {
        self.profile
    }
}
/// A temporary partition has no persistent path and cannot be saved as a profile.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Storage {
    Persistent(PathBuf),
    Ephemeral(Uuid),
}
pub struct Hub {
    root: PathBuf,
    db: Connection,
    active: Option<(Ticket, State)>,
}
fn label(raw: &str) -> Result<&str> {
    let v = raw.trim();
    if v.is_empty() || v.chars().count() > 80 || v.chars().any(char::is_control) {
        return Err("Invalid label".into());
    }
    Ok(v)
}
impl Hub {
    /// root comes only from the trusted desktop host. Opening v3 never migrates v2.
    pub fn open(root: &Path) -> Result<Self> {
        let root = root.join("orvian-v3");
        std::fs::create_dir_all(&root)?;
        let db = Connection::open(root.join("workspace.sqlite3"))?;
        db.execute_batch("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;")?;
        match db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))? {
            0 => db.execute_batch(include_str!("workspace.sql"))?,
            1 => {}
            _ => return Err("Unsupported workspace version".into()),
        }
        db.execute_batch("COMMIT")?;
        Ok(Self {
            root,
            db,
            active: None,
        })
    }
    pub fn create(&self, name: &str) -> Result<Uuid> {
        let id = Uuid::new_v4();
        self.db.execute(
            "INSERT INTO spaces(id,name) VALUES(?,?)",
            params![id.to_string(), label(name)?],
        )?;
        Ok(id)
    }
    pub fn spaces(&self) -> Result<Vec<Space>> {
        let mut q = self
            .db
            .prepare("SELECT id,name,selected FROM spaces ORDER BY rowid")?;
        let mut rows = q.query([])?;
        let mut out = vec![];
        while let Some(r) = rows.next()? {
            out.push(Space {
                id: r.get::<_, String>(0)?.parse()?,
                name: r.get(1)?,
                selected: r
                    .get::<_, Option<String>>(2)?
                    .map(|v| v.parse())
                    .transpose()?,
            });
        }
        Ok(out)
    }
    pub fn add(&self, space: Uuid, service: Service, name: &str) -> Result<Uuid> {
        let id = Uuid::new_v4();
        self.db.execute(
            "INSERT INTO profiles(id,space,service,name) VALUES(?,?,?,?)",
            params![
                id.to_string(),
                space.to_string(),
                service.key(),
                label(name)?
            ],
        )?;
        Ok(id)
    }
    pub fn edit(&self, space: Uuid, id: Uuid, name: &str, pinned: bool) -> Result<()> {
        if self.db.execute(
            "UPDATE profiles SET name=?,pinned=? WHERE space=? AND id=?",
            params![label(name)?, pinned, space.to_string(), id.to_string()],
        )? != 1
        {
            return Err("Unknown profile".into());
        }
        Ok(())
    }
    pub fn list(&self, space: Uuid) -> Result<Vec<Item>> {
        let mut q=self.db.prepare("SELECT id,name,service,pinned FROM profiles WHERE space=? AND archived=0 ORDER BY service,pinned DESC,rowid")?;
        let mut rows = q.query([space.to_string()])?;
        let mut out = vec![];
        while let Some(r) = rows.next()? {
            out.push(Item {
                id: r.get::<_, String>(0)?.parse()?,
                name: r.get(1)?,
                service: Service::parse(&r.get::<_, String>(2)?)?,
                pinned: r.get(3)?,
            });
        }
        Ok(out)
    }
    pub fn archive(&mut self, space: Uuid, id: Uuid, archived: bool) -> Result<()> {
        let tx = self.db.transaction()?;
        if tx.execute(
            "UPDATE profiles SET archived=? WHERE id=? AND space=?",
            params![archived, id.to_string(), space.to_string()],
        )? != 1
        {
            return Err("Unknown profile".into());
        }
        if archived {
            tx.execute(
                "UPDATE spaces SET selected=NULL WHERE id=? AND selected=?",
                params![space.to_string(), id.to_string()],
            )?;
        }
        tx.commit()?;
        if archived && self.active.is_some_and(|(t, _)| t.profile == id) {
            self.active = None
        }
        Ok(())
    }
    pub fn select(&mut self, space: Uuid, id: Uuid) -> Result<(Ticket, Storage)> {
        if self.db.execute("UPDATE spaces SET selected=?1 WHERE id=?2 AND EXISTS(SELECT 1 FROM profiles WHERE id=?1 AND space=?2 AND archived=0)",params![id.to_string(),space.to_string()])?!=1{return Err("Profile unavailable in workspace".into())}
        let ticket = Ticket {
            space,
            profile: id,
            generation: Uuid::new_v4(),
        };
        self.active = Some((ticket, State::Opening));
        Ok((
            ticket,
            Storage::Persistent(self.root.join("profiles").join(id.to_string())),
        ))
    }
    pub fn private(&mut self, space: Uuid) -> Result<(Ticket, Storage)> {
        self.db.query_row(
            "SELECT 1 FROM spaces WHERE id=?",
            [space.to_string()],
            |_| Ok(()),
        )?;
        let id = Uuid::new_v4();
        let t = Ticket {
            space,
            profile: id,
            generation: Uuid::new_v4(),
        };
        self.active = Some((t, State::Opening));
        Ok((t, Storage::Ephemeral(id)))
    }
    pub fn current(&self) -> Option<(Ticket, State)> {
        self.active
    }
    pub fn close(&mut self) {
        self.active = None
    }
    pub fn update(&mut self, ticket: Ticket, state: State) -> bool {
        let Some((active, previous)) = self.active else {
            return false;
        };
        if ticket != active
            || matches!(previous, State::Failed | State::Sleeping)
            || state == State::Opening
        {
            return false;
        }
        self.active = Some((ticket, state));
        true
    }
}

impl Hub {
    /// Resolve the destination from the stored account, never a caller-provided URL.
    pub fn select_messaging(
        &mut self,
        space: Uuid,
        id: Uuid,
    ) -> Result<(Ticket, Storage, &'static str)> {
        let item = self
            .list(space)?
            .into_iter()
            .find(|i| i.id == id)
            .ok_or("Unknown account")?;
        let url = match item.service {
            Service::Social(Social::WhatsApp | Social::WhatsAppBusiness) => {
                "https://web.whatsapp.com/"
            }
            Service::Social(Social::Telegram) => "https://web.telegram.org/",
            Service::Social(Social::Facebook) => "https://www.facebook.com/",
            Service::Social(Social::Messenger) => "https://www.messenger.com/",
            Service::Social(Social::Instagram) => "https://www.instagram.com/",
            Service::Social(Social::X) => "https://x.com/",
            Service::Social(Social::LinkedIn) => "https://www.linkedin.com/",
            Service::Social(Social::Discord) => "https://discord.com/app",
            Service::Social(Social::Pinterest) => "https://www.pinterest.com/",
            Service::Social(Social::Reddit) => "https://www.reddit.com/",
            Service::Social(Social::TikTok) => "https://www.tiktok.com/",
            Service::Social(Social::YouTube) => "https://www.youtube.com/",
            Service::Social(Social::Teams) => "https://teams.microsoft.com/",
            Service::Social(Social::Slack) => "https://app.slack.com/client",
            Service::Social(Social::Gmail) => "https://mail.google.com/",
            Service::Social(Social::Outlook) => "https://outlook.live.com/",
            Service::Social(Social::YahooMail) => "https://mail.yahoo.com/",
            Service::Social(Social::ProtonMail) => "https://mail.proton.me/",
            Service::Social(Social::ZohoMail) => "https://mail.zoho.com/",
            _ => return Err("Unsupported messaging service".into()),
        };
        let (ticket, storage) = self.select(space, id)?;
        Ok((ticket, storage, url))
    }
}

#[test]
fn messaging_accounts_keep_distinct_storage_across_switches() -> Result<()> {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let mut hub = Hub::open(&root)?;
    let space = hub.create("Social")?;
    let other = hub.create("Other")?;
    let mut accounts = vec![];
    for social in [Social::WhatsApp, Social::WhatsAppBusiness, Social::Telegram] {
        for n in 1..=3 {
            let id = hub.add(space, Service::Social(social), &format!("{social:?} {n}"))?;
            let (_, storage, url) = hub.select_messaging(space, id)?;
            assert_eq!(
                url,
                if social == Social::Telegram {
                    "https://web.telegram.org/"
                } else {
                    "https://web.whatsapp.com/"
                }
            );
            assert!(accounts.iter().all(|(_, previous)| previous != &storage));
            accounts.push((id, storage));
        }
    }
    drop(hub);
    let mut hub = Hub::open(&root)?;
    for (id, storage) in accounts {
        assert!(hub.select_messaging(other, id).is_err());
        assert_eq!(hub.select_messaging(space, id)?.1, storage);
        hub.archive(space, id, true)?;
        assert!(hub.select_messaging(space, id).is_err());
    }
    drop(hub);
    std::fs::remove_dir_all(root)?;
    Ok(())
}
