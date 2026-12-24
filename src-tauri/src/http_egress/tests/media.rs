use super::super::*;
use super::{block_on, json_response, leaked_json_response, serve_raw, serve_with};
use std::io::Write;

fn binary_response(status: &str, content_type: &str, body: &[u8]) -> Vec<u8> {
    let mut head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    )
    .into_bytes();
    head.extend_from_slice(body);
    head
}

#[test]
fn media_endpoints_respect_v1_prefix_and_reject_bad_bases() {
    assert_eq!(
        image_generate_endpoint("http://127.0.0.1:8000")
            .unwrap()
            .as_str(),
        "http://127.0.0.1:8000/v1/images/generations"
    );
    assert_eq!(
        image_generate_endpoint("http://127.0.0.1:8000/v1/")
            .unwrap()
            .as_str(),
        "http://127.0.0.1:8000/v1/images/generations"
    );
    assert_eq!(
        tts_speech_endpoint("http://127.0.0.1:8000/v1")
            .unwrap()
            .as_str(),
        "http://127.0.0.1:8000/v1/audio/speech"
    );
    assert_eq!(
        media_models_endpoint("http://127.0.0.1:8000")
            .unwrap()
            .as_str(),
        "http://127.0.0.1:8000/v1/models"
    );
    assert_eq!(
        image_generate_endpoint("ftp://bad").unwrap_err().code,
        "HTTP_ENDPOINT_REJECTED"
    );
}

#[test]
fn media_url_and_timeout_validation_cover_boundaries() {
    assert!(parse_media_url("https://cdn.example.test/a.png?sig=1&x=2").is_ok());
    for bad in [
        "",
        "ftp://cdn.example.test/a.png",
        "::not-a-url",
        "https://user:pass@cdn.example.test/a.png",
        "https://cdn.example.test/a.png#frag",
        &format!("https://cdn.example.test/{}", "a".repeat(4100)),
    ] {
        assert_eq!(
            parse_media_url(bad).unwrap_err().code,
            "HTTP_ENDPOINT_REJECTED",
            "{bad}"
        );
    }
    assert_eq!(resolve_image_timeout(10_000).unwrap().as_millis(), 10_000);
    assert_eq!(resolve_image_timeout(300_000).unwrap().as_millis(), 300_000);
    for bad in [0, 9_999, 300_001] {
        assert_eq!(
            resolve_image_timeout(bad).unwrap_err().code,
            "CONFIG_INVALID"
        );
    }
}

#[test]
fn base64_encoder_handles_padding_cases() {
    assert_eq!(base64_encode(b""), "");
    assert_eq!(base64_encode(b"f"), "Zg==");
    assert_eq!(base64_encode(b"fo"), "Zm8=");
    assert_eq!(base64_encode(b"foo"), "Zm9v");
    assert_eq!(base64_encode(&[0xff, 0xfe, 0xfd]), "//79");
    assert_eq!(base64_encode(b"hello world"), "aGVsbG8gd29ybGQ=");
}

#[test]
fn image_models_gets_bearer_and_preserves_error_status() {
    let (base, handle) = serve_raw(leaked_json_response(
        "401 Unauthorized",
        r#"{"error":"bad key"}"#,
    ));
    let payload = block_on(image_models_json(client(), &base, "sk-image")).unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("GET /v1/models "));
    assert!(request.contains("Bearer sk-image"));
    assert_eq!(payload.status, 401);
    assert_eq!(
        block_on(tts_models_json(client(), &base, "  "))
            .unwrap_err()
            .code,
        "LLM_AUTH_FAILED"
    );
}

