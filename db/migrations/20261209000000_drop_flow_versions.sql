-- Version history removed (owner 2026-12-09): the app stays lean and the
-- canvas keeps its own in-memory undo (Cmd/Ctrl+Z). Drops the trigger that
-- wrote a version on every save, its helper functions, and the table.
DROP TRIGGER IF EXISTS flow_versions_keep ON flows;
DROP FUNCTION IF EXISTS flow_versions_keep();
DROP FUNCTION IF EXISTS flow_versions_content(jsonb, jsonb);
DROP TABLE IF EXISTS flow_versions;
