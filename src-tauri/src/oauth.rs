use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B, Engine};
use orvian_core::Result;
use rand::{rngs::OsRng, RngCore};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::path::Path;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    time::{timeout, Duration},
};
use url::Url;
use uuid::Uuid;
const ISSUER: &str = "https://auth.openai.com";
const RESOURCE: &str = "https://api.openai.com/v1";
fn random() -> String {
    let mut buf = [0; 32];
    OsRng.fill_bytes(&mut buf);
    B.encode(buf)
}
fn host(root: &Path) -> Result<String> {
    let f = root.join("orvian-host-id");
    if !f.exists() {
        use std::io::Write;
        std::fs::File::create_new(&f)?.write_all(Uuid::new_v4().to_string().as_bytes())?;
    }
    Ok(Uuid::parse_str(&std::fs::read_to_string(f)?)?
        .urn()
        .to_string())
}
fn callback(
    request: &str,
    addr: &str,
    state: &str,
    prior: Option<&str>,
) -> Option<(String, String)> {
    let mut lines = request.lines();
    let path = lines
        .next()?
        .strip_prefix("GET /auth/callback?")?
        .strip_suffix(" HTTP/1.1")?;
    if !lines.any(|h| h.eq_ignore_ascii_case(&format!("Host: {addr}"))) {
        return None;
    }
    let mut map = std::collections::HashMap::new();
    for (k, v) in url::form_urlencoded::parse(path.as_bytes()) {
        if map.insert(k, v).is_some() {
            return None;
        }
    }
    if map.get("state")? != state {
        return None;
    }
    if map.contains_key("error") {
        return Some((String::new(), String::new()));
    }
    let client = map.get("client_id").map(|v| v.as_ref()).or(prior)?;
    if prior.is_some_and(|id| id != client)
        || client.is_empty()
        || client == "dynamic_agent_client"
        || client.len() > 256
    {
        return None;
    }
    Some((map.get("code")?.to_string(), client.into()))
}
fn claims(v: &Value, client: &str, nonce: &str, now: i64) -> Result<(String, i64)> {
    let sub = v["sub"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .ok_or("Missing subject")?;
    let exp = v["exp"]
        .as_i64()
        .and_then(|v| v.checked_mul(1000))
        .ok_or("Missing expiry")?;
    if v["iss"] != ISSUER {
        return Err("Issuer mismatch".into());
    }
    let aud = &v["aud"];
    if !(aud == client
        || aud.as_array().is_some_and(|values| {
            values.iter().any(|a| a == client) && (values.len() == 1 || v["azp"] == client)
        }))
        || (!v["azp"].is_null() && v["azp"] != client)
    {
        return Err("Audience mismatch".into());
    }
    if v["nonce"] != nonce {
        return Err("Nonce mismatch".into());
    }
    if exp <= now
        || v["iat"].as_i64().is_none_or(|t| t > now / 1000 + 60)
        || v["nbf"].as_i64().is_some_and(|t| t > now / 1000)
    {
        return Err("Check Windows clock".into());
    }
    Ok((B.encode(Sha256::digest(sub.as_bytes())), exp))
}
async fn exchange(
    code: &str,
    client: &str,
    uri: &str,
    verifier: &str,
    nonce: &str,
) -> Result<(String, i64, Option<Vec<u8>>)> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let http = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()?;
    let body = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("grant_type", "authorization_code"),
            ("code", code),
            ("client_id", client),
            ("code_verifier", verifier),
            ("redirect_uri", uri),
            ("resource", RESOURCE),
        ])
        .finish();
    let response = http
        .post(format!("{ISSUER}/api/accounts/oauth/token"))
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|_| "Token network error")?;
    let status = response.status();
    let mut tokens: Value = response
        .json()
        .await
        .map_err(|_| "Token response unreadable")?;
    if !status.is_success() {
        return Err(match tokens["error"].as_str() {
            Some("invalid_grant") => "Grant rejected",
            Some("invalid_client") => "Client rejected",
            Some("invalid_scope") => "Scope rejected",
            _ => "Token exchange rejected",
        }
        .into());
    }

    let jwt = tokens["id_token"].as_str().ok_or("No identity")?;
    let (signed, sig) = jwt.rsplit_once('.').ok_or("Invalid token")?;
    let (header, payload) = signed.split_once('.').ok_or("Invalid token")?;
    let h: Value = serde_json::from_slice(&B.decode(header)?)?;
    if h["alg"] != "RS256" || !h["kid"].is_string() || !h["crit"].is_null() {
        return Err("Unexpected signing algorithm".into());
    }
    let jwks: Value = http
        .get(format!("{ISSUER}/.well-known/jwks.json"))
        .send()
        .await
        .map_err(|_| "Signing keys unavailable")?
        .error_for_status()
        .map_err(|_| "Signing keys unavailable")?
        .json()
        .await
        .map_err(|_| "Signing keys unavailable")?;
    let k = jwks["keys"]
        .as_array()
        .ok_or("No keys")?
        .iter()
        .find(|k| {
            k["kid"] == h["kid"] && k["kty"] == "RSA" && (k["use"].is_null() || k["use"] == "sig")
        })
        .ok_or("Unknown signer")?;
    let key = ring::signature::RsaPublicKeyComponents {
        n: B.decode(k["n"].as_str().ok_or("No key")?)?,
        e: B.decode(k["e"].as_str().ok_or("No exponent")?)?,
    };
    key.verify(
        &ring::signature::RSA_PKCS1_2048_8192_SHA256,
        signed.as_bytes(),
        &B.decode(sig)?,
    )
    .map_err(|_| "Invalid signature")?;
    let (subject, exp) = claims(
        &serde_json::from_slice(&B.decode(payload)?)?,
        client,
        nonce,
        super::desktop04::now(),
    )?;
    if !plan_allowed(&tokens) {
        return Ok((subject, exp, None));
    }
    stamp(&mut tokens);
    let secret = protect(
        serde_json::to_vec(&serde_json::json!([subject, client, tokens]))?,
        true,
    )?;
    Ok((subject, exp, Some(secret)))
}
pub async fn authorize(
    root: &Path,
    prior: Option<&str>,
    retry: &mut Option<String>,
    identity_only: bool,
    abort: &std::sync::atomic::AtomicBool,
) -> Result<(String, String, i64, Option<Vec<u8>>)> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr = listener.local_addr()?.to_string();
    let uri = format!("http://{addr}/auth/callback");
    let state = random();
    let nonce = random();
    let verifier = random();
    let mut url = Url::parse(&format!("{ISSUER}/api/accounts/authorize"))?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", prior.unwrap_or("dynamic_agent_client")),
        ("ext_agent_host_id", &host(root)?),
        ("response_type", "code"),
        ("redirect_uri", &uri),
        (
            "scope",
            if identity_only {
                "openid profile email"
            } else {
                "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
            },
        ),
        ("resource", RESOURCE),
        ("state", &state),
        ("nonce", &nonce),
        ("code_challenge_method", "S256"),
        (
            "code_challenge",
            &B.encode(Sha256::digest(verifier.as_bytes())),
        ),
    ]);
    if prior.is_none() {
        url.query_pairs_mut()
            .append_pair("agent_name_hint", "Orvian");
    }
    super::desktop04::chrome(url.as_str())?;
    loop {
        if abort.load(std::sync::atomic::Ordering::SeqCst) {
            return Err("Cancelled".into());
        }
        let (mut socket, _) = match timeout(Duration::from_millis(250), listener.accept()).await {
            Ok(v) => v?,
            Err(_) => continue,
        };
        let mut buf = [0; 16384];
        let mut n = 0;
        let read = async {
            while n < buf.len() {
                let m = socket.read(&mut buf[n..]).await?;
                if m == 0 {
                    break;
                }
                n += m;
                if buf[..n].windows(4).any(|b| b == b"\r\n\r\n") {
                    break;
                }
            }
            Ok::<_, std::io::Error>(())
        };
        if !matches!(timeout(Duration::from_secs(3), read).await, Ok(Ok(()))) {
            continue;
        }
        let Some((code, client)) = callback(
            std::str::from_utf8(&buf[..n]).unwrap_or(""),
            &addr,
            &state,
            prior,
        ) else {
            continue;
        };
        let _=socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\nReturn to Orvian to see your sign-in result.").await;
        drop(socket);

        if code.is_empty() {
            return Err("Denied".into());
        }
        let (subject, exp, secret) = match exchange(&code, &client, &uri, &verifier, &nonce).await {
            Ok(v) => v,
            Err(e) if e.to_string() == "Grant rejected" => {
                *retry = Some(client);
                return Err(e);
            }
            Err(e) => return Err(e),
        };
        return Ok((subject, client, exp, secret));
    }
}
#[test]
fn reject_wrong_callback_and_claims() {
    let req =
        "GET /auth/callback?state=s&code=c&client_id=x HTTP/1.1\r\nHost: 127.0.0.1:1000\r\n\r\n";
    let addr = "127.0.0.1:1000";
    assert!(callback(req, addr, "s", None).is_some());
    assert!(callback(req, addr, "z", None).is_none());
    assert!(callback(req, addr, "s", Some("y")).is_none());
    assert!(callback(req, "localhost", "s", None).is_none());
    let data = serde_json::json!({"iss":ISSUER,"sub":"a","aud":"x","nonce":"n","exp":200,"iat":1});
    assert!(claims(&data, "x", "n", 10000).is_ok());
    assert!(claims(&data, "x", "z", 10000).is_err());
    assert!(claims(&data, "x", "n", 200000).is_err());
    assert!(claims(&data, "y", "n", 10000).is_err());
}

