use serde_json::{Value, json};
use zvs_contract::UntrustedTextDto;

use super::forge::Item;
use crate::integrations::common::clip;

const BODY_MAX: usize = 8000;
fn untrusted(text: &str) -> UntrustedTextDto {
    UntrustedTextDto::new(clip(text, BODY_MAX))
}

pub fn item_payload(repository: &str, item: &Item) -> Value {
    json!({
        "untrusted": true,
        "repository": repository,
        "number": item.number,
        "title": untrusted(&item.title),
        "body": untrusted(&item.body),
        "state": item.state,
        "author": item.author,
        "url": item.url,
        "labels": item.labels,
        "head": item.head,
        "base": item.base,
        "createdAt": item.created_at,
        "updatedAt": item.updated_at,
    })
}
