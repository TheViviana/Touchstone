//! `mineru --version` 版本号解析（从 mineru.rs 拆出，保持单文件 ≤ 600 行）。
//! 纯函数、不碰进程，策略仍由前端窗口判断，这里只回答"版本号是多少"。

/// 从 `--version` 输出解析三段式版本号（缺失补丁位补 0）；识别不出返回 None。
/// 纯函数、不碰进程，策略仍由前端窗口判断，这里只回答"版本号是多少"。
pub fn parse_version_output(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if !bytes[index].is_ascii_digit() {
            index += 1;
            continue;
        }
        // 找到一段 `主.次` 或 `主.次.修订`，且前面不是数字或点（避免截到更长数字中段）。
        if index > 0 && (bytes[index - 1].is_ascii_digit() || bytes[index - 1] == b'.') {
            index += 1;
            continue;
        }
        let rest = &text[index..];
        let mut parts: Vec<&str> = Vec::new();
        let mut cursor = 0;
        loop {
            let slice = &rest[cursor..];
            let digits = slice
                .as_bytes()
                .iter()
                .take_while(|byte| byte.is_ascii_digit())
                .count();
            if digits == 0 {
                break;
            }
            parts.push(&slice[..digits]);
            cursor += digits;
            if parts.len() >= 3 {
                // 三段式后紧跟数字或点视为更长数字串，不接受。
                if cursor < rest.len()
                    && (rest.as_bytes()[cursor].is_ascii_digit() || rest.as_bytes()[cursor] == b'.')
                {
                    parts.clear();
                }
                break;
            }
            if rest.as_bytes().get(cursor) == Some(&b'.') {
                cursor += 1;
                continue;
            }
            break;
        }
        if parts.len() >= 2 {
            let major: u64 = parts[0].parse().ok()?;
            let minor: u64 = parts[1].parse().ok()?;
            let patch: u64 = parts
                .get(2)
                .and_then(|value| value.parse().ok())
                .unwrap_or(0);
            return Some(format!("{major}.{minor}.{patch}"));
        }
        index += 1;
    }
    None
}
