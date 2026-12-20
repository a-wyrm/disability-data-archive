import { escapeHtml } from '../../utilities/escape_html.js';
import type { DatasetSuggestion } from '../../db/db.js';
import { userTierLabel } from '../../utilities/reputation.js';

function suggestionRow(suggestion: DatasetSuggestion, canReview: boolean, showDataset: boolean) {
  const dataset = showDataset && suggestion.dataset_name
    ? `<p><a href="/datasets/${suggestion.dataset_id}">${escapeHtml(suggestion.dataset_name)}</a></p>`
    : '';
  const actions = canReview && suggestion.status === 'pending'
    ? `<form method="post" action="/suggestions/${suggestion.suggestion_id}/review" class="suggestion-review-actions">
        <button type="submit" name="decision" value="accepted">Accept (+10 rep to author)</button>
        <button type="submit" name="decision" value="rejected">Reject</button>
      </form>`
    : '';
  return `
    <article class="record-row suggestion-row">
      <div>
        <h3>${escapeHtml(suggestion.suggestion_type)} suggestion</h3>
        ${dataset}
        <p>${escapeHtml(suggestion.suggestion_text)}</p>
        <p>${escapeHtml(suggestion.username)} <span class="user-label">${escapeHtml(userTierLabel(suggestion))}</span> &middot; ${escapeHtml(suggestion.status)} &middot; ${suggestion.created_at.toLocaleString()}</p>
      </div>
      ${actions}
    </article>`;
}

export function SuggestionsPage(pending: DatasetSuggestion[], own: DatasetSuggestion[], canReview: boolean) {
  const pendingRows = pending.length === 0
    ? '<p class="empty">There are no pending suggestions.</p>'
    : pending.map((suggestion) => suggestionRow(suggestion, canReview, true)).join('');
  const ownRows = own.length === 0
    ? '<p class="empty">You have not made any suggestions yet. Suggest a correction from a dataset page to start earning reputation.</p>'
    : own.map((suggestion) => suggestionRow(suggestion, false, true)).join('');

  return `
  <link rel="stylesheet" href="/static/css/user_pages.css">
  <section class="page-intro">
    <div>
      <h1>Suggestions</h1>
      <p>Any signed-in user can suggest how to classify or describe existing datasets. Reviewers accept helpful suggestions, and the author earns reputation.</p>
      ${canReview
        ? '<p>You can review pending suggestions below.</p>'
        : '<p>You need at least 50 reputation and no flags on your account to review suggestions.</p>'}
    </div>
  </section>
  <section aria-labelledby="pending-heading">
    <h2 id="pending-heading">Pending suggestions</h2>
    <div class="record-list">${pendingRows}</div>
  </section>
  <section aria-labelledby="own-heading">
    <h2 id="own-heading">Your suggestions</h2>
    <div class="record-list">${ownRows}</div>
  </section>`;
}
