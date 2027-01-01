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
    if v["iss"] != ISSUER
        || v["aud"] != client
        || v["nonce"] != nonce
        || exp <= now
        || v["iat"].as_i64().is_none_or(|t| t > now / 1000 + 60)
        || v["nbf"].as_i64().is_some_and(|t| t > now / 1000)
    {
        return Err("Invalid identity".into());
    }
    Ok((B.encode(Sha256::digest(sub.as_bytes())), exp))
}
async fn exchange(
    code: &str,
    client: &str,
    uri: &str,
    verifier: &str,
    nonce: &str,
) -> Result<(String, i64)> {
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
    let tokens: Value = http
        .post(format!("{ISSUER}/api/accounts/oauth/token"))
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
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
        .await?
        .error_for_status()?
        .json()
        .await?;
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
    claims(
        &serde_json::from_slice(&B.decode(payload)?)?,
        client,
        nonce,
        super::desktop04::now(),
    )
}
pub async fn authorize(root: &Path, prior: Option<&str>) -> Result<(String, String, i64)> {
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
        ("scope", "openid profile email"),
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
        let (mut socket, _) = listener.accept().await?;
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
        drop(listener);
        if code.is_empty() {
            return Err("Denied".into());
        }
        let (subject, exp) = exchange(&code, &client, &uri, &verifier, &nonce).await?;
        return Ok((subject, client, exp));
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
