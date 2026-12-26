//! 内置 RAG（ADR 0045）专用的 LLM 嵌入/重排出口：与 http_egress 共用鉴权、超时与体积上限。
use super::*;

pub const LLM_EMBED_PATH: &str = "/v1/embeddings";
pub const LLM_RERANK_PATH: &str = "/v1/rerank";

pub fn llm_embed_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, LLM_EMBED_PATH)
}
pub fn llm_rerank_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, LLM_RERANK_PATH)
}
/// LLM 端点（chat/embeddings/rerank）共用：固定路径由调用方传入，凭据只从 Rust 侧取。
pub(super) fn llm_post_request(
    client: &Client,
    url: Url,
    body: &str,
    api_key: &str,
) -> Result<RequestBuilder, AppError> {
    validate_json_body(Some(body))?;
    let authorization = auth_header(api_key)?;
    Ok(client
        .post(url)
        .header(CONTENT_TYPE, "application/json")
        .header(AUTHORIZATION, authorization)
        .body(body.to_string()))
}

pub async fn llm_embed_json(
    client: &Client,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let request = llm_post_request(client, llm_embed_endpoint(base)?, body, api_key)?;
    send_once(request, LLM_TIMEOUT, MAX_JSON_BYTES).await
}

pub async fn llm_rerank_json(
    client: &Client,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let request = llm_post_request(client, llm_rerank_endpoint(base)?, body, api_key)?;
    send_once(request, LLM_TIMEOUT, MAX_JSON_BYTES).await
}

pub async fn run_llm_embed(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, llm_embed_json(client(), base, body, api_key)).await;
    state.finish(request_id);
    result
}

pub async fn run_llm_rerank(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result =
        run_cancellable(registration, llm_rerank_json(client(), base, body, api_key)).await;
    state.finish(request_id);
    result
}

pub(super) fn log_http_outcome(
    service: &str,
    started: Instant,
    result: &Result<HttpResponsePayload, AppError>,
) {
    let elapsed = started.elapsed().as_millis();
    match result {
        Ok(payload) if payload.status >= 400 => {
            let status = payload.status;
            log::warn!("http_non_2xx {service} status={status} {elapsed}ms");
        }
        Ok(_) => {}
        Err(error) => {
            let code = error.code.as_str();
            log::warn!("http_failed {service} {code} {elapsed}ms");
        }
    }
}
