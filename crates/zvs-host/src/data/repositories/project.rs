use rusqlite::{Connection, OptionalExtension, params};

use crate::data::schema::ProjectRow;
use crate::data::schema::columns::json_text;

pub struct ProjectRepository<'c> {
    connection: &'c Connection,
}

impl<'c> ProjectRepository<'c> {
    pub const fn new(connection: &'c Connection) -> Self {
        Self { connection }
    }

    pub fn list(&self) -> rusqlite::Result<Vec<ProjectRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM project ORDER BY created_at DESC, id DESC",
                ProjectRow::COLUMNS
            ))?
            .query_map([], ProjectRow::from_row)?
            .collect()
    }

    pub fn get(&self, id: &str) -> rusqlite::Result<Option<ProjectRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM project WHERE id = ?1",
                ProjectRow::COLUMNS
            ))?
            .query_row([id], ProjectRow::from_row)
            .optional()
    }

    pub fn of_conversation(&self, conversation_id: &str) -> rusqlite::Result<Option<ProjectRow>> {
        self.connection
            .prepare_cached(&format!(
                "SELECT {} FROM project \
                 WHERE id = (SELECT project_id FROM conversation WHERE id = ?1)",
                ProjectRow::COLUMNS
            ))?
            .query_row([conversation_id], ProjectRow::from_row)
            .optional()
    }

    pub fn conversations(&self, id: &str) -> rusqlite::Result<Vec<String>> {
        self.connection
            .prepare_cached("SELECT id FROM conversation WHERE project_id = ?1 ORDER BY id")?
            .query_map([id], |row| row.get(0))?
            .collect()
    }

    pub fn save(&self, row: &ProjectRow) -> rusqlite::Result<ProjectRow> {
        self.connection
            .prepare_cached(&format!(
                "INSERT INTO project ({columns}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) \
                 ON CONFLICT (id) DO UPDATE SET name = excluded.name, \
                 description = excluded.description, instructions = excluded.instructions, \
                 folder = excluded.folder, \
                 folder_trusted = excluded.folder_trusted, attached_store_ids = excluded.attached_store_ids, \
                 updated_at = excluded.updated_at RETURNING {columns}",
                columns = ProjectRow::COLUMNS
            ))?
            .query_row(
                params![
                    row.id,
                    row.name,
                    row.description,
                    row.instructions,
                    row.folder,
                    row.folder_trusted,
                    json_text(&row.attached_store_ids)?,
                    row.created_at,
                    row.updated_at,
                ],
                ProjectRow::from_row,
            )
    }

    pub fn remove(&self, id: &str) -> rusqlite::Result<bool> {
        Ok(self
            .connection
            .prepare_cached("DELETE FROM project WHERE id = ?1")?
            .execute([id])?
            > 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::Repositories;
    use crate::data::schema::MemoryRow;
    use crate::testing::temporary_database;
    use zvs_contract::{MemoryScope, MemorySource};

    fn project(id: &str, created_at: i64) -> ProjectRow {
        ProjectRow {
            id: id.to_owned(),
            name: format!("Project {id}"),
            description: String::new(),
            instructions: String::new(),
            folder: None,
            folder_trusted: true,
            attached_store_ids: vec!["s1".to_owned()],
            created_at,
            updated_at: created_at,
        }
    }

    #[test]
    fn a_project_saves_lists_and_takes_its_facts_with_it() {
        let database = temporary_database();
        database
            .with_connection(|connection| {
                let repositories = Repositories::new(connection);
                let store = &repositories.projects;
                store.save(&project("p1", 1))?;
                store.save(&project("p2", 2))?;
                let edited = store.save(&ProjectRow {
                    name: "Renamed".to_owned(),
                    folder: Some("D:\\work".to_owned()),
                    updated_at: 9,
                    ..project("p1", 1)
                })?;
                assert_eq!(edited.name, "Renamed");
                assert_eq!(edited.created_at, 1);
                assert_eq!(store.get("p1")?, Some(edited));
                assert_eq!(
                    store
                        .list()?
                        .iter()
                        .map(|row| row.id.as_str())
                        .collect::<Vec<_>>(),
                    ["p2", "p1"]
                );
                let fact = MemoryRow {
                    id: "m1".to_owned(),
                    scope: MemoryScope::Project,
                    conversation_id: None,
                    project_id: Some("p1".to_owned()),
                    content: "Uses pnpm".to_owned(),
                    source: MemorySource::Model,
                    created_at: 1,
                    updated_at: 1,
                };
                repositories.memory.create(&fact)?;
                assert_eq!(repositories.memory.list_project("p1")?.len(), 1);
                assert!(repositories.memory.list_project("p2")?.is_empty());
                assert!(store.remove("p1")?);
                assert!(!store.remove("p1")?);
                assert!(repositories.memory.find("m1")?.is_none());
                Ok(())
            })
            .expect("project rows");
    }
}
