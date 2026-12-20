import { escapeHtml, renderCommentText } from '../../utilities/escape_html.js';
import type { DisabilityArtifact, Organization } from '../../db/db.js';
import { getDevRevision } from "../../app.js";
import type { ReviewComment } from '../../db/db.js';
import { TagWrangler } from '../../components/tag_wrangler.js';
import { canMakeAdminChanges, tierForReputation, userTierLabel } from '../../utilities/reputation.js';



function renderComment(comment: ReviewComment, currentUserId: number) {
	const isOwn = comment.user_id === currentUserId;
	const likeControl = isOwn
		? `<span class="comment-like-count" aria-label="${comment.like_count} likes">Likes (${comment.like_count})</span>`
		: `<form method="post" action="/userPages/review_files/comments/${comment.comment_id}/like" class="comment-like-form">
                <button type="submit" aria-pressed="${comment.liked_by_user}">${comment.liked_by_user ? 'Unlike' : 'Like'} (${comment.like_count})</button>
            </form>`;
	return `
        <article class="review-comment">
            <header><strong>${escapeHtml(comment.username)}</strong> <span class="user-label">${escapeHtml(userTierLabel(comment))}</span>
                ${comment.flag_amount > 0 ? '<span class="user-label-flagged">Flagged</span>' : ''}
                <time datetime="${comment.comment_date.toISOString()}">${comment.comment_date.toLocaleString()}</time>
                ${comment.edited_at ? '<span>(edited)</span>' : ''}
            </header>
            <p>${renderCommentText(comment.comment_text)}</p>
            <div class="comment-actions">
                ${likeControl}
                <button type="button" class="comment-reply" data-comment-id="${comment.comment_id}">Reply</button>
                ${isOwn ? `<button type="button" class="comment-edit" data-comment-id="${comment.comment_id}">Edit</button>` : ''}
            </div>
            <form class="comment-edit-form" id="edit-comment-${comment.comment_id}" method="post" action="/userPages/review_files/comments/${comment.comment_id}/edit" hidden>
                <textarea name="comment" required maxlength="5000">${escapeHtml(comment.comment_text)}</textarea>
                <button type="submit">Save edit</button>
            </form>
        </article>`;
}

