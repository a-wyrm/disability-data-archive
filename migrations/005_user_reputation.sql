-- User reputation: likes on review comments and dataset suggestions.
-- Liking a comment awards its author reputation (see src/utilities/reputation.ts);
-- the (comment_id, user_id) primary key keeps that award to once per liker.

CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id INTEGER NOT NULL REFERENCES review_comments(comment_id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS comment_likes_comment_idx
  ON comment_likes (comment_id);

-- Suggestions from any signed-in user about classifying or describing an
-- existing published dataset. A reviewer accepts or rejects each one;
-- accepting awards the author reputation.
CREATE TABLE IF NOT EXISTS dataset_suggestions (
  suggestion_id SERIAL PRIMARY KEY,
  dataset_id INTEGER NOT NULL REFERENCES artifact_grouping(dataset_id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  suggestion_type VARCHAR(20) NOT NULL CHECK (suggestion_type IN ('category', 'tag', 'description', 'general')),
  suggestion_text TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  reviewed_by INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS dataset_suggestions_status_idx
  ON dataset_suggestions (status, created_at);

CREATE INDEX IF NOT EXISTS dataset_suggestions_dataset_idx
  ON dataset_suggestions (dataset_id, created_at DESC);
