CREATE TABLE IF NOT EXISTS artifact_change_log (
  change_id SERIAL PRIMARY KEY,
  artifact_id INTEGER NOT NULL REFERENCES disability_artifacts(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  changes JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS artifact_change_log_artifact_changed_at_idx
  ON artifact_change_log (artifact_id, changed_at DESC);