fn protect(mut data: Vec<u8>, seal: bool) -> Result<Vec<u8>> {
    #[repr(C)]
    struct Blob {
        n: u32,
        p: *mut u8,
    }
    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            a: &Blob,
            b: *const u16,
            c: usize,
            d: usize,
            e: usize,
            f: u32,
            g: &mut Blob,
        ) -> i32;
        fn CryptUnprotectData(
            a: &Blob,
            b: usize,
            c: usize,
            d: usize,
            e: usize,
            f: u32,
            g: &mut Blob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(p: *mut u8) -> usize;
    }
    let a = Blob {
        n: data.len().try_into()?,
        p: data.as_mut_ptr(),
    };
    let mut g = Blob {
        n: 0,
        p: std::ptr::null_mut(),
    };
    // DPAPI owns the output allocation until LocalFree. No UI or machine-wide key.
    unsafe {
        let ok = if seal {
            CryptProtectData(&a, std::ptr::null(), 0, 0, 0, 1, &mut g)
        } else {
            CryptUnprotectData(&a, 0, 0, 0, 0, 1, &mut g)
        };
        if ok == 0 || g.p.is_null() {
            return Err("Reconnect".into());
        }
        let out = std::slice::from_raw_parts(g.p, g.n as usize).to_vec();
        LocalFree(g.p);
        Ok(out)
    }
}
#[derive(serde::Deserialize, serde::Serialize)]
pub struct Message {
    role: String,
    content: String,
}
fn status(r: reqwest::Response) -> Result<reqwest::Response> {
    match r.status().as_u16() {
        200 => Ok(r),
        401 => Err("Reconnect".into()),
        403 => Err("Plan".into()),
        429 => Err("Limit".into()),
        _ => Err("Service error".into()),
    }
}
pub async fn chat(
    (subject, client, secret): (String, String, Vec<u8>),
    messages: Vec<Message>,
) -> Result<String> {
    let (sub, c, v): (String, String, Value) = serde_json::from_slice(&protect(secret, false)?)?;
    if sub != subject || c != client {
        return Err("Reconnect".into());
    }
    if !plan_allowed(&v) {
        return Err("Plan".into());
    }
    if messages.len() % 2 == 0
        || messages.len() > 41
        || messages.iter().enumerate().any(|(i, m)| {
            m.role != if i % 2 == 0 { "user" } else { "assistant" } || m.content.len() > 100000
        })
    {
        return Err("Bad input".into());
    }
    let token = v["access_token"].as_str().ok_or("Reconnect")?;
    let _ = rustls::crypto::ring::default_provider().install_default();
    let http = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(150))
        .build()?;
    let models: Value = status(
        http.get(format!("{RESOURCE}/models"))
            .bearer_auth(token)
            .send()
            .await?,
    )?
    .json()
    .await?;
    let model = models["models"]
        .as_array()
        .and_then(|ms| ms.iter().find(|m| m["visibility"] == "list"))
        .and_then(|m| m["slug"].as_str())
        .ok_or("No model")?;
    let mut r=status(http.post(format!("{RESOURCE}/responses")).bearer_auth(token).json(&serde_json::json!({"model":model,"instructions":"You are a helpful assistant. Respond in the user's language.","input":messages,"store":false,"stream":true})).send().await?)?;
    let mut buf = Vec::new();
    let mut answer = String::new();
    while let Some(chunk) = r.chunk().await? {
        buf.extend_from_slice(&chunk);
        if buf.len() > 8000000 || answer.len() > 100000 {
            return Err("Too long".into());
        }
        while let Some(n) = buf.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buf.drain(..=n).collect();
            if let Some(raw) = line.strip_prefix(b"data:") {
                let event: Value = serde_json::from_slice(raw)?;
                match event["type"].as_str() {
                    Some("response.output_text.delta") => {
                        answer.push_str(event["delta"].as_str().ok_or("Bad stream")?)
                    }
                    Some("response.completed") if !answer.is_empty() => return Ok(answer),
                    Some("response.failed" | "response.incomplete" | "error") => {
                        return Err("Failed".into())
                    }
                    _ => {}
                }
            }
        }
    }
    Err("Incomplete".into())
}
#[test]
fn vault_round_trip() {
    let v = b"test".to_vec();
    let mut b = protect(v.clone(), true).unwrap();
    assert_ne!(b, v);
    assert_eq!(protect(b.clone(), false).unwrap(), v);
    b[3] ^= 1;
    assert!(protect(b, false).is_err());
}

