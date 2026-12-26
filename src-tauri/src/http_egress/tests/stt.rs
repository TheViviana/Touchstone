use super::super::*;
use super::{block_on, leaked_json_response, serve_raw};

#[test]
fn base64_decode_roundtrips_and_rejects_invalid_input() {
    for bytes in [
        &b""[..],
        b"f",
        b"fo",
        b"foo",
        b"hello world",
        &[0xff, 0xfe, 0xfd],
    ] {
        let encoded = base64_encode(bytes);
        assert_eq!(base64_decode(&encoded).unwrap(), bytes, "{encoded}");
    }
    assert_eq!(base64_decode(" Zm9v\n").unwrap(), b"foo");
    for bad in [
        "abc", "a===", "ab=c", "abc=def=", "!!!!", "Zm9v!A==", "Zg=a",
    ] {
        assert_eq!(
            base64_decode(bad).unwrap_err().code,
            "INVALID_INPUT",
            "{bad}"
        );
    }
}

#[test]
fn multipart_body_contains_model_format_and_sanitized_file() {
    let body = build_stt_multipart("whisper-1", "../坏 名字.mp3", "text/html", b"RIFFdata");
    let text = String::from_utf8_lossy(&body);
    assert!(text.contains("name=\"model\"\r\n\r\nwhisper-1\r\n"));
    assert!(text.contains("name=\"response_format\"\r\n\r\njson\r\n"));
    assert!(
        text.contains("name=\"file\"; filename=\"..mp3\"")
            || text.contains("filename=\"audio.webm\"")
    );
    assert!(text.contains("Content-Type: audio/webm\r\n\r\nRIFFdata\r\n"));
    assert!(text.ends_with("--\r\n"));
    let safe = build_stt_multipart("m", "audio.m4a", "audio/mp4", b"abc");
    let safe_text = String::from_utf8_lossy(&safe);
    assert!(safe_text.contains("filename=\"audio.m4a\""));
    assert!(safe_text.contains("Content-Type: audio/mp4"));
}

#[test]
fn stt_transcribe_posts_multipart_with_bearer_and_returns_json() {
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"text":"你好世界"}"#));
    let payload = block_on(stt_transcribe_json(
        client(),
        &base,
        "sk-stt",
        "whisper-1",
        "audio.webm",
        "audio/webm;codecs=opus",
        b"fake-ogg-bytes",
    ))
    .unwrap();
    let request = handle.join().unwrap();
    assert!(request.starts_with("POST /v1/audio/transcriptions "));
    assert!(request
        .to_ascii_lowercase()
        .contains("authorization: bearer sk-stt"));
    assert!(request.contains("multipart/form-data; boundary="));
    assert!(request.contains("name=\"model\"\r\n\r\nwhisper-1"));
    assert!(request.contains("filename=\"audio.webm\""));
    assert!(request.contains("fake-ogg-bytes"));
    assert_eq!(payload.status, 200);
    assert!(payload.body.contains("你好世界"));
}

#[test]
fn stt_transcribe_preserves_upstream_errors_and_validates_inputs() {
    let (base, handle) = serve_raw(leaked_json_response(
        "413 Payload Too Large",
        r#"{"error":"too big"}"#,
    ));
    let payload = block_on(stt_transcribe_json(
        client(),
        &base,
        "sk-stt",
        "whisper-1",
        "a.webm",
        "audio/webm",
        b"abc",
    ))
    .unwrap();
    let _ = handle.join().unwrap();
    assert_eq!(payload.status, 413);

    assert_eq!(
        block_on(stt_transcribe_json(
            client(),
            &base,
            "sk",
            " ",
            "a.webm",
            "audio/webm",
            b"a"
        ))
        .unwrap_err()
        .code,
        "MODEL_UNAVAILABLE"
    );
    assert_eq!(
        block_on(stt_transcribe_json(
            client(),
            &base,
            "sk",
            "m",
            "a.webm",
            "audio/webm",
            b""
        ))
        .unwrap_err()
        .code,
        "INVALID_INPUT"
    );
    assert_eq!(
        block_on(stt_transcribe_json(
            client(),
            &base,
            "",
            "m",
            "a.webm",
            "audio/webm",
            b"a"
        ))
        .unwrap_err()
        .code,
        "LLM_AUTH_FAILED"
    );
    let big = vec![0u8; MAX_STT_AUDIO_BYTES + 1];
    assert_eq!(
        block_on(stt_transcribe_json(
            client(),
            &base,
            "sk",
            "m",
            "a.webm",
            "audio/webm",
            &big
        ))
        .unwrap_err()
        .code,
        "HTTP_REQUEST_TOO_LARGE"
    );
    assert_eq!(
        stt_transcriptions_endpoint("ftp://bad").unwrap_err().code,
        "HTTP_ENDPOINT_REJECTED"
    );
}

#[test]
fn run_stt_transcribe_honors_cancel_tombstone() {
    let state = EgressState::default();
    assert!(!state.cancel("req-stt-cancel").unwrap());
    let error = block_on(run_stt_transcribe(
        &state,
        "req-stt-cancel",
        SttUpload {
            base: "http://127.0.0.1:9",
            api_key: "sk",
            model: "m",
            filename: "a.webm",
            media_type: "audio/webm",
            audio: b"a",
        },
    ))
    .unwrap_err();
    assert_eq!(error.code, "HTTP_ABORTED");
}

#[test]
fn base64_decode_accepts_plus_and_slash_alphabet() {
    assert_eq!(base64_decode("++//").unwrap(), vec![0xfb, 0xef, 0xff]);
}

#[test]
fn run_stt_transcribe_success_cleans_registration() {
    let state = EgressState::default();
    let (base, handle) = serve_raw(leaked_json_response("200 OK", r#"{"text":"ok"}"#));
    let payload = block_on(run_stt_transcribe(
        &state,
        "req-stt-ok",
        SttUpload {
            base: &base,
            api_key: "sk",
            model: "whisper-1",
            filename: "a.webm",
            media_type: "audio/webm",
            audio: b"abc",
        },
    ))
    .unwrap();
    handle.join().unwrap();
    assert_eq!(payload.status, 200);
    assert!(payload.body.contains("ok"));
    assert!(!state.pending.lock().unwrap().contains_key("req-stt-ok"));
}
