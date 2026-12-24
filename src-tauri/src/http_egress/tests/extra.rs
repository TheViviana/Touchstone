use super::super::*;
use super::{block_on, leaked_json_response, serve_raw, serve_with};
use std::io::Write;
use std::net::TcpListener;
use std::thread;
use std::time::Duration;

#[test]
fn translate_provider_parse_accepts_known_and_wrapper_maps_errors() {
    assert_eq!(
        TranslateProvider::parse("google").unwrap(),
        TranslateProvider::Google
    );
    assert_eq!(
        TranslateProvider::parse("mymemory").unwrap(),
        TranslateProvider::MyMemory
    );
    let state = EgressState::default();
    assert_eq!(
        block_on(run_translate(&state, "tr-1", "bing", "hi", "en"))
            .unwrap_err()
            .code,
        "HTTP_ENDPOINT_REJECTED"
    );
    assert_eq!(
        block_on(run_translate(&state, "tr-2", "google", "  ", "en"))
            .unwrap_err()
            .code,
        "STATE_INVALID"
    );
    assert_eq!(
        block_on(translate_json(
            client(),
            TranslateProvider::Google,
            "",
            "en"
        ))
        .unwrap_err()
        .code,
        "STATE_INVALID"
    );
}

#[test]
fn internal_endpoint_builder_rejects_unsafe_paths() {
    for bad in [
        "health",
        "/health?x=1",
        "/health#frag",
        "/../health",
        "//evil",
    ] {
        let error = endpoint_with_path("http://127.0.0.1:1", bad).unwrap_err();
        assert_eq!(error.code, "HTTP_PATH_REJECTED", "{bad}");
    }
}

#[test]
fn run_rag_json_registers_runs_and_cleans_up_state() {
    let state = EgressState::default();
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"ok":true}"#));
    let payload = block_on(run_rag_json(&state, "cmd-1", &base, "/health", None)).unwrap();
    handle.join().unwrap();
    assert_eq!(payload.body, r#"{"ok":true}"#);
    assert!(!state.pending.lock().unwrap().contains_key("cmd-1"));

    let error = block_on(run_rag_json(&state, "cmd-2", &base, "/nope", None)).unwrap_err();
    assert_eq!(error.code, "HTTP_PATH_REJECTED");
    assert!(!state.pending.lock().unwrap().contains_key("cmd-2"));

    assert!(!state.cancel("cmd-3").unwrap());
    let aborted = block_on(run_rag_json(&state, "cmd-3", &base, "/health", None)).unwrap_err();
    assert_eq!(aborted.code, "HTTP_ABORTED");
}

#[test]
fn run_llm_json_covers_success_and_abort() {
    let (base, handle) = serve_raw(leaked_json_response(
        "401 Unauthorized",
        r#"{"error":"no"}"#,
    ));
    let state = EgressState::default();
    let payload = block_on(run_llm_json(
        &state,
        "llm-1",
        &base,
        r#"{"messages":[]}"#,
        "sk-test",
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 401);
    assert!(!state.pending.lock().unwrap().contains_key("llm-1"));

    assert!(!state.cancel("llm-2").unwrap());
    assert_eq!(
        block_on(run_llm_json(&state, "llm-2", &base, "{}", "sk-test"))
            .unwrap_err()
            .code,
        "HTTP_ABORTED"
    );
}

#[test]
fn run_stream_wrappers_forward_parts_and_clean_state() {
    let state = EgressState::default();

    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\ndata: a\n\n",
        );
    });
    let mut parts = Vec::new();
    block_on(run_rag_stream(
        &state,
        "rag-s",
        &base,
        r#"{"stream":true}"#,
        |part| {
            parts.push(part);
            Ok(())
        },
    ))
    .unwrap();
    handle.join().unwrap();
    assert!(parts
        .iter()
        .any(|part| matches!(part, StreamPart::Chunk(_))));
    assert!(!state.pending.lock().unwrap().contains_key("rag-s"));

    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\ndata: b\n\n",
        );
    });
    let mut llm_parts = Vec::new();
    block_on(run_llm_stream(
        &state,
        "llm-s",
        &base,
        r#"{"messages":[],"stream":true}"#,
        "sk-test",
        |part| {
            llm_parts.push(part);
            Ok(())
        },
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(
        llm_parts.first(),
        Some(&StreamPart::Headers {
            status: 200,
            content_type: "text/event-stream".to_string(),
        })
    );
    assert!(!state.pending.lock().unwrap().contains_key("llm-s"));

    assert!(!state.cancel("rag-c").unwrap());
    assert_eq!(
        block_on(run_rag_stream(
            &state,
            "rag-c",
            "http://127.0.0.1:1",
            "{}",
            |_| Ok(())
        ))
        .unwrap_err()
        .code,
        "HTTP_ABORTED"
    );
}

#[test]
fn transport_errors_map_to_transport_and_timeout() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let closed = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);
    let error = block_on(rag_json(client(), &closed, "/health", None)).unwrap_err();
    assert_eq!(error.code, "HTTP_TRANSPORT");

    let (base, handle) = serve_with(|mut stream| {
        thread::sleep(Duration::from_millis(250));
        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}");
    });
    let request = client()
        .get(format!("{base}/health"))
        .timeout(Duration::from_millis(50));
    let error = block_on(send_once(request, Duration::from_secs(2), 1024)).unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_TIMEOUT");
}

#[test]
fn stream_request_handles_send_timeout_and_broken_body() {
    let (base, handle) = serve_with(|mut stream| {
        thread::sleep(Duration::from_millis(250));
        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}");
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

    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: 100\r\n\r\nabc",
        );
        let _ = stream.flush();
    });
    let request = client().get(format!("{base}/stream"));
    let error = block_on(stream_request(
        request,
        Duration::from_secs(2),
        1024,
        |_| Ok(()),
    ))
    .unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_TRANSPORT");
}

#[test]
fn poisoned_lock_maps_to_state_invalid() {
    let state = EgressState::default();
    let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let _guard = state.pending.lock().unwrap();
        panic!("poison pending");
    }));
    assert_eq!(
        state.register("poison-1").unwrap_err().code,
        "STATE_INVALID"
    );
    assert_eq!(state.cancel("poison-2").unwrap_err().code, "STATE_INVALID");
    state.finish("poison-1");
}
