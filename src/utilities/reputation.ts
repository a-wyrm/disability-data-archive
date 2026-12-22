// User reputation tiers, labels, and the gates that depend on them.
//
// Reputation is earned from reviewed work, not from posting volume:
// - approving a dataset in review earns the reviewer REP_FOR_APPROVED_REVIEW
// - another user liking your comment earns you REP_FOR_COMMENT_LIKE per liker
// - a reviewer accepting your dataset suggestion earns you
//   REP_FOR_ACCEPTED_SUGGESTION

export interface ReputationUser {
  reputation: number;
  flag_amount: number;
  is_locked: boolean;
}

export interface UserTier {
  key: string;
  label: string;
  minReputation: number;
}

// Thresholds keep the pre-existing gates: 100 reputation to review or edit
// metadata, and more than 200 to split an artifact grouping.
export const REVIEWER_MIN_REPUTATION = 500;
export const CURATOR_MIN_REPUTATION = 999;

export const REP_FOR_APPROVED_REVIEW = 1;
export const REP_FOR_COMMENT_LIKE = 1;
export const REP_FOR_ACCEPTED_SUGGESTION = 10;

export const USER_TIERS: readonly UserTier[] = [
  { key: 'newcomer', label: 'Newcomer', minReputation: 0 },
  { key: 'contributor', label: 'Contributor', minReputation: 10 },
  { key: 'reviewer', label: 'Reviewer', minReputation: REVIEWER_MIN_REPUTATION },
  { key: 'trusted', label: 'Trusted reviewer', minReputation: 100 },
  { key: 'curator', label: 'Curator', minReputation: CURATOR_MIN_REPUTATION },
];

export function tierForReputation(reputation: number): UserTier {
  const normalized = Number.isFinite(reputation) ? Math.max(0, Math.floor(reputation)) : 0;
  let tier = USER_TIERS[0];
  for (const candidate of USER_TIERS) {
    if (normalized >= candidate.minReputation) {
      tier = candidate;
    }
  }
  return tier;
}

export function nextTierForReputation(reputation: number): UserTier | null {
  const current = tierForReputation(reputation);
  return USER_TIERS.find((tier) => tier.minReputation > current.minReputation) ?? null;
}

export function reputationProgress(reputation: number) {
  const normalized = Number.isFinite(reputation) ? Math.max(0, Math.floor(reputation)) : 0;
  const tier = tierForReputation(normalized);
  const nextTier = nextTierForReputation(normalized);
  const reputationToNextTier = nextTier ? nextTier.minReputation - normalized : 0;
  const progressPercent = nextTier
    ? Math.min(
      100,
      Math.round(((normalized - tier.minReputation) / (nextTier.minReputation - tier.minReputation)) * 100),
    )
    : 100;
  return { tier, nextTier, reputationToNextTier, progressPercent };
}

export function hasFlags(user: ReputationUser | null | undefined): boolean {
  return Boolean(user && user.flag_amount > 0);
}

// The label shown next to a username everywhere a user appears.
export function userTierLabel(user: Pick<ReputationUser, 'reputation'>): string {
  return tierForReputation(user.reputation).label;
}

// Admin-level changes require enough reputation, no flags, and no lock.
export function canMakeAdminChanges(user: ReputationUser | null | undefined): boolean {
  return Boolean(
    user
    && !user.is_locked
    && user.flag_amount === 0
    && user.reputation >= REVIEWER_MIN_REPUTATION,
  );
}

export function canReviewDatasets(user: ReputationUser | null | undefined): boolean {
  return canMakeAdminChanges(user);
}

export function canEditDatasetMetadata(user: ReputationUser | null | undefined): boolean {
  return canMakeAdminChanges(user);
}

export function canSplitArtifacts(user: ReputationUser | null | undefined): boolean {
  return Boolean(
    user
    && !user.is_locked
    && user.flag_amount === 0
    && user.reputation >= CURATOR_MIN_REPUTATION,
  );
}

// Anyone signed in who is not locked may suggest changes or comment, however
// low their reputation. That is how new users earn reputation.
export function canContribute(user: ReputationUser | null | undefined): boolean {
  return Boolean(user && !user.is_locked);
}

export const SUGGESTION_TYPES = ['category', 'tag', 'description', 'general'] as const;
export type SuggestionType = (typeof SUGGESTION_TYPES)[number];

export function isSuggestionType(value: unknown): value is SuggestionType {
  return typeof value === 'string' && (SUGGESTION_TYPES as readonly string[]).includes(value);
}