export function ReviewFilePage(
	artifact: DisabilityArtifact,
	datasetFunding: string | null,
	comments: ReviewComment[],
	currentUserId: number,
	currentUserReputation: number,
	organizations: Organization[],
	tags: string[],
	knownTags: string[],
	message: string,
	currentUserFlagAmount: number = 0,
	currentUserIsLocked: boolean = false,
) {

    // Reviewing is an admin-level change: at least 50 reputation, no flags, not locked.
	const canEdit = canMakeAdminChanges({
		reputation: currentUserReputation,
		flag_amount: currentUserFlagAmount,
		is_locked: currentUserIsLocked,
	});
    
    // Keep approval disabled for temporary organization data until the reviewer selects a valid organization.
	const hasTempOrganizationWarning = message.includes('temp');

    var dataset_date;
    console.log(artifact);
    if (artifact.dataset_date === null) {
        dataset_date = "Unknown";
    }
    else{
        dataset_date = artifact.dataset_date.toString()
    }

	const organizationOptions = organizations.map((organization) =>
		`<option value="${escapeHtml(organization.acronym)}" data-org-full="${escapeHtml(organization.org_full)}" ${organization.acronym === artifact.org_id ? 'selected' : ''}>${escapeHtml(organization.org_full)} (${escapeHtml(organization.acronym)})</option>`
	).join('');
	const originalCreatedAt = artifact.created_at.toISOString();
	const editableFields = `
        <fieldset class="review-edits">
            <legend>Optional metadata edits</legend>
            <p>Original description: ${escapeHtml(artifact.dataset_description ?? 'None')}</p>
            <label for="dataset_description">Description
                <textarea id="dataset_description" name="dataset_description" maxlength="12000">${escapeHtml(artifact.dataset_description ?? '')}</textarea>
            </label>
            <p>Submitted dataset total funding amount: ${escapeHtml(datasetFunding ?? 'Not provided')}</p>
            <label for="funding">Funding amount for this artifact <small>(optional)</small>
                <input id="funding" name="funding" type="number" min="0" step="0.01" value="${escapeHtml(artifact.funding ?? '')}">
            </label>
            <p>Original tags: ${escapeHtml(tags.length ? tags.join(', ') : 'None')}</p>
            ${TagWrangler(tags, knownTags)}

            <p> When the original dataset was published: ${escapeHtml(dataset_date)} </p>
            <label for="dataset_date">Dataset date
                <input id="dataset_date" name="dataset_date" type="text" maxlength="100" placeholder="YYYY, YYYY-MM, or YYYY-MM-DD" value="${escapeHtml(artifact.dataset_date ?? '')}" required>
            </label>

            <p>Submitted at: ${escapeHtml(originalCreatedAt)}</p>

            <p>Original dataset kind: ${escapeHtml(artifact.dataset_kind || 'None')}</p>
            <label for="dataset_kind">Dataset kind
                <select id="dataset_kind" name="dataset_kind" required>
                    <option value="public" ${artifact.dataset_kind === 'public' ? 'selected' : ''}>Public</option>
                    <option value="private" ${artifact.dataset_kind === 'private' ? 'selected' : ''}>Private</option>
                </select>
            </label>
            <p>Original dataset status: ${escapeHtml(artifact.dataset_status || 'None')}</p>
            <label for="dataset_status">Dataset status
                <select id="dataset_status" name="dataset_status" required>
                    ${['available', 'study', 'removed', 'unknown'].map((status) => `<option value="${status}" ${artifact.dataset_status === status ? 'selected' : ''}>${status[0].toUpperCase()}${status.slice(1)}</option>`).join('')}
                </select>
            </label>
            <p>Original organization: ${escapeHtml(artifact.org_id)}</p>
            <label for="org_id">Organization
                <select id="org_id" name="org_id" required>${organizationOptions}</select>
            </label>
            <small>These changes are saved only when you approve this dataset.</small>
            <br>
            <small>${message}</small>
        `
	return `
        <link rel="stylesheet" href="/static/css/user_pages.css">
        <section class="dataset-detail">
            <link rel="stylesheet" href="/static/css/user_pages.css">
            <a class="back-link" href="/userPages/review_list">Back to reviews</a>
            <h2 style="padding-top: 10px;">${escapeHtml(artifact.file_name)}</h2>
            <p>${escapeHtml(artifact.artifact_type)} - ${escapeHtml(artifact.dataset_date ?? 'Date unknown')}</p>
            ${message}
            <div class="artifact-actions">
                <a class="artifact-link" href="${escapeHtml(artifact.file_path)}">Open submitted artifact</a>
            </div>
            <section class="review-comments" aria-labelledby="comments-heading">
                <h3 id="comments-heading">Review comments</h3>
                <p>Your label: <span class="user-label">${escapeHtml(tierForReputation(currentUserReputation).label)}</span> (${currentUserReputation} reputation). Comments other users like earn their authors reputation.</p>
                ${comments.length ? comments.map((comment) => renderComment(comment, currentUserId)).join('') : '<p>No comments yet.</p>'}
                <form method="post" action="/userPages/review_files/${artifact.id}/comments">
                    <label for="comment">Add a comment</label>
                    <textarea id="comment" name="comment" required maxlength="5000" placeholder="Use @username to mention another reviewer"></textarea>
                    <input type="hidden" name="parent_comment_id" id="parent-comment-id">
                    <button type="submit">Comment</button>
                </form>
            </section>
            <form method="post" action="/userPages/review_files/${artifact.id}">
                ${editableFields}
                ${canEdit ? `
                <button id="approve-button" class="decision" name="decision" value="approved" type="submit" ${hasTempOrganizationWarning ? 'disabled' : ''}>Approve</button>
                <button class="decision" name="decision" value="denied" type="submit">Deny</button>` : ''}
            </form>
            <script>
                document.querySelectorAll('.comment-edit').forEach((button) => {
                    button.addEventListener('click', () => {
                        const form = document.getElementById('edit-comment-' + button.dataset.commentId);
                        if (form) form.hidden = !form.hidden;
                    });
                });
                document.querySelectorAll('.comment-reply').forEach((button) => {
                    button.addEventListener('click', () => {
                        document.getElementById('parent-comment-id').value = button.dataset.commentId;
                        document.getElementById('comment').focus();
                    });
                });

                // Re-enable approval when the reviewer selects a valid organization.
                const organizationSelect = document.getElementById('org_id');
                const approveButton = document.getElementById('approve-button');
                if (organizationSelect && approveButton) {
                    organizationSelect.addEventListener('change', () => {
                        const selectedOrganization = organizationSelect.selectedOptions[0];
                        approveButton.disabled = selectedOrganization?.value === 'temp'
                            || selectedOrganization?.dataset.orgFull === 'temp';
                    });
                }
            </script>
        </section>`;
}
