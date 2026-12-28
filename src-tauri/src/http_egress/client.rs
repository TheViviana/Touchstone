use reqwest::Client;
use std::net::IpAddr;
use std::sync::OnceLock;
use std::time::Duration;

/// 回环目标（`127.0.0.1`、`::1`、`localhost`，大小写与端口/路径不敏感）永不走系统代理。
///
/// 系统代理例外列表常只写 `localhost` 而不含 `127.0.0.1`，会把本机模型/RAG 请求拦成代理错误；
/// 非回环目标保留系统代理行为，便于在需要代理的网络里访问远程模型端点（ADR 0028 修订）。
pub fn is_loopback_url(raw: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(raw) else {
        return false;
    };
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.trim_start_matches('[').trim_end_matches(']');
    host.eq_ignore_ascii_case("localhost")
        || host
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false)
}

/// 共享客户端：连接超时 10s，且不跟随重定向（ADR 0028）。
///
/// 3xx 原样交给上层做领域映射；跟随重定向会让上游把请求引到白名单以外的地址，
/// 绕开 `rag_endpoint` / `llm_endpoint` 的路径校验。
fn builder() -> reqwest::ClientBuilder {
    Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
}

/// 按实际请求 URL 选择客户端：回环目标用禁用代理的客户端，非回环目标沿用系统代理。
pub fn client_for(url: &str) -> &'static Client {
    if is_loopback_url(url) {
        static LOOPBACK: OnceLock<Client> = OnceLock::new();
        LOOPBACK.get_or_init(|| {
            builder()
                .no_proxy()
                .build()
                .unwrap_or_else(|_| Client::new())
        })
    } else {
        static DEFAULT: OnceLock<Client> = OnceLock::new();
        DEFAULT.get_or_init(|| builder().build().unwrap_or_else(|_| Client::new()))
    }
}
