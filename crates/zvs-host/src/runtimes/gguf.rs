//! Read only the GGUF metadata prefix, without mapping the weights or loading llama.cpp.
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

const MAX_HEADER: u64 = 16 * 1024 * 1024;
const STRING: u32 = 8;
const ARRAY: u32 = 9;

pub(crate) async fn context_window(path: &Path) -> Option<u32> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || {
        let file = File::open(path).ok()?;
        parse(&mut BufReader::new(file.take(MAX_HEADER)))
    })
    .await
    .ok()
    .flatten()
}

fn bytes<const N: usize>(input: &mut impl Read) -> Option<[u8; N]> {
    let mut buffer = [0; N];
    input.read_exact(&mut buffer).ok()?;
    Some(buffer)
}

fn word(input: &mut impl Read) -> Option<u32> {
    Some(u32::from_le_bytes(bytes(input)?))
}

fn length(input: &mut impl Read) -> Option<u64> {
    Some(u64::from_le_bytes(bytes(input)?))
}

fn name(input: &mut impl Read) -> Option<String> {
    let len = length(input)?;
    if len > 1024 {
        return None;
    }
    let mut buffer = vec![0; usize::try_from(len).ok()?];
    input.read_exact(&mut buffer).ok()?;
    String::from_utf8(buffer).ok()
}

fn skip(input: &mut impl Read, kind: u32, count: u64) -> Option<()> {
    let width = match kind {
        0 | 1 | 7 => 1,
        2 | 3 => 2,
        4..=6 => 4,
        10..=12 => 8,
        STRING => {
            for _ in 0..count {
                let len = length(input)?;
                discard(input, len)?;
            }
            return Some(());
        }
        _ => return None,
    };
    discard(input, count.checked_mul(width)?)
}

fn discard(input: &mut impl Read, len: u64) -> Option<()> {
    let copied = std::io::copy(&mut input.take(len), &mut std::io::sink()).ok()?;
    (copied == len).then_some(())
}

fn parse(input: &mut impl Read) -> Option<u32> {
    if bytes::<4>(input)? != *b"GGUF" || !matches!(word(input)?, 2 | 3) {
        return None;
    }
    let _tensors = length(input)?;
    let entries = length(input)?;
    let mut target = None;
    let mut earlier: Vec<(String, u32)> = Vec::new();
    for _ in 0..entries {
        let key = name(input)?;
        let kind = word(input)?;
        if key == "general.architecture" && kind == STRING {
            let expected = format!("{}.context_length", name(input)?);
            if let Some((_, value)) = earlier.iter().find(|(k, _)| k == &expected) {
                return Some(*value);
            }
            target = Some(expected);
        } else if key.ends_with(".context_length") && matches!(kind, 4 | 5 | 10 | 11) {
            let size = if kind < 10 {
                word(input)?
            } else {
                u32::try_from(length(input)?).ok()?
            };
            if size > 0 && i32::try_from(size).is_ok() {
                if target.as_ref() == Some(&key) {
                    return Some(size);
                }
                if target.is_none() {
                    earlier.push((key, size));
                }
            }
        } else if kind == ARRAY {
            let element = word(input)?;
            let count = length(input)?;
            skip(input, element, count)?;
        } else {
            skip(input, kind, 1)?;
        }
    }
    None
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn string(data: &mut Vec<u8>, value: &str) {
        data.extend((value.len() as u64).to_le_bytes());
        data.extend(value.as_bytes());
    }

    pub(crate) fn fixture(window: u32) -> Vec<u8> {
        let mut data = b"GGUF".to_vec();
        data.extend(3_u32.to_le_bytes());
        data.extend(0_u64.to_le_bytes());
        data.extend(4_u64.to_le_bytes());
        string(&mut data, "other.context_length");
        data.extend(4_u32.to_le_bytes());
        data.extend(4096_u32.to_le_bytes());
        string(&mut data, "general.architecture");
        data.extend(STRING.to_le_bytes());
        string(&mut data, "qwen35");
        string(&mut data, "general.tags");
        data.extend(ARRAY.to_le_bytes());
        data.extend(STRING.to_le_bytes());
        data.extend(1_u64.to_le_bytes());
        string(&mut data, "test");
        string(&mut data, "qwen35.context_length");
        data.extend(4_u32.to_le_bytes());
        data.extend(window.to_le_bytes());
        data
    }

    #[test]
    fn uses_the_architecture_specific_window_and_rejects_bad_headers() {
        let data = fixture(262_144);
        assert_eq!(parse(&mut data.as_slice()), Some(262_144));
        for end in 0..data.len() {
            assert_eq!(parse(&mut &data[..end]), None);
        }
        assert_eq!(parse(&mut fixture(0).as_slice()), None);
        assert_eq!(parse(&mut fixture(u32::MAX).as_slice()), None);
    }
}