#[test]
fn audience_validation() {
    let mut data = serde_json::json!({"iss":ISSUER,"sub":"A","aud":["client","extra"],"nonce":"n","exp":200,"iat":1});
    assert!(claims(&data, "client", "n", 10000).is_err());
    data["azp"] = "client".into();
    assert!(claims(&data, "client", "n", 10000).is_ok());
    data["azp"] = "other".into();
    assert!(claims(&data, "client", "n", 10000).is_err());
    data["aud"] = serde_json::json!(["other"]);
    data["azp"] = "client".into();
    assert!(claims(&data, "client", "n", 10000).is_err());
}

#[test]
fn fresh_callback_keeps_issued_client_and_rejects_replay() {
    let addr = "127.0.0.1:1455";
    let request =
        |query: &str| format!("GET /auth/callback?{query} HTTP/1.1\r\nHost: {addr}\r\n\r\n");
    let old = request("state=first&code=old&client_id=issued");
    let (_, client) = callback(&old, addr, "first", None).unwrap();
    let prior = Some(client.as_str());
    assert!(callback(&old, addr, "second", prior).is_none());
    assert!(callback(
        &request("state=second&code=fresh&client_id=wrong"),
        addr,
        "second",
        prior
    )
    .is_none());
    assert!(callback(
        &request("state=second&state=first&code=fresh"),
        addr,
        "second",
        prior
    )
    .is_none());
    assert_eq!(
        callback(&request("state=second&code=fresh"), addr, "second", prior),
        Some(("fresh".into(), "issued".into()))
    );
}

