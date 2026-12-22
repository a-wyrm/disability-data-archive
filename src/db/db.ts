import { Kysely, PostgresDialect, type ColumnType, type Generated, type JSONColumnType, Selectable, Insertable } from 'kysely';
import pg from 'pg';


export interface TagsTable {
  id: Generated<number>;
  name: string;
  created_at: Generated<Date>;
}

export interface OrgTable {
  id: Generated<number>;
  acronym: string;
  org_full: string;
}

export interface DisabilityCategoryTable {
  id: Generated<number>;
  acronym: string;
  description: string;
}

export interface DisabilityArtifactsTable {
  id: Generated<number>;
  artifact_type: string; // 'csv', 'xlsx', 'image', 'video', 'audio', 'url'
  dataset_id: Generated<number>;
  file_path: string;
  file_name: string;
  org_id: string;
  reviewed: boolean;
  dataset_date: string | null;
  added_at: Generated<Date>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  dataset_description: string | null;
  dataset_kind: string;
  dataset_status: string;
  funding: ColumnType<string | null, string | null | undefined, string | null>;
  disability_kind_cataloged: ColumnType<string | null, string | null | undefined, string | null>;
}

export interface ArtifactGroupingTable {
  dataset_id: Generated<number>;
  file_name: string;
  org_id: string;
  reviewed: boolean;
  dataset_date: string | null;
  added_at: Generated<Date>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  dataset_description: string | null;
  dataset_kind: string | null;
  dataset_status: string | null;
  folder_path: string | null;
  funding: ColumnType<string | null, string | null | undefined, string | null>;
  disability_kind_cataloged: ColumnType<string | null, string | null | undefined, string | null>;
}

// A dataset can have several cataloged disability categories.
export interface ArtifactGroupingDisabilityCategoriesTable {
  dataset_id: number;
  disability_category_id: number;
}

export interface ArtifactTagsTable {
  artifact_id: number;
  tag_id: number;
}

export interface UsersTable {
  user_id: Generated<number>;
  username: string;
  email: string;
  password_hash: string;
  reputation: Generated<number>;
  flag_amount: Generated<number>;
  is_locked: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface UserCookiesTable {
  cookie_id: Generated<number>;
  user_id: number;
  token_hash: string;
  created_at: Generated<Date>;
  expires_at: Date;
}

export interface ArtifactsReviewTable {
  review_id: Generated<number>;
  artifact_id: number;
  user_id: number;
  review_status: 'approved' | 'denied';
  review_ratings: number | null;
}

export interface ReviewCommentsTable {
  comment_id: Generated<number>;
  artifact_id: number;
  parent_comment_id: number | null;
  user_id: number;
  comment_text: string;
  comment_date: Generated<Date>;
  edited_at: Date | null;
}

export interface CommentLikesTable {
  comment_id: number;
  user_id: number;
  created_at: Generated<Date>;
}

export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';
export type SuggestionTypeValue = 'category' | 'tag' | 'description' | 'general';

export interface DatasetSuggestionsTable {
  suggestion_id: Generated<number>;
  dataset_id: number;
  user_id: number;
  suggestion_type: SuggestionTypeValue;
  suggestion_text: string;
  status: Generated<SuggestionStatus>;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  created_at: Generated<Date>;
}

export type ArtifactChange = {
  field: string;
  oldValue: string | null;
  newValue: string | null;
};

// Each artifact keeps its own chronological record, even when a change affects the whole dataset.
export interface ArtifactChangeLogTable {
  change_id: Generated<number>;
  artifact_id: number;
  user_id: number | null;
  changed_at: Generated<Date>;
  changes: JSONColumnType<ArtifactChange[]>;
}

export interface Database {
  tags: TagsTable;
  org_acronym: OrgTable;
  disability_categories: DisabilityCategoryTable;
  disability_artifacts: DisabilityArtifactsTable;
  artifact_grouping: ArtifactGroupingTable;
  artifact_grouping_disability_categories: ArtifactGroupingDisabilityCategoriesTable;
  artifact_tags: ArtifactTagsTable;
  users: UsersTable;
  user_cookies: UserCookiesTable;
  artifacts_review: ArtifactsReviewTable;
  review_comments: ReviewCommentsTable;
  comment_likes: CommentLikesTable;
  dataset_suggestions: DatasetSuggestionsTable;
  artifact_change_log: ArtifactChangeLogTable;
}

export type Tag = Selectable<TagsTable>;
export type NewTag = Insertable<TagsTable>;
export type Organization = Selectable<OrgTable>;
export type DisabilityCategory = Selectable<DisabilityCategoryTable>;

export type DisabilityArtifact = Selectable<DisabilityArtifactsTable>;
export type NewDisabilityArtifact = Insertable<DisabilityArtifactsTable>;
export type User = Selectable<UsersTable>;
export type ReviewComment = Selectable<ReviewCommentsTable> & {
  username: string;
  reputation: number;
  flag_amount: number;
  like_count: number;
  liked_by_user: boolean;
};

export type DatasetSuggestion = Selectable<DatasetSuggestionsTable> & {
  username: string;
  reputation: number;
  flag_amount: number;
  dataset_name?: string;
};

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool }),
});

export async function closeDatabase() {
  await pool.end();
}
