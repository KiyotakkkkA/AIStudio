use rusqlite::Row;
use zvs_contract::Timestamp;

use super::columns::json_column;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectRow {
    pub id: String,
    pub name: String,
    pub description: String,
    pub instructions: String,
    pub folder: Option<String>,
    pub folder_trusted: bool,
    pub attached_store_ids: Vec<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl ProjectRow {
    pub const COLUMNS: &str = "id, name, description, instructions, folder, folder_trusted, attached_store_ids, created_at, updated_at";

    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get("id")?,
            name: row.get("name")?,
            description: row.get("description")?,
            instructions: row.get("instructions")?,
            folder: row.get("folder")?,
            folder_trusted: row.get("folder_trusted")?,
            attached_store_ids: json_column(row, "attached_store_ids")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
        })
    }
}
