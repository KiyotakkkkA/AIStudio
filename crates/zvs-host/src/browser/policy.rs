use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;
use url::{Host, Url};
use zvs_contract::validate::js_trim;

pub const BROWSER_PARTITION: &str = "persist:browser-work";
pub const PROFILE_DIR: [&str; 2] = ["browser", "work"];
pub const CHROME_HEIGHT: f64 = 148.0;
pub const DEVTOOLS_SHARE: f64 = 0.45;
pub const AGENT_PANEL_WIDTH: f64 = 344.0;
pub const APPROVAL_HEIGHT: f64 = 76.0;
pub const TAB_LIMIT: usize = 30;
pub const SEARCH_URL: &str = "https://www.google.com/search";
pub const ONLY_WEB_ADDRESSES: &str = "Only HTTP and HTTPS addresses are allowed";
pub const NAVIGATION_BLOCKED: &str = "Переход заблокирован: разрешены только адреса HTTP и HTTPS";

static SCHEME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^[a-z][a-z\d+.-]*:").expect("a static pattern"));
static HOST_WITH_PORT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[\w.-]+:\d+(?:/|$)").expect("a static pattern"));

static SCHEME_WITH_SLASHES: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^[a-z][a-z\d+.-]*://").expect("a static pattern"));
static LOCAL_SCHEME: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:about|blob|chrome|data|edge|file|javascript|mailto|view-source):")
        .expect("a static pattern")
});

pub fn profile_dir(profiles_dir: &Path) -> PathBuf {
    PROFILE_DIR
        .iter()
        .fold(profiles_dir.to_path_buf(), |path, part| path.join(part))
}

pub fn devtools_height(content: f64) -> f64 {
    (content.max(0.0) * DEVTOOLS_SHARE).round()
}

fn parse_web(value: &str) -> Option<Url> {
    let url = Url::parse(value).ok()?;
    let web = matches!(url.scheme(), "http" | "https")
        && url.username().is_empty()
        && url.password().is_none();
    web.then_some(url)
}

pub fn is_web_url(value: &str) -> bool {
    parse_web(value).is_some()
}

pub fn navigation_url(input: &str) -> Result<String, &'static str> {
    let text = js_trim(input);
    let candidate = if SCHEME.is_match(text) && !HOST_WITH_PORT.is_match(text) {
        text.to_owned()
    } else {
        format!("https://{text}")
    };
    parse_web(&candidate)
        .map(String::from)
        .ok_or(ONLY_WEB_ADDRESSES)
}

fn typed_host(text: &str) -> &str {
    let end = text.find(['/', '?', '#']).unwrap_or(text.len());
    &text[..end]
}

fn typed_address(text: &str) -> Option<String> {
    let host = typed_host(text);
    if host.is_empty() || host.contains(char::is_whitespace) || host.contains('@') {
        return None;
    }
    let url = parse_web(&format!("https://{text}"))?;
    let secure = match url.host()? {
        Host::Ipv4(address) => {
            let name = host.split(':').next().unwrap_or_default();
            if name.split('.').count() != 4 {
                return None;
            }
            !address.is_loopback()
        }
        Host::Ipv6(address) => !address.is_loopback(),
        Host::Domain(name) if name == "localhost" || name.ends_with(".localhost") => false,
        Host::Domain(name) => {
            if !name.trim_end_matches('.').contains('.') && url.port().is_none() {
                return None;
            }
            true
        }
    };
    if secure {
        Some(url.into())
    } else {
        parse_web(&format!("http://{text}")).map(String::from)
    }
}

