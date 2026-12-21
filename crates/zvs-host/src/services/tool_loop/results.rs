//! A reader is advertised only for retained results. Each loop (including a child)
//! owns its buffers, so a reference cannot cross runs or delegate boundaries.
use super::OfferedTool;
use serde_json::{Value, json};
use std::collections::VecDeque;
use std::sync::{Mutex, PoisonError};
use zvs_contract::OfferedToolSource;

pub(crate) const KEY: &str = "tool.result_page";
const MAX_BYTES: usize = 4 * 1024 * 1024;
const MAX_RESULTS: usize = 32;

struct Entry {
    id: usize,
    text: String,
    structured: Option<String>,
}

impl Entry {
    fn bytes(&self) -> usize {
        self.text.len() + self.structured.as_ref().map_or(0, String::len)
    }
}

pub(crate) struct TurnResults {
    name: String,
    entries: Mutex<VecDeque<Entry>>,
}

impl TurnResults {
    pub(super) fn new(offered: &[OfferedTool], deferred: &[OfferedTool]) -> Self {
        let mut name = "tool_result_page".to_owned();
        let mut suffix = 0;
        while offered.iter().chain(deferred).any(|tool| tool.name == name) {
            suffix += 1;
            name = format!("tool_result_page_{suffix}");
        }
        Self {
            name,
            entries: Mutex::default(),
        }
    }

    pub(super) fn name(&self) -> &str {
        &self.name
    }
    pub(super) fn available(&self) -> bool {
        !self
            .entries
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .is_empty()
    }
    pub(crate) fn is_reader(&self, tool: &OfferedTool) -> bool {
        tool.key == KEY && tool.name == self.name
    }
    pub(super) fn reader(&self) -> OfferedTool {
        OfferedTool {
            key: KEY.to_owned(), name: self.name.clone(),
            title: "Чтение части результата".to_owned(),
            description: "Read retained output from this turn without repeating an action. Use zero-based Unicode character offset and length for text (default) or structured JSON. For rows, offset and length count array items. Set path to the array's JSON Pointer (empty for root). If a row is too large, use structured mode. Results expire at turn end or on eviction.".to_owned(),
            parameters: json!({"type":"object","properties":{
                "result":{"type":"integer","minimum":1},
                "mode":{"enum":["text","structured","rows"],"type":"string"},
                "path":{"type":"string"},
                "offset":{"type":"integer","minimum":0},
                "length":{"type":"integer","minimum":1}
            },"required":["result","offset"],"additionalProperties":false}),
            destructive:false, read_only:true, source:OfferedToolSource::Loaded, server:None, plugin:None,
        }
    }

    pub(crate) fn keep(&self, index: usize, text: String, preview: &str) -> Option<String> {
        if text.len() > MAX_BYTES {
            return None;
        }
        let preview = preview.strip_suffix('…').unwrap_or(preview);
        let offset = if text.starts_with(preview) {
            preview.chars().count()
        } else {
            0
        };
        let mut entries = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
        Self::insert(
            &mut entries,
            Entry {
                id: index + 1,
                text,
                structured: None,
            },
        )?;
        Some(format!(
            "[truncated; {} result={} offset={}]",
            self.name,
            index + 1,
            offset
        ))
    }

    fn insert(entries: &mut VecDeque<Entry>, entry: Entry) -> Option<()> {
        let mut total = entries.iter().map(Entry::bytes).sum::<usize>() + entry.bytes();
        while entries.len() >= MAX_RESULTS || total > MAX_BYTES {
            total -= entries.pop_front()?.bytes();
        }
        entries.push_back(entry);
        Some(())
    }

    pub(crate) fn keep_structured(
        &self,
        index: usize,
        data: &Value,
        preview: &str,
    ) -> Option<String> {
        if data.is_null() {
            return None;
        }
        let encoded = serde_json::to_string(data).ok()?;
        if encoded.len() > MAX_BYTES || encoded == preview {
            return None;
        }
        let id = index + 1;
        let mut entries = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
        let position = entries.iter().position(|e| e.id == id);
        let duplicate = position.is_some_and(|p| entries[p].text == encoded);
        let added = if duplicate { 0 } else { encoded.len() };
        if position.is_some_and(|p| entries[p].bytes() + added > MAX_BYTES) {
            return None;
        }
        let mut entry = position
            .and_then(|p| entries.remove(p))
            .unwrap_or_else(|| Entry {
                id,
                text: String::new(),
                structured: None,
            });
        if !duplicate {
            entry.structured = Some(encoded);
        }
        Self::insert(&mut entries, entry)?;
        Some(format!(
            "[{} result={id} mode=structured offset=0; mode=rows for arrays]",
            self.name
        ))
    }