fn plan_allowed(tokens: &Value) -> bool {
    tokens["access_token"]
        .as_str()
        .is_some_and(|v| !v.is_empty())
        && tokens["scope"].as_str().is_some_and(|s| {
            s.split_whitespace()
                .any(|part| part == "chatgpt.tokens.use.direct")
        })
}
fn stamp(tokens: &mut Value) {
    let seconds = tokens["expires_in"]
        .as_i64()
        .unwrap_or(0)
        .clamp(0, 31536000);
    tokens["orvian_until"] = (super::desktop04::now() + seconds * 1000).into()
}
pub async fn renew(subject: &str, client: &str, secret: &[u8]) -> Result<Option<Vec<u8>>> {
    let (sub, c, mut old): (String, String, Value) =
        serde_json::from_slice(&protect(secret.to_vec(), false)?)?;
    if sub != subject || c != client {
        return Err("Reconnect".into());
    }
    if !plan_allowed(&old) {
        return Err("Plan".into());
    }
    if old["orvian_until"].as_i64().unwrap_or(0) > super::desktop04::now() + 60000 {
        return Ok(None);
    }
    let Some(refresh) = old["refresh_token"].as_str() else {
        return Ok(None);
    };
    let body = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("grant_type", "refresh_token"),
            ("client_id", client),
            ("refresh_token", refresh),
            ("resource", RESOURCE),
        ])
        .finish();
    let _ = rustls::crypto::ring::default_provider().install_default();
    let response = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()?
        .post(format!("{ISSUER}/api/accounts/oauth/token"))
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await?;
    let ok = response.status().is_success();
    let fresh: Value = response.json().await?;
    if !ok {
        return Err(match fresh["error"].as_str() {
            Some(
                "invalid_grant"
                | "invalid_refresh_token"
                | "token_expired"
                | "refresh_token_expired"
                | "refresh_token_invalidated"
                | "refresh_token_reused",
            ) => "Reconnect",
            _ => "Temporary",
        }
        .into());
    }
    if !fresh["access_token"].is_string() {
        return Err("Reconnect".into());
    }
    for k in ["access_token", "refresh_token", "expires_in", "scope"] {
        if let Some(value) = fresh.get(k) {
            old[k] = value.clone()
        }
    }
    stamp(&mut old);
    Ok(Some(protect(
        serde_json::to_vec(&serde_json::json!([subject, client, old]))?,
        true,
    )?))
}
#[test]
fn permission_is_exact() {
    let mut data =
        serde_json::json!({"access_token":"test","scope":"openid chatgpt.tokens.use.direct.extra"});
    assert!(!plan_allowed(&data));
    data["scope"] = "openid chatgpt.tokens.use.direct".into();
    assert!(plan_allowed(&data));
    data["access_token"] = Value::Null;
    assert!(!plan_allowed(&data));
}
