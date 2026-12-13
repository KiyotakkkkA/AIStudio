#![allow(unsafe_code)]

use std::mem::size_of;
use std::slice;

use windows::Win32::Foundation::{HANDLE, HGLOBAL};
use windows::Win32::Graphics::Gdi::{
    BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC,
    GetDIBits, GetObjectW, HBITMAP, HGDIOBJ,
};
use windows::Win32::System::DataExchange::{
    CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
    RegisterClipboardFormatW,
};
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{CF_BITMAP, CF_HDROP};
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::core::w;
use zvs_contract::images::IMAGE_BYTES_MAX;
use zvs_contract::{AppError, AppErrorCode};
use zvs_host::platform::picker::ClipboardAttachments;

const IMAGE_LIMIT: usize = IMAGE_BYTES_MAX as usize;
// Allow large screenshots that compress well, but bound memory before allocating pixels.
const PIXEL_LIMIT: usize = 32 * 1024 * 1024;

fn unavailable() -> AppError {
    AppError::new(
        AppErrorCode::Unknown,
        "Не удалось прочитать вложение из буфера обмена",
    )
}

fn too_large() -> AppError {
    AppError::new(
        AppErrorCode::ValidationFailed,
        "Изображение в буфере обмена слишком большое",
    )
}

struct Clipboard;

impl Drop for Clipboard {
    fn drop(&mut self) {
        let _ = unsafe { CloseClipboard() };
    }
}

pub(crate) fn read_attachments() -> Result<ClipboardAttachments, AppError> {
    let (width, height, pixels) = {
        unsafe { OpenClipboard(None) }.map_err(|_| unavailable())?;
        let _clipboard = Clipboard;
        let files_format = u32::from(CF_HDROP.0);
        if available(files_format) {
            let files = data(files_format)?;
            return Ok(ClipboardAttachments::Files(file_paths(HDROP(files.0))));
        }
        let png_format = unsafe { RegisterClipboardFormatW(w!("PNG")) };
        if png_format != 0 && available(png_format) {
            return png_bytes(data(png_format)?).map(ClipboardAttachments::Png);
        }
        // Windows synthesizes CF_BITMAP for DIB-only screenshot producers.
        let bitmap_format = u32::from(CF_BITMAP.0);
        if !available(bitmap_format) {
            return Ok(ClipboardAttachments::Empty);
        }
        bitmap_pixels(HBITMAP(data(bitmap_format)?.0))?
    };
    encode_bitmap(width, height, pixels).map(ClipboardAttachments::Png)
}

fn available(format: u32) -> bool {
    unsafe { IsClipboardFormatAvailable(format) }.is_ok()
}

fn data(format: u32) -> Result<HANDLE, AppError> {
    unsafe { GetClipboardData(format) }.map_err(|_| unavailable())
}

fn file_paths(drop: HDROP) -> Vec<String> {
    let count = unsafe { DragQueryFileW(drop, u32::MAX, None) };
    (0..count)
        .filter_map(|index| {
            let len = unsafe { DragQueryFileW(drop, index, None) } as usize;
            if len == 0 || len > zvs_contract::DOCUMENT_PATH_MAX {
                return None;
            }
            let mut name = vec![0; len + 1];
            let copied = unsafe { DragQueryFileW(drop, index, Some(&mut name)) } as usize;
            (copied == len)
                .then(|| String::from_utf16(&name[..len]).ok())
                .flatten()
        })
        .collect()
}

fn png_bytes(handle: HANDLE) -> Result<Vec<u8>, AppError> {
    let handle = HGLOBAL(handle.0);
    let size = unsafe { GlobalSize(handle) };
    if size > IMAGE_LIMIT {
        return Err(too_large());
    }
    let ptr = unsafe { GlobalLock(handle) };
    if ptr.is_null() {
        return Err(unavailable());
    }
    // The open clipboard owns a locked, readable global allocation until it is unlocked.
    let bytes = unsafe { slice::from_raw_parts(ptr.cast::<u8>(), size) }.to_vec();
    let _ = unsafe { GlobalUnlock(handle) };
    Ok(bytes)
}

fn bitmap_pixels(handle: HBITMAP) -> Result<(i32, i32, Vec<u8>), AppError> {
    let mut bitmap = BITMAP::default();
    let size = size_of::<BITMAP>() as i32;
    let read = unsafe { GetObjectW(HGDIOBJ(handle.0), size, Some((&raw mut bitmap).cast())) };
    let (width, height) = (bitmap.bmWidth, bitmap.bmHeight);
    if read != size || width <= 0 || height <= 0 {
        return Err(unavailable());
    }
    let count = (width as usize)
        .checked_mul(height as usize)
        .filter(|count| *count <= PIXEL_LIMIT)
        .ok_or_else(too_large)?;
    let mut bgra = vec![0; count * 4];
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height, // Top-down rows as expected by PNG.
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let dc = unsafe { CreateCompatibleDC(None) };
    if dc.is_invalid() {
        return Err(unavailable());
    }
    let rows = unsafe {
        let rows = GetDIBits(
            dc,
            handle,
            0,
            height as u32,
            Some(bgra.as_mut_ptr().cast()),
            &raw mut info,
            DIB_RGB_COLORS,
        );
        let _ = DeleteDC(dc);
        rows
    };
    if rows != height {
        return Err(unavailable());
    }
    Ok((width, height, bgra))
}

fn encode_bitmap(width: i32, height: i32, mut bgra: Vec<u8>) -> Result<Vec<u8>, AppError> {
    // GDI returns BGRX, with an undefined last byte. Drop it and encode opaque RGB.
    for (src, dst) in (0..bgra.len()).step_by(4).zip((0..).step_by(3)) {
        let (b, g, r) = (bgra[src], bgra[src + 1], bgra[src + 2]);
        bgra[dst..dst + 3].copy_from_slice(&[r, g, b]);
    }
    bgra.truncate(bgra.len() / 4 * 3);
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, width as u32, height as u32);
    encoder.set_color(png::ColorType::Rgb);
    let mut writer = encoder.write_header().map_err(|_| unavailable())?;
    writer.write_image_data(&bgra).map_err(|_| unavailable())?;
    writer.finish().map_err(|_| unavailable())?;
    if bytes.len() > IMAGE_LIMIT {
        return Err(too_large());
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bitmap_encodes_rgb_in_row_order_without_the_reserved_byte() {
        let bytes = encode_bitmap(2, 1, vec![0, 0, 255, 0, 255, 0, 0, 255]).unwrap();
        let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes))
            .read_info()
            .unwrap();
        let mut pixels = [0; 6];
        let info = decoder.next_frame(&mut pixels).unwrap();
        assert_eq!((info.width, info.height), (2, 1));
        assert_eq!(pixels, [255, 0, 0, 0, 0, 255]);
    }
}
