use super::*;
use futures_util::future::pending;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread::{self, JoinHandle};

pub(super) fn block_on<F: Future>(future: F) -> F::Output {
    tauri::async_runtime::block_on(future)
}

fn read_request(stream: &mut TcpStream) -> String {
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .expect("设置读超时");
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 1024];
    loop {
        match stream.read(&mut buffer) {
            Ok(0) => break,
            Ok(size) => {
                bytes.extend_from_slice(&buffer[..size]);
                let text = String::from_utf8_lossy(&bytes).to_string();
                if let Some(index) = text.find("\r\n\r\n") {
                    let headers = &text[..index];
                    let content_length = headers
                        .lines()
                        .find_map(|line| {
                            let (name, value) = line.split_once(':')?;
                            if name.eq_ignore_ascii_case("content-length") {
                                value.trim().parse::<usize>().ok()
                            } else {
                                None
                            }
                        })
                        .unwrap_or(0);
                    if bytes.len() >= index + 4 + content_length {
                        break;
                    }
                } else if bytes.len() > 65536 {
                    break;
                }
            }
            Err(_) => break,
        }
    }
    String::from_utf8_lossy(&bytes).to_string()
}

fn serve_with<F>(handler: F) -> (String, JoinHandle<String>)
where
    F: FnOnce(TcpStream) + Send + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0").expect("绑定本地端口");
    let address = listener.local_addr().expect("读取本地地址");
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().expect("接受连接");
        let request = read_request(&mut stream);
        handler(stream);
        request
    });
    (format!("http://{address}"), handle)
}

pub(super) fn serve_raw(response: &'static [u8]) -> (String, JoinHandle<String>) {
    serve_with(move |mut stream| {
        let _ = stream.write_all(response);
        let _ = stream.flush();
    })
}

fn json_response(status: &str, body: &str) -> Vec<u8> {
    format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
    .into_bytes()
}

fn leaked_json_response(status: &str, body: &str) -> &'static [u8] {
    Box::leak(json_response(status, body).into_boxed_slice())
}

#[test]
fn request_id_validation_rejects_blank_long_and_symbols() {
    assert!(validate_request_id("req-1_A").is_ok());
    for invalid in ["", "has space", "a/b", &"a".repeat(65)] {
        let error = validate_request_id(invalid).unwrap_err();
        assert_eq!(error.code, "INVALID_INPUT");
    }
}

#[test]
fn cancel_after_register_aborts_run_and_cleans_table() {
    let state = EgressState::default();
    let registration = state.register("req-1").unwrap();
    assert!(state.cancel("req-1").unwrap());
    let result = block_on(run_cancellable(
        registration,
        pending::<Result<(), AppError>>(),
    ));
    assert_eq!(result.unwrap_err().code, "HTTP_ABORTED");
    state.finish("req-1");
    assert!(state.register("req-1").is_ok());
}

#[test]
fn cancel_before_register_is_remembered_as_tombstone() {
    let state = EgressState::default();
    assert!(!state.cancel("req-2").unwrap());
    assert_eq!(state.register("req-2").unwrap_err().code, "HTTP_ABORTED");
    let registration = state.register("req-2").unwrap();
    state.finish("req-2");
    drop(registration);
}

#[test]
fn late_cancel_tombstones_are_bounded() {
    let state = EgressState::default();
    for index in 0..(MAX_CANCEL_TOMBSTONES + 44) {
        assert!(!state.cancel(&format!("late-{index}")).unwrap());
    }
    {
        let cancelled = state.cancelled.lock().unwrap();
        assert_eq!(cancelled.ids.len(), MAX_CANCEL_TOMBSTONES);
        assert_eq!(cancelled.order.len(), MAX_CANCEL_TOMBSTONES);
        assert!(cancelled.ids.contains("late-299"));
        assert!(!cancelled.ids.contains("late-0"));
    }
    // 已登记并消费的墓碑同步移出队列。
    assert_eq!(state.register("late-299").unwrap_err().code, "HTTP_ABORTED");
    let cancelled = state.cancelled.lock().unwrap();
    assert!(!cancelled.ids.contains("late-299"));
    assert_eq!(cancelled.order.len(), MAX_CANCEL_TOMBSTONES - 1);
}

