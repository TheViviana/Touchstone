use super::*;

#[test]
fn concurrent_cancel_and_register_have_only_two_outcomes() {
    // 取消与登记使用同一锁序后只有两种结果：先取消 → 登记 HTTP_ABORTED；
    // 先登记 → 取消返回 true。不存在"登记成功但请求逃过取消"的中间态。
    use std::sync::{Arc, Barrier};
    for index in 0..200 {
        let state = Arc::new(EgressState::default());
        let request_id = format!("race-{index}");
        let barrier = Arc::new(Barrier::new(2));

        let register_state = Arc::clone(&state);
        let register_barrier = Arc::clone(&barrier);
        let register_id = request_id.clone();
        let register = std::thread::spawn(move || {
            register_barrier.wait();
            register_state.register(&register_id)
        });

        let cancel_state = Arc::clone(&state);
        let cancel_barrier = Arc::clone(&barrier);
        let cancel_id = request_id.clone();
        let cancel = std::thread::spawn(move || {
            cancel_barrier.wait();
            cancel_state.cancel(&cancel_id)
        });

        let registered = register.join().unwrap();
        let cancelled = cancel.join().unwrap().unwrap();
        match registered {
            Ok(registration) => {
                assert!(cancelled, "race-{index}: 登记成功但取消未送达");
                drop(registration);
            }
            Err(error) => {
                assert_eq!(error.code, "HTTP_ABORTED");
                assert!(!cancelled, "race-{index}: 墓碑已登记却回报已取消在途请求");
            }
        }
        state.finish(&request_id);
    }
}
