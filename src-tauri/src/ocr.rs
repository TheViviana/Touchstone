//! 原生图片 OCR（P1-6 B3 / ADR 0083）：macOS 走系统 Vision，其余平台返回 `OCR_UNAVAILABLE`。
//! 只读取 `inbox/originals/` 白名单内的图片原件，坐标统一归一化到左上角原点的 `[x1, y1, x2, y2]`。

use crate::error::{AppError, ErrorCode};
use crate::workspace::{ensure_layout, resolve_inside};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;

pub const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024;
pub const MAX_IMAGE_PIXELS: u64 = 40_000_000;
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(60);
const ORIGINALS_PREFIX: &str = "inbox/originals/";
const IMAGE_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "heic", "heif", "tif", "tiff", "bmp", "gif",
];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLine {
    pub text: String,
    pub confidence: f32,
    /// 归一化坐标，原点左上角：`[x1, y1, x2, y2]`，取值 0..1。
    pub bbox: [f64; 4],
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrPageResult {
    pub width: u32,
    pub height: u32,
    pub lines: Vec<OcrLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OcrOptions {
    pub timeout: Duration,
}

impl Default for OcrOptions {
    fn default() -> Self {
        Self {
            timeout: DEFAULT_TIMEOUT,
        }
    }
}

fn extension_of(path: &Path) -> String {
    path.extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
}

/// 校验并解析 `inbox/originals/<name>`：拒绝越界、符号链接逃逸、非图片扩展名与超限文件。
pub fn validate_original(root: &Path, relative: &str) -> Result<PathBuf, AppError> {
    ensure_layout(root)?;
    if !relative.starts_with(ORIGINALS_PREFIX) {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("OCR only accepts files under {ORIGINALS_PREFIX}: {relative}"),
        ));
    }
    let path = resolve_inside(root, relative)?;
    let originals = resolve_inside(root, "inbox/originals")?
        .canonicalize()
        .map_err(|error| AppError::io(ErrorCode::FileNotFound, root, error))?;
    let canonical = path
        .canonicalize()
        .map_err(|error| AppError::io(ErrorCode::FileNotFound, &path, error))?;
    if !canonical.starts_with(&originals) {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("OCR path escapes {ORIGINALS_PREFIX}: {relative}"),
        ));
    }
    let extension = extension_of(&canonical);
    if !IMAGE_EXTENSIONS.contains(&extension.as_str()) {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Unsupported image extension: {extension}"),
        ));
    }
    let metadata = fs::symlink_metadata(&canonical)
        .map_err(|error| AppError::io(ErrorCode::FileNotFound, &canonical, error))?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("Refusing symlinked image: {relative}"),
        ));
    }
    if !metadata.is_file() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Image is not a regular file: {relative}"),
        ));
    }
    if metadata.len() == 0 {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Image file is empty: {relative}"),
        ));
    }
    if metadata.len() > MAX_IMAGE_BYTES {
        return Err(AppError::new(
            ErrorCode::FileTooLarge,
            format!(
                "Image exceeds {} MB: {relative}",
                MAX_IMAGE_BYTES / (1024 * 1024)
            ),
        ));
    }
    Ok(canonical)
}

#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn validate_dimensions(width: u32, height: u32) -> Result<(), AppError> {
    if width == 0 || height == 0 {
        return Err(AppError::new(
            ErrorCode::ImportParseFailed,
            "Image has no pixels",
        ));
    }
    let pixels = u64::from(width) * u64::from(height);
    if pixels > MAX_IMAGE_PIXELS {
        return Err(AppError::new(
            ErrorCode::FileTooLarge,
            format!("Image exceeds {MAX_IMAGE_PIXELS} pixels ({width}x{height})"),
        ));
    }
    Ok(())
}

#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn sort_lines(lines: &mut [OcrLine]) {
    lines.sort_by(|a, b| {
        let ay = a.bbox[1];
        let by = b.bbox[1];
        if (ay - by).abs() > 0.01 {
            ay.total_cmp(&by)
        } else {
            a.bbox[0].total_cmp(&b.bbox[0])
        }
    });
}

