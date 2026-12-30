use crate::error::{AppError, ErrorCode};
use futures_util::future::{AbortHandle, AbortRegistration};
use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Mutex;

/// 在途请求的取消表（ADR 0028）：`register` 登记 `AbortHandle`，`cancel` 触发取消。
/// 若取消先于登记到达（IPC 命令并发执行），把 `request_id` 记为墓碑，登记时直接返回已取消。
/// 墓碑最多保留 `MAX_CANCEL_TOMBSTONES` 条（FIFO 淘汰），避免晚到取消永久累积。
pub(crate) const MAX_CANCEL_TOMBSTONES: usize = 256;

#[derive(Default)]
pub(super) struct CancelTombstones {
    pub(super) ids: HashSet<String>,
    pub(super) order: VecDeque<String>,
}

impl CancelTombstones {
    fn remove(&mut self, request_id: &str) -> bool {
        let existed = self.ids.remove(request_id);
        if existed {
            self.order.retain(|id| id != request_id);
        }
        existed
    }

    fn insert(&mut self, request_id: &str) {
        if !self.ids.insert(request_id.to_string()) {
            return;
        }
        self.order.push_back(request_id.to_string());
        while self.order.len() > MAX_CANCEL_TOMBSTONES {
            if let Some(oldest) = self.order.pop_front() {
                self.ids.remove(&oldest);
            }
        }
    }
}

#[derive(Default)]
pub struct EgressState {
    pub(super) pending: Mutex<HashMap<String, AbortHandle>>,
    pub(super) cancelled: Mutex<CancelTombstones>,
}

impl EgressState {
    /// 锁序固定为 `cancelled → pending`：`register` 与 `cancel` 都同时持有两把锁，
    /// 保证"查墓碑 + 登记"和"查在途 + 写墓碑"各自不可分割，取消不会落在两次加锁之间。
    pub fn register(&self, request_id: &str) -> Result<AbortRegistration, AppError> {
        validate_request_id(request_id)?;
        let mut cancelled = self.cancelled.lock().map_err(|_| lock_error())?;
        let mut pending = self.pending.lock().map_err(|_| lock_error())?;
        if cancelled.remove(request_id) {
            return Err(AppError::new(ErrorCode::HttpAborted, "Request cancelled").retryable());
        }
        if pending.contains_key(request_id) {
            return Err(AppError::new(
                ErrorCode::StateInvalid,
                format!("Request already in progress: {request_id}"),
            ));
        }
        let (handle, registration) = AbortHandle::new_pair();
        pending.insert(request_id.to_string(), handle);
        Ok(registration)
    }

    pub fn finish(&self, request_id: &str) {
        if let Ok(mut pending) = self.pending.lock() {
            pending.remove(request_id);
        }
    }

    pub fn cancel(&self, request_id: &str) -> Result<bool, AppError> {
        validate_request_id(request_id)?;
        let mut cancelled = self.cancelled.lock().map_err(|_| lock_error())?;
        let mut pending = self.pending.lock().map_err(|_| lock_error())?;
        if let Some(handle) = pending.remove(request_id) {
            handle.abort();
            return Ok(true);
        }
        cancelled.insert(request_id);
        Ok(false)
    }
}

fn lock_error() -> AppError {
    AppError::new(
        ErrorCode::Internal,
        "Request cancellation table unavailable",
    )
    .retryable()
}

pub fn validate_request_id(request_id: &str) -> Result<(), AppError> {
    let valid = !request_id.is_empty()
        && request_id.len() <= 64
        && request_id.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        });
    if valid {
        Ok(())
    } else {
        Err(AppError::new(ErrorCode::InvalidInput, "Invalid request_id"))
    }
}