#[test]
fn duplicate_register_rejected_and_finish_frees_id() {
    let state = EgressState::default();
    let first = state.register("req-3").unwrap();
    assert_eq!(state.register("req-3").unwrap_err().code, "STATE_INVALID");
    state.finish("req-3");
    assert!(state.register("req-3").is_ok());
    drop(first);
}

#[test]
fn state_rejects_invalid_request_ids() {
    let state = EgressState::default();
    assert_eq!(state.register("bad id").unwrap_err().code, "INVALID_INPUT");
    assert_eq!(state.cancel("bad id").unwrap_err().code, "INVALID_INPUT");
}

#[test]
fn endpoint_validation_rejects_bad_bases_and_accepts_trailing_slash() {
    for base in [
        "ftp://127.0.0.1:8010",
        "http://127.0.0.1:8010?x=1",
        "http://127.0.0.1:8010#frag",
        "http://user:pass@127.0.0.1:8010",
        "http://127.0.0.1:8010/prefix",
        "not a url",
        "/relative",
    ] {
        let error = rag_endpoint(base, "/health").unwrap_err();
        assert_eq!(error.code, "HTTP_ENDPOINT_REJECTED", "{base}");
    }
    let url = rag_endpoint("http://127.0.0.1:8010/", "/health").unwrap();
    assert_eq!(url.as_str(), "http://127.0.0.1:8010/health");
    let secure = rag_endpoint("https://rag.example.com", "/docs").unwrap();
    assert_eq!(secure.scheme(), "https");
    assert_eq!(secure.path(), "/docs");
}

#[test]
fn rag_path_whitelist_and_methods_are_fixed() {
    for (path, method) in [
        ("/health", Method::GET),
        ("/docs", Method::GET),
        ("/search", Method::POST),
        ("/ask", Method::POST),
        ("/reload", Method::POST),
        ("/feedback", Method::POST),
    ] {
        assert_eq!(rag_method(path).unwrap(), method);
        assert!(rag_endpoint("http://127.0.0.1:8010", path).is_ok());
    }
    for path in [
        "/admin",
        "/health?x=1",
        "/health#frag",
        "/../health",
        "//evil",
        "health",
    ] {
        assert_eq!(
            rag_method(path).unwrap_err().code,
            "HTTP_PATH_REJECTED",
            "{path}"
        );
    }
    let bad = rag_endpoint("http://127.0.0.1:8010", "/../health").unwrap_err();
    assert_eq!(bad.code, "HTTP_PATH_REJECTED");
    let llm = llm_endpoint("http://127.0.0.1:8000").unwrap();
    assert_eq!(llm.as_str(), "http://127.0.0.1:8000/v1/chat/completions");
    let models = llm_models_endpoint("http://127.0.0.1:8000").unwrap();
    assert_eq!(models.as_str(), "http://127.0.0.1:8000/v1/models");
    let openrouter = llm_endpoint("https://openrouter.ai/api/v1").unwrap();
    assert_eq!(
        openrouter.as_str(),
        "https://openrouter.ai/api/v1/chat/completions"
    );
    let openrouter_models = llm_models_endpoint("https://openrouter.ai/api/v1/").unwrap();
    assert_eq!(
        openrouter_models.as_str(),
        "https://openrouter.ai/api/v1/models"
    );
    let gateway = llm_endpoint("https://gateway.example.com/openai").unwrap();
    assert_eq!(
        gateway.as_str(),
        "https://gateway.example.com/openai/v1/chat/completions"
    );
}

