use super::tests::{block_on, serve_raw};
use super::{client, rag_json};

#[test]
fn redirects_are_not_followed_by_the_shared_client() {
    // 目标服务器真实存在且返回 200：客户端若跟随重定向，状态码就会变成 200。
    let (target, _target_handle) = serve_raw(Box::leak(
        b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}"
            .to_vec()
            .into_boxed_slice(),
    ));
    let redirect = format!(
        "HTTP/1.1 302 Found\r\nLocation: {target}/health\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
    );
    let (origin, handle) = serve_raw(Box::leak(redirect.into_bytes().into_boxed_slice()));

    let payload = block_on(rag_json(client(), &origin, "/health", None)).expect("302 应原样返回");
    handle.join().unwrap();
    assert_eq!(payload.status, 302);
    assert_eq!(payload.body, "{}");
}
