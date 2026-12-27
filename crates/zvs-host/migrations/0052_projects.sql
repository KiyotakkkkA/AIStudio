CREATE TABLE project (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    folder TEXT,
    attached_store_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(attached_store_ids)),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE memory_next (
    id TEXT PRIMARY KEY NOT NULL,
    scope TEXT NOT NULL,
    conversation_id TEXT REFERENCES conversation(id) ON DELETE CASCADE,
    project_id TEXT REFERENCES project(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    CHECK (
        (scope = 'account' AND conversation_id IS NULL AND project_id IS NULL)
        OR (scope = 'project' AND conversation_id IS NULL AND project_id IS NOT NULL)
        OR (scope = 'conversation' AND conversation_id IS NOT NULL AND project_id IS NULL)
    )
) STRICT;
INSERT INTO memory_next (id, scope, conversation_id, content, source, created_at, updated_at)
SELECT id, scope, conversation_id, content, source, created_at, updated_at FROM memory;
DROP TABLE memory;
ALTER TABLE memory_next RENAME TO memory;
CREATE INDEX memory_conversation_idx ON memory (conversation_id);
CREATE INDEX memory_project_idx ON memory (project_id);