#[test]
fn translate_endpoint_builds_fixed_google_and_mymemory_urls() {
    let google = translate_endpoint(TranslateProvider::Google, "你好", "en").unwrap();
    assert_eq!(google.scheme(), "https");
    assert_eq!(google.host_str(), Some("translate.googleapis.com"));
    assert_eq!(google.path(), "/translate_a/single");
    let pairs: HashMap<String, String> = google
        .query_pairs()
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect();
    assert_eq!(pairs.get("q").map(String::as_str), Some("你好"));
    assert_eq!(pairs.get("tl").map(String::as_str), Some("en"));
    assert_eq!(pairs.get("client").map(String::as_str), Some("gtx"));
    assert_eq!(pairs.get("dt").map(String::as_str), Some("t"));

    let mymemory = translate_endpoint(TranslateProvider::MyMemory, "hello", "zh-CN").unwrap();
    assert_eq!(mymemory.host_str(), Some("api.mymemory.translated.net"));
    assert_eq!(mymemory.path(), "/get");
    let pairs: HashMap<String, String> = mymemory
        .query_pairs()
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect();
    assert_eq!(
        pairs.get("langpair").map(String::as_str),
        Some("Autodetect|zh-CN")
    );

    assert_eq!(
        TranslateProvider::parse("bing").unwrap_err().code,
        "HTTP_ENDPOINT_REJECTED"
    );
    assert_eq!(
        translate_endpoint(TranslateProvider::Google, "   ", "en")
            .unwrap_err()
            .code,
        "INVALID_INPUT"
    );
    assert_eq!(
        translate_endpoint(TranslateProvider::Google, &"字".repeat(2001), "en")
            .unwrap_err()
            .code,
        "HTTP_REQUEST_TOO_LARGE"
    );
    assert_eq!(
        translate_endpoint(TranslateProvider::Google, "hello", "en script")
            .unwrap_err()
            .code,
        "HTTP_ENDPOINT_REJECTED"
    );
    assert!(validate_lang_code("zh-CN").is_ok());
    assert!(validate_lang_code("").is_err());
    assert!(validate_lang_code("en!").is_err());
}

#[test]
fn body_validation_rejects_invalid_json_oversize_and_get_body() {
    let client = client();
    let base = "http://127.0.0.1:1";
    assert_eq!(
        block_on(rag_json(client, base, "/search", Some("not json")))
            .unwrap_err()
            .code,
        "HTTP_REQUEST_INVALID"
    );
    let oversize = format!("{{\"q\":\"{}\"}}", "a".repeat(MAX_REQUEST_BODY_BYTES));
    assert_eq!(
        block_on(rag_json(client, base, "/search", Some(&oversize)))
            .unwrap_err()
            .code,
        "HTTP_REQUEST_TOO_LARGE"
    );
    assert_eq!(
        block_on(rag_json(client, base, "/health", Some("{}")))
            .unwrap_err()
            .code,
        "HTTP_REQUEST_INVALID"
    );
    assert_eq!(
        block_on(llm_json(client, base, "not json", "sk-test"))
            .unwrap_err()
            .code,
        "HTTP_REQUEST_INVALID"
    );
}

#[test]
fn event_json_frames_carry_type_and_fields() {
    let headers: serde_json::Value =
        serde_json::from_str(&headers_event_json(200, "text/event-stream")).unwrap();
    assert_eq!(headers["type"], "headers");
    assert_eq!(headers["status"], 200);
    assert_eq!(headers["contentType"], "text/event-stream");
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(done_event_json()).unwrap()["type"],
        "done"
    );
    let error = AppError::new(ErrorCode::HttpTimeout, "请求超时");
    let frame: serde_json::Value = serde_json::from_str(&error_event_json(&error)).unwrap();
    assert_eq!(frame["type"], "error");
    assert_eq!(frame["code"], "HTTP_TIMEOUT");
    assert_eq!(frame["message"], "请求超时");
}