/// 识别单张图片；调用方负责先通过 `validate_original` 拿到白名单内的路径。
pub fn recognize(path: &Path, options: OcrOptions) -> Result<OcrPageResult, AppError> {
    if options.timeout.is_zero() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "OCR timeout must be positive",
        ));
    }
    let owned = path.to_path_buf();
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        let _ = sender.send(recognize_platform(&owned));
    });
    match receiver.recv_timeout(options.timeout) {
        Ok(result) => result,
        Err(mpsc::RecvTimeoutError::Timeout) => Err(AppError::new(
            ErrorCode::OcrUnavailable,
            format!("OCR timed out after {}s", options.timeout.as_secs()),
        )),
        Err(mpsc::RecvTimeoutError::Disconnected) => Err(AppError::new(
            ErrorCode::OcrUnavailable,
            "OCR worker terminated unexpectedly",
        )),
    }
}

/// 命令入口：校验白名单原件后执行 OCR。
pub fn recognize_original(root: &Path, relative: &str) -> Result<OcrPageResult, AppError> {
    let path = validate_original(root, relative)?;
    recognize(&path, OcrOptions::default())
}

#[cfg(target_os = "macos")]
mod platform {
    use super::*;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::AnyThread;
    use objc2_core_graphics::CGImage;
    use objc2_foundation::{NSArray, NSDictionary, NSString, NSURL};
    use objc2_vision::{
        VNImageBasedRequest, VNImageOption, VNImageRequestHandler, VNRecognizeTextRequest,
        VNRecognizedTextObservation, VNRequest, VNRequestTextRecognitionLevel,
    };
    use std::ffi::c_void;
    use std::ptr;

    #[link(name = "ImageIO", kind = "framework")]
    extern "C" {
        fn CGImageSourceCreateWithURL(url: *const c_void, options: *const c_void) -> *mut c_void;
        fn CGImageSourceCreateImageAtIndex(
            source: *const c_void,
            index: usize,
            options: *const c_void,
        ) -> *mut c_void;
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGImageGetWidth(image: *const c_void) -> usize;
        fn CGImageGetHeight(image: *const c_void) -> usize;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: *const c_void);
    }

    const PREFERRED_LANGUAGES: [&str; 2] = ["zh-Hans", "en-US"];

    fn supported_languages(request: &VNRecognizeTextRequest) -> Retained<NSArray<NSString>> {
        let preferred: Vec<Retained<NSString>> = PREFERRED_LANGUAGES
            .iter()
            .map(|code| NSString::from_str(code))
            .collect();
        match unsafe { request.supportedRecognitionLanguagesAndReturnError() } {
            Ok(supported) => {
                let filtered: Vec<Retained<NSString>> = preferred
                    .into_iter()
                    .filter(|code| {
                        supported
                            .iter()
                            .any(|item| item.to_string() == code.to_string())
                    })
                    .collect();
                if filtered.is_empty() {
                    NSArray::from_retained_slice(&preferred_fallback())
                } else {
                    NSArray::from_retained_slice(&filtered)
                }
            }
            Err(_) => NSArray::from_retained_slice(&preferred),
        }
    }

    fn preferred_fallback() -> Vec<Retained<NSString>> {
        PREFERRED_LANGUAGES
            .iter()
            .map(|code| NSString::from_str(code))
            .collect()
    }

    pub(super) fn recognize_platform(path: &Path) -> Result<OcrPageResult, AppError> {
        let ns_path = NSString::from_str(path.to_string_lossy().as_ref());
        let url = NSURL::fileURLWithPath(&ns_path);
        let source = unsafe {
            CGImageSourceCreateWithURL(&*url as *const NSURL as *const c_void, ptr::null())
        };
        if source.is_null() {
            return Err(AppError::new(
                ErrorCode::ImportParseFailed,
                format!("Cannot decode image: {}", path.display()),
            ));
        }
        let image_ptr = unsafe { CGImageSourceCreateImageAtIndex(source, 0, ptr::null()) };
        unsafe { CFRelease(source) };
        if image_ptr.is_null() {
            return Err(AppError::new(
                ErrorCode::ImportParseFailed,
                format!("Cannot read first image frame: {}", path.display()),
            ));
        }

        let result = recognize_cg_image(image_ptr);
        unsafe { CFRelease(image_ptr) };
        result
    }

    fn recognize_cg_image(image_ptr: *mut c_void) -> Result<OcrPageResult, AppError> {
        let width = unsafe { CGImageGetWidth(image_ptr) } as u32;
        let height = unsafe { CGImageGetHeight(image_ptr) } as u32;
        validate_dimensions(width, height)?;

        let image: &CGImage = unsafe { &*(image_ptr as *const CGImage) };
        let options: Retained<NSDictionary<VNImageOption, AnyObject>> = NSDictionary::new();
        let handler = unsafe {
            VNImageRequestHandler::initWithCGImage_options(
                VNImageRequestHandler::alloc(),
                image,
                &options,
            )
        };
        let request = VNRecognizeTextRequest::new();
        request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
        request.setUsesLanguageCorrection(true);
        request.setRecognitionLanguages(&supported_languages(&request));

        let image_based: Retained<VNImageBasedRequest> = Retained::into_super(request);
        let super_request: Retained<VNRequest> = Retained::into_super(image_based);
        let requests: Retained<NSArray<VNRequest>> = NSArray::from_retained_slice(&[super_request]);
        if let Err(error) = handler.performRequests_error(&requests) {
            return Err(AppError::new(
                ErrorCode::OcrUnavailable,
                format!("Vision OCR failed: {}", error.localizedDescription()),
            ));
        }

        let mut lines = Vec::new();
        let observations = request_results(&requests);
        for observation in observations {
            let observation_ref: &VNRecognizedTextObservation = unsafe { &*observation };
            let candidates = observation_ref.topCandidates(1);
            let Some(candidate) = candidates.firstObject() else {
                continue;
            };
            let text = candidate.string().to_string();
            let trimmed = text.trim();
            if trimmed.is_empty() {
                continue;
            }
            let rect = unsafe { observation_ref.boundingBox() };
            let x1 = (rect.origin.x).clamp(0.0, 1.0);
            let y1 = (1.0 - rect.origin.y - rect.size.height).clamp(0.0, 1.0);
            let x2 = (x1 + rect.size.width).clamp(0.0, 1.0);
            let y2 = (y1 + rect.size.height).clamp(0.0, 1.0);
            lines.push(OcrLine {
                text: trimmed.to_string(),
                confidence: candidate.confidence().clamp(0.0, 1.0),
                bbox: [x1, y1, x2, y2],
            });
        }
        sort_lines(&mut lines);
        Ok(OcrPageResult {
            width,
            height,
            lines,
        })
    }

    fn request_results(requests: &NSArray<VNRequest>) -> Vec<*const VNRecognizedTextObservation> {
        let Some(request) = requests.firstObject() else {
            return Vec::new();
        };
        let Some(results) = (unsafe { request.results() }) else {
            return Vec::new();
        };
        results
            .iter()
            .map(|item| Retained::as_ptr(&item) as *const VNRecognizedTextObservation)
            .collect()
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use super::*;

    pub(super) fn recognize_platform(_path: &Path) -> Result<OcrPageResult, AppError> {
        Err(AppError::new(
            ErrorCode::OcrUnavailable,
            "Native OCR is only available on macOS; install MinerU or use another engine",
        ))
    }
}