#[test]
fn image_generate_posts_body_with_bearer_and_maps_errors() {
    let (base, handle) = serve_raw(leaked_json_response(
        "200 OK",
        r#"{"data":[{"b64_json":"Zm9v"}]}"#,
    ));
    let payload = block_on(image_generate_json(
        client(),
        &base,
        r#"{"prompt":"cat","n":1}"#,
        "sk-image",
        120_000,
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("POST /v1/images/generations "));
    assert!(request.contains("Bearer sk-image"));
    assert!(request.contains(r#""prompt":"cat""#));
    assert_eq!(payload.status, 200);
    assert!(payload.body.contains("b64_json"));

    let (base, handle) = serve_raw(leaked_json_response("507 Insufficient Storage", "{}"));
    let payload = block_on(image_generate_json(
        client(),
        &base,
        "{}",
        "sk-image",
        10_000,
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 507);

    assert_eq!(
        block_on(image_generate_json(
            client(),
            &base,
            "not-json",
            "sk-image",
            10_000
        ))
        .unwrap_err()
        .code,
        "HTTP_REQUEST_INVALID"
    );
    assert_eq!(
        block_on(image_generate_json(client(), &base, "{}", "sk-image", 100))
            .unwrap_err()
            .code,
        "CONFIG_INVALID"
    );
}

#[test]
fn tts_speech_returns_binary_payload_with_content_type() {
    let response = binary_response("200 OK", "audio/mpeg", &[1, 2, 3, 4, 5]);
    let leaked: &'static [u8] = Box::leak(response.into_boxed_slice());
    let (base, handle) = serve_raw(leaked);
    let payload = block_on(tts_speech_json(
        client(),
        &base,
        r#"{"model":"tts-1","input":"你好"}"#,
        "sk-tts",
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("POST /v1/audio/speech "));
    assert!(request.contains("Bearer sk-tts"));
    assert_eq!(payload.status, 200);
    assert_eq!(payload.content_type, "audio/mpeg");
    assert_eq!(payload.body_base64, "AQIDBAU=");
}

#[test]
fn image_fetch_gets_url_without_leaking_api_key() {
    let response = binary_response("200 OK", "image/png", &[9, 8, 7]);
    let leaked: &'static [u8] = Box::leak(response.into_boxed_slice());
    let (base, handle) = serve_raw(leaked);
    let url = format!("{base}/files/a.png?sig=abc");
    let payload = block_on(image_fetch_binary(client(), &url)).unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("GET /files/a.png?sig=abc "));
    assert!(!request.contains("Authorization"));
    assert_eq!(payload.content_type, "image/png");
    assert_eq!(payload.body_base64, "CQgH");
    assert_eq!(
        block_on(image_fetch_binary(client(), "ftp://bad/a.png"))
            .unwrap_err()
            .code,
        "HTTP_ENDPOINT_REJECTED"
    );
}

#[test]
fn media_send_rejects_oversize_binary_and_maps_transport_errors() {
    let response = binary_response("200 OK", "audio/mpeg", &[1, 2, 3, 4, 5, 6, 7, 8]);
    let leaked: &'static [u8] = Box::leak(response.into_boxed_slice());
    let (base, handle) = serve_raw(leaked);
    let error = block_on(send_binary(
        client().get(format!("{base}/big")),
        Duration::from_secs(2),
        4,
    ))
    .unwrap_err();
    handle.join().unwrap();
    assert_eq!(error.code, "HTTP_RESPONSE_TOO_LARGE");

    let error = block_on(send_binary(
        client().get("http://127.0.0.1:1/never"),
        Duration::from_millis(300),
        1024,
    ))
    .unwrap_err();
    assert!(matches!(
        error.code.as_str(),
        "HTTP_TRANSPORT" | "HTTP_TIMEOUT"
    ));
}

#[test]
fn run_media_wrappers_clean_state_and_honor_abort() {
    let state = EgressState::default();
    let body = r#"{"ok":true}"#;
    let leaked: &'static [u8] = Box::leak(json_response("200 OK", body).into_boxed_slice());
    let (base, handle) = serve_raw(leaked);
    let payload = block_on(run_image_models(&state, "img-m-1", &base, "sk")).unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 200);
    assert!(!state.pending.lock().unwrap().contains_key("img-m-1"));

    assert!(!state.cancel("img-m-2").unwrap());
    assert_eq!(
        block_on(run_image_models(&state, "img-m-2", &base, "sk"))
            .unwrap_err()
            .code,
        "HTTP_ABORTED"
    );
    assert!(!state.cancel("tts-m-1").unwrap());
    assert_eq!(
        block_on(run_tts_models(&state, "tts-m-1", &base, "sk"))
            .unwrap_err()
            .code,
        "HTTP_ABORTED"
    );
    assert!(!state.cancel("img-g-1").unwrap());
    assert_eq!(
        block_on(run_image_generate(
            &state, "img-g-1", &base, "{}", "sk", 10_000
        ))
        .unwrap_err()
        .code,
        "HTTP_ABORTED"
    );
    assert!(!state.cancel("img-f-1").unwrap());
    assert_eq!(
        block_on(run_image_fetch(&state, "img-f-1", &format!("{base}/a.png")))
            .unwrap_err()
            .code,
        "HTTP_ABORTED"
    );
    assert!(!state.cancel("tts-s-1").unwrap());
    assert_eq!(
        block_on(run_tts_speech(&state, "tts-s-1", &base, "{}", "sk"))
            .unwrap_err()
            .code,
        "HTTP_ABORTED"
    );

    let state = EgressState::default();
    let (base, handle) = serve_with(|mut stream| {
        let _ = stream.write_all(&binary_response("200 OK", "audio/mpeg", b"ID3"));
        let _ = stream.flush();
    });
    let payload = block_on(run_tts_speech(&state, "tts-s-2", &base, "{}", "sk")).unwrap();
    handle.join().unwrap();
    assert_eq!(payload.body_base64, "SUQz");
    assert!(!state.pending.lock().unwrap().contains_key("tts-s-2"));
}

#[test]
fn run_image_generate_fetch_and_tts_models_clean_state() {
    let state = EgressState::default();
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"data":[]}"#));
    let generated = block_on(run_image_generate(
        &state, "img-g-ok", &base, "{}", "sk", 10_000,
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(generated.status, 200);
    assert!(!state.pending.lock().unwrap().contains_key("img-g-ok"));

    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"data":[]}"#));
    let models = block_on(run_tts_models(&state, "tts-m-ok", &base, "sk")).unwrap();
    handle.join().unwrap();
    assert_eq!(models.status, 200);
    assert!(!state.pending.lock().unwrap().contains_key("tts-m-ok"));

    let payload = binary_response("200 OK", "image/png", b"PNG");
    let leaked: &'static [u8] = Box::leak(payload.into_boxed_slice());
    let (base, handle) = serve_raw(leaked);
    let fetched = block_on(run_image_fetch(
        &state,
        "img-f-ok",
        &format!("{base}/a.png"),
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(fetched.status, 200);
    assert_eq!(fetched.body_base64, "UE5H");
    assert!(!state.pending.lock().unwrap().contains_key("img-f-ok"));
}