#[test]
fn rag_json_round_trips_get_and_post_and_preserves_headers() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"chunks":1}"#));
    let payload = block_on(rag_json(client(), &base, "/health", None)).unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("GET /health HTTP/1.1"), "{request}");
    assert_eq!(payload.status, 200);
    assert_eq!(payload.content_type, "application/json");
    assert_eq!(payload.body, r#"{"chunks":1}"#);

    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"hits":[]}"#));
    let payload = block_on(rag_json(
        client(),
        &base,
        "/search",
        Some(r#"{"query":"hi","topn":1}"#),
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("POST /search HTTP/1.1"), "{request}");
    assert!(
        request.contains("content-type: application/json"),
        "{request}"
    );
    assert!(request.contains(r#"{"query":"hi","topn":1}"#), "{request}");
    assert_eq!(payload.body, r#"{"hits":[]}"#);
}

#[test]
fn non_2xx_status_is_preserved_for_ts_error_mapping() {
    let (base, handle) = serve_raw(leaked_json_response(
        "401 Unauthorized",
        r#"{"error":"no"}"#,
    ));
    let payload = block_on(llm_json(
        client(),
        &base,
        r#"{"model":"default","messages":[],"stream":false}"#,
        "sk-test",
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(
        request.starts_with("POST /v1/chat/completions HTTP/1.1"),
        "{request}"
    );
    assert_eq!(payload.status, 401);
    assert_eq!(payload.body, r#"{"error":"no"}"#);
}

#[test]
fn llm_requests_carry_bearer_header_and_reject_blank_or_invalid_key() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"ok":true}"#));
    let payload = block_on(llm_json(
        client(),
        &base,
        r#"{"messages":[]}"#,
        "  sk-live  ",
    ))
    .unwrap();
    let request = handle.join().unwrap().to_lowercase();
    assert!(
        request.contains("authorization: bearer sk-live"),
        "{request}"
    );
    assert_eq!(payload.status, 200);

    for key in ["", "   ", "bad\r\nkey"] {
        let error = block_on(llm_json(client(), &base, "{}", key)).unwrap_err();
        assert_eq!(error.code, "LLM_AUTH_FAILED");
    }
}

#[test]
fn send_once_enforces_response_size_limit() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", "0123456789abcdef"));
    let request = rag_request(client(), &base, "/reload", None).unwrap();
    let error = block_on(send_once(request, Duration::from_secs(2), 4)).unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_RESPONSE_TOO_LARGE");
}

#[test]
fn send_once_times_out_when_server_stalls() {
    let (base, handle) = serve_with(|mut stream| {
        thread::sleep(Duration::from_millis(250));
        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}");
    });
    let request = rag_request(client(), &base, "/health", None).unwrap();
    let error = block_on(send_once(request, Duration::from_millis(50), 1024)).unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_TIMEOUT");
}

#[test]
fn stream_request_forwards_headers_and_raw_chunks() {
    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.write_all(b"data: one\n\n");
        let _ = stream.flush();
        thread::sleep(Duration::from_millis(10));
        let _ = stream.write_all(b"data: two\n\n");
        let _ = stream.flush();
    });
    let mut parts = Vec::new();
    block_on(rag_ask_stream(
        client(),
        &base,
        r#"{"query":"hi","stream":true}"#,
        |part| {
            parts.push(part);
            Ok(())
        },
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("POST /ask HTTP/1.1"), "{request}");
    assert_eq!(
        parts.first(),
        Some(&StreamPart::Headers {
            status: 200,
            content_type: "text/event-stream".to_string(),
        })
    );
    let body: String = parts
        .iter()
        .filter_map(|part| match part {
            StreamPart::Chunk(bytes) => Some(String::from_utf8_lossy(bytes).to_string()),
            StreamPart::Headers { .. } => None,
        })
        .collect();
    assert_eq!(body, "data: one\n\ndata: two\n\n");
}

#[test]
fn stream_request_rejects_oversize_and_propagates_emit_errors() {
    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n0123456789",
        );
    });
    let request = client().get(format!("{base}/stream"));
    let error = block_on(stream_request(request, Duration::from_secs(2), 4, |_| {
        Ok(())
    }))
    .unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_RESPONSE_TOO_LARGE");

    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\nchunk",
        );
    });
    let request = client().get(format!("{base}/stream"));
    let error = block_on(stream_request(
        request,
        Duration::from_secs(2),
        1024,
        |part| match part {
            StreamPart::Chunk(_) => Err(AppError::new(ErrorCode::HttpChannelFailed, "通道断开")),
            StreamPart::Headers { .. } => Ok(()),
        },
    ))
    .unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_CHANNEL_FAILED");
}

