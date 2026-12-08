-- runs on every startup, so everything here has to be safe to run twice.
-- for changes to tables that already exist on the live db (init_db only builds an empty db)

-- ATL-8: store uploaded files in the db (Render's disk gets wiped on every deploy)
ALTER TABLE documents ADD COLUMN IF NOT EXISTS content_type TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_data BYTEA;
ALTER TABLE documents DROP COLUMN IF EXISTS file_path;
