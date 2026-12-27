ALTER TABLE project ADD COLUMN folder_trusted INTEGER NOT NULL DEFAULT 1 CHECK (folder_trusted IN (0, 1));