use platform::recognize_platform;

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn temp_workspace() -> tempfile::TempDir {
        let dir = tempfile::tempdir().expect("tempdir");
        ensure_layout(dir.path()).expect("layout");
        dir
    }

    #[test]
    fn default_options_use_sixty_second_timeout() {
        assert_eq!(OcrOptions::default().timeout, Duration::from_secs(60));
        assert_eq!(DEFAULT_TIMEOUT, Duration::from_secs(60));
        assert_eq!(MAX_IMAGE_BYTES, 50 * 1024 * 1024);
        assert_eq!(MAX_IMAGE_PIXELS, 40_000_000);
    }

    #[test]
    fn rejects_paths_outside_originals() {
        let workspace = temp_workspace();
        let error = validate_original(workspace.path(), "notes/page.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::FileEscape);
        let error = validate_original(workspace.path(), "inbox/originals/../page.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::FileEscape);
        let error = validate_original(workspace.path(), "/tmp/page.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::FileEscape);
    }

    #[test]
    fn rejects_unsupported_extension_and_empty_file() {
        let workspace = temp_workspace();
        let originals = workspace.path().join("inbox/originals");
        fs::write(originals.join("doc.pdf"), b"%PDF-1.4").unwrap();
        let error = validate_original(workspace.path(), "inbox/originals/doc.pdf").unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidInput);

        fs::write(originals.join("empty.png"), b"").unwrap();
        let error = validate_original(workspace.path(), "inbox/originals/empty.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidInput);
    }

    #[test]
    fn accepts_whitelisted_image_under_originals() {
        let workspace = temp_workspace();
        let originals = workspace.path().join("inbox/originals");
        fs::write(originals.join("page.PNG"), b"not-a-real-png").unwrap();
        let resolved = validate_original(workspace.path(), "inbox/originals/page.PNG").unwrap();
        assert!(resolved.ends_with("page.PNG"));
    }

    #[test]
    fn rejects_zero_timeout() {
        let workspace = temp_workspace();
        let originals = workspace.path().join("inbox/originals");
        fs::write(originals.join("page.png"), b"x").unwrap();
        let path = validate_original(workspace.path(), "inbox/originals/page.png").unwrap();
        let error = recognize(
            &path,
            OcrOptions {
                timeout: Duration::ZERO,
            },
        )
        .unwrap_err();
        assert_eq!(error.code, ErrorCode::InvalidInput);
    }

    #[test]
    fn dimension_limit_rejects_too_many_pixels() {
        assert!(validate_dimensions(0, 100).is_err());
        assert!(validate_dimensions(8000, 6000).is_err());
        assert!(validate_dimensions(4000, 3000).is_ok());
    }

    #[test]
    fn sorts_lines_top_to_bottom_then_left_to_right() {
        let mut lines = vec![
            OcrLine {
                text: "b".into(),
                confidence: 0.9,
                bbox: [0.2, 0.5, 0.8, 0.6],
            },
            OcrLine {
                text: "a".into(),
                confidence: 0.9,
                bbox: [0.1, 0.1, 0.4, 0.2],
            },
            OcrLine {
                text: "c".into(),
                confidence: 0.9,
                bbox: [0.5, 0.105, 0.9, 0.2],
            },
        ];
        sort_lines(&mut lines);
        let texts: Vec<&str> = lines.iter().map(|line| line.text.as_str()).collect();
        assert_eq!(texts, vec!["a", "c", "b"]);
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn non_macos_returns_ocr_unavailable() {
        let workspace = temp_workspace();
        let originals = workspace.path().join("inbox/originals");
        fs::write(originals.join("page.png"), b"x").unwrap();
        let error = recognize_original(workspace.path(), "inbox/originals/page.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::OcrUnavailable);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_recognizes_chinese_fixture_with_vision() {
        let workspace = temp_workspace();
        let bytes = fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../fixtures/import/image/clear-zh-page.png"
        ))
        .expect("fixture image");
        fs::write(workspace.path().join("inbox/originals/sample.png"), bytes).unwrap();
        let result = recognize_original(workspace.path(), "inbox/originals/sample.png").unwrap();
        assert_eq!((result.width, result.height), (1200, 1600));
        assert!(!result.lines.is_empty());
        assert!(result.lines.iter().all(|line| {
            line.bbox[0] <= line.bbox[2]
                && line.bbox[1] <= line.bbox[3]
                && (0.0..=1.0).contains(&line.confidence)
        }));
        assert!(
            result
                .lines
                .iter()
                .any(|line| line.text.contains("备份策略")),
            "lines: {:?}",
            result.lines
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_recognizes_phone_fixture_with_vision() {
        let workspace = temp_workspace();
        let bytes = fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../fixtures/import/image/phone-perspective-page.jpg"
        ))
        .expect("phone fixture");
        fs::write(workspace.path().join("inbox/originals/phone.jpg"), bytes).unwrap();
        let result = recognize_original(workspace.path(), "inbox/originals/phone.jpg").unwrap();
        assert_eq!((result.width, result.height), (960, 1280));
        assert!(result.lines.len() >= 5);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_blank_image_returns_no_lines() {
        let workspace = temp_workspace();
        let bytes = fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../fixtures/import/image/blank-page.png"
        ))
        .expect("blank fixture");
        fs::write(workspace.path().join("inbox/originals/blank.png"), bytes).unwrap();
        let result = recognize_original(workspace.path(), "inbox/originals/blank.png").unwrap();
        assert_eq!((result.width, result.height), (800, 600));
        assert!(result.lines.is_empty());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_rejects_corrupt_image_as_parse_failure() {
        let workspace = temp_workspace();
        let originals = workspace.path().join("inbox/originals");
        fs::write(originals.join("broken.png"), b"not-a-real-png").unwrap();
        let error = recognize_original(workspace.path(), "inbox/originals/broken.png").unwrap_err();
        assert_eq!(error.code, ErrorCode::ImportParseFailed);
    }
}