pub fn address_url(input: &str) -> Result<String, &'static str> {
    let text = js_trim(input);
    let host = typed_host(text);
    let credentials = host
        .find('@')
        .is_some_and(|at| host[..at].contains(':') && !host.contains(char::is_whitespace));
    if text.is_empty()
        || credentials
        || SCHEME_WITH_SLASHES.is_match(text)
        || LOCAL_SCHEME.is_match(text)
    {
        return navigation_url(text);
    }
    if let Some(url) = typed_address(text) {
        return Ok(url);
    }
    Url::parse_with_params(SEARCH_URL, [("q", text)])
        .map(String::from)
        .map_err(|_| ONLY_WEB_ADDRESSES)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_sites_are_normalised_and_local_http_addresses_kept() {
        assert_eq!(
            navigation_url(" example.com/path "),
            Ok("https://example.com/path".to_owned())
        );
        assert_eq!(
            navigation_url("http://localhost:8123/a"),
            Ok("http://localhost:8123/a".to_owned())
        );
        assert_eq!(
            navigation_url("localhost:8123/a"),
            Ok("https://localhost:8123/a".to_owned())
        );
        assert_eq!(
            navigation_url("HTTPS://Example.COM"),
            Ok("https://example.com/".to_owned())
        );
    }

    #[test]
    fn non_web_addresses_are_rejected() {
        for url in [
            "file:///etc/passwd",
            "file:///C:/",
            "javascript:alert(1)",
            "data:text/html,test",
            "about:blank",
            "ftp://example.com",
            "https://user:password@example.com",
            "https://user@example.com",
            "not a url",
            "",
        ] {
            assert!(!is_web_url(url), "{url}");
            assert_eq!(navigation_url(url), Err(ONLY_WEB_ADDRESSES), "{url}");
        }
    }

    #[test]
    fn the_address_bar_opens_addresses_and_searches_for_the_rest() {
        for (typed, opened) in [
            (" example.com/a b ", "https://example.com/a%20b"),
            ("example.com:8443", "https://example.com:8443/"),
            ("http://example.com", "http://example.com/"),
            ("intranet:8080/x", "https://intranet:8080/x"),
            ("localhost:5183", "http://localhost:5183/"),
            ("127.0.0.1:80/a", "http://127.0.0.1/a"),
            ("192.168.0.1", "https://192.168.0.1/"),
            ("[::1]:9000", "http://[::1]:9000/"),
            ("пример.рф", "https://xn--e1afmkfd.xn--p1ai/"),
            (
                "погода",
                "https://www.google.com/search?q=%D0%BF%D0%BE%D0%B3%D0%BE%D0%B4%D0%B0",
            ),
            (
                "rust: a & b",
                "https://www.google.com/search?q=rust%3A+a+%26+b",
            ),
            (
                "what is example.com",
                "https://www.google.com/search?q=what+is+example.com",
            ),
            ("3.14", "https://www.google.com/search?q=3.14"),
            (
                "me@example.com",
                "https://www.google.com/search?q=me%40example.com",
            ),
        ] {
            assert_eq!(address_url(typed), Ok(opened.to_owned()), "{typed}");
        }
    }

    #[test]
    fn the_address_bar_never_searches_for_blocked_addresses_or_credentials() {
        for typed in [
            "",
            "  ",
            "file:///C:/",
            "javascript:alert(1)",
            "data:text/html,<b>x y</b>",
            "about:blank",
            "ftp://example.com",
            "https://user:password@example.com",
            "user:password@example.com",
        ] {
            assert_eq!(address_url(typed), Err(ONLY_WEB_ADDRESSES), "{typed}");
        }
    }

    #[test]
    fn web_urls_are_http_or_https_without_credentials() {
        assert!(is_web_url("https://example.com/"));
        assert!(is_web_url("http://127.0.0.1:8080/a?b#c"));
        assert!(!is_web_url("example.com"));
    }

    #[test]
    fn devtools_take_a_rounded_share_of_the_content_area() {
        assert_eq!(devtools_height(700.0), 315.0);
        assert_eq!(devtools_height(101.0), 45.0);
        assert_eq!(devtools_height(-5.0), 0.0);
    }

    #[test]
    fn the_profile_lives_under_browser_work() {
        let dir = profile_dir(Path::new("profiles"));
        assert_eq!(dir, Path::new("profiles").join("browser").join("work"));
    }
}
