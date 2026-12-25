use reqwest::Client;
use std::sync::OnceLock;
use std::time::Duration;

/// 共享 HTTP 客户端：连接超时 10s，且不跟随重定向（ADR 0028）。
///
/// 3xx 原样交给上层做领域映射；跟随重定向会让上游把请求引到白名单以外的地址，
/// 绕开 `rag_endpoint` / `llm_endpoint` 的路径校验。
pub fn client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}