#[test]
fn stream_request_times_out_when_chunks_stall() {
    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\nfirst",
        );
        let _ = stream.flush();
        thread::sleep(Duration::from_millis(250));
    });
    let request = client().get(format!("{base}/stream"));
    let error = block_on(stream_request(
        request,
        Duration::from_millis(50),
        1024,
        |_| Ok(()),
    ))
    .unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_TIMEOUT");
}

#[test]
fn run_cancellable_returns_value_and_aborts_inflight_stream() {
    let state = EgressState::default();
    let registration = state.register("req-4").unwrap();
    let value = block_on(run_cancellable(registration, async {
        Ok::<_, AppError>(7)
    }))
    .unwrap();
    state.finish("req-4");
    assert_eq!(value, 7);

    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.flush();
        thread::sleep(Duration::from_millis(300));
    });
    // 取消由独立线程在请求挂起时触发，验证 Abortable 真的会打断在途流。
    let task_state = Arc::new(EgressState::default());
    let registration = task_state.register("req-5").unwrap();
    let canceller_state = Arc::clone(&task_state);
    let canceller = thread::spawn(move || {
        thread::sleep(Duration::from_millis(50));
        canceller_state.cancel("req-5").unwrap();
    });
    let future = async move {
        let request = client().get(format!("{base}/stream"));
        stream_request(request, Duration::from_secs(2), 1024, |_| Ok(())).await
    };
    let error = block_on(run_cancellable(registration, future)).unwrap_err();
    canceller.join().unwrap();
    task_state.finish("req-5");
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_ABORTED");
}

#[path = "tests/extra.rs"]
mod extra;
mod media;
mod stt;

#[test]
fn llm_models_requests_get_with_bearer_and_maps_non_2xx() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"data":[{"id":"m1"}]}"#));
    let payload = block_on(llm_models_json(client(), &base, "sk-live")).unwrap();
    let request = handle.join().unwrap().to_lowercase();
    assert!(request.starts_with("get /v1/models http/1.1"), "{request}");
    assert!(
        request.contains("authorization: bearer sk-live"),
        "{request}"
    );
    assert_eq!(payload.status, 200);

    let (base, handle) = serve_raw(leaked_json_response("401 Unauthorized", "{}"));
    let payload = block_on(llm_models_json(client(), &base, "sk-live")).unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 401);

    assert_eq!(
        block_on(llm_models_json(client(), "http://127.0.0.1:1", "  "))
            .unwrap_err()
            .code,
        "LLM_AUTH_FAILED"
    );
}
#[test]
fn run_llm_models_executes_through_cancellable_entry() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"data":[]}"#));
    let state = EgressState::default();
    let payload = block_on(run_llm_models(&state, "req-models", &base, "sk-test")).unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 200);
    // 请求结束后登记被清理，可再次复用同一 ID。
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"data":[]}"#));
    let again = block_on(run_llm_models(&state, "req-models", &base, "sk-test")).unwrap();
    handle.join().unwrap();
    assert_eq!(again.status, 200);
}