    pub(crate) fn page(&self, args: &Value, limit: usize) -> Option<String> {
        let number = |key: &str| usize::try_from(args.get(key)?.as_u64()?).ok();
        let id = number("result")?;
        let offset = number("offset")?;
        let length = if args.get("length").is_some() {
            number("length")?
        } else {
            limit
        };
        if length == 0 || offset > MAX_BYTES {
            return None;
        }
        let entries = self.entries.lock().unwrap_or_else(PoisonError::into_inner);
        let entry = entries.iter().find(|e| e.id == id)?;
        let mode = args.get("mode").map_or(Some("text"), Value::as_str)?;
        let text = match mode {
            "text" => &entry.text,
            "structured" | "rows" => entry.structured.as_ref().unwrap_or(&entry.text),
            _ => return None,
        };
        if mode == "rows" {
            let data: Value = serde_json::from_str(text).ok()?;
            let path = args.get("path").map_or(Some(""), Value::as_str)?;
            let rows = data.pointer(path)?.as_array()?;
            let mut page = String::from("{\"rows\":[");
            let mut next = offset;
            let mut remaining = limit.saturating_sub(48);
            for row in rows.get(offset..)?.iter().take(length) {
                let encoded = serde_json::to_string(row).ok()?;
                let size = encoded.encode_utf16().count() + 1;
                if size > remaining {
                    break;
                }
                remaining -= size;
                if next > offset {
                    page.push(',');
                }
                page.push_str(&encoded);
                next += 1;
            }
            if next == offset {
                return None;
            }
            page.push(']');
            if next < rows.len() {
                page.push_str(",\"nextOffset\":");
                page.push_str(&next.to_string());
            }
            page.push('}');
            return Some(page);
        }
        let mut chars = text.chars().skip(offset);
        // The host caps responses in UTF-16 units. Reserve space for the cursor.
        let slice: String = chars
            .by_ref()
            .take(length.min(limit.saturating_sub(64) / 2))
            .collect();
        if slice.is_empty() {
            return None;
        }
        if chars.next().is_none() {
            return Some(slice);
        }
        let suffix = if mode == "structured" {
            " mode=structured"
        } else {
            ""
        };
        Some(format!(
            "{slice}\n[next result={id} offset={}{suffix}]",
            offset + slice.chars().count()
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn structured_rows_preserve_text_and_return_bounded_valid_json() {
        let store = TurnResults::new(&[], &[]);
        store.keep(0, "abc🌊".into(), "a").unwrap();
        let data = json!({"a/b":[{"label":"🌊"}, 2, "x".repeat(1000)]});
        store.keep_structured(0, &data, "a").unwrap();
        let mut args = json!({"result":1, "offset":0});
        assert_eq!(store.page(&args, 100).unwrap(), "abc🌊");
        args["mode"] = json!("rows");
        assert!(store.page(&args, 100).is_none());
        args["path"] = json!("/a~1b");
        let page = store.page(&args, 100).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&page).unwrap(),
            json!({"rows":[{"label":"🌊"},2],"nextOffset":2})
        );
        args["offset"] = json!(2);
        assert!(store.page(&args, 100).is_none());
        args["mode"] = json!("structured");
        args["offset"] = json!(0);
        assert!(
            store
                .page(&args, 100)
                .unwrap()
                .ends_with("mode=structured]")
        );
        assert!(
            store
                .keep_structured(1, &json!("x".repeat(MAX_BYTES)), "")
                .is_none()
        );
    }

    #[test]
    fn structured_only_results_support_row_offsets_and_do_not_duplicate_retained_json() {
        let store = TurnResults::new(&[], &[]);
        let data = json!([1, 2, 3]);
        store.keep_structured(0, &data, "summary").unwrap();
        store.keep(1, data.to_string(), "[").unwrap();
        store.keep_structured(1, &data, "[").unwrap();
        for id in [1, 2] {
            let args = json!({"result":id, "mode":"rows", "offset":1, "length":2});
            assert_eq!(store.page(&args, 100).unwrap(), r#"{"rows":[2,3]}"#);
        }
        assert_eq!(
            store
                .entries
                .lock()
                .unwrap()
                .iter()
                .map(Entry::bytes)
                .sum::<usize>(),
            data.to_string().len() * 2
        );
    }

    #[test]
    fn slices_are_local_bounded_and_unicode_safe() {
        let store = TurnResults::new(&[], &[]);
        let args = json!({"result":1,"offset":1,"length":2});
        assert!(!store.available());
        assert!(store.keep(0, "A🌊БC".into(), "A").is_some());
        assert_eq!(
            store.page(&args, 500).unwrap(),
            "🌊Б\n[next result=1 offset=3]"
        );
        assert!(TurnResults::new(&[], &[]).page(&args, 500).is_none());
        assert!(store.keep(1, "x".repeat(MAX_BYTES + 1), "").is_none());
        for i in 1..=MAX_RESULTS {
            store.keep(i, "text".into(), "");
        }
        assert!(store.page(&args, 500).is_none());
    }
}
