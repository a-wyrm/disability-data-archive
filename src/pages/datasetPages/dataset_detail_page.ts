import { escapeHtml } from "../../utilities/escape_html.js";
import type { DisabilityCategory, Organization } from "../../db/db.js";
import { TagWrangler } from "../../components/tag_wrangler.js";
import { SplitArtifact } from "../../components/split_artifact.js";
import { userTierLabel } from "../../utilities/reputation.js";

export interface DatasetSuggestionView {
	suggestion_id: number;
	suggestion_type: string;
	suggestion_text: string;
	status: string;
	created_at: Date;
	username: string;
	reputation: number;
	flag_amount: number;
}

export interface SuggestionPanel {
	suggestions: DatasetSuggestionView[];
	canSuggest: boolean;
	isLoggedIn: boolean;
}

type DatasetDetail = {
	dataset_id: number;
	file_name: string;
	org_id: string;
	dataset_date: string | null;
	dataset_description: string | null;
	disability_kind_cataloged: string[];
	funding: string | null;
	added_at: Date;
	created_at: Date;
	updated_at: Date;
	tags: { id: number; name: string }[];
	artifacts: Array<{ id: number; artifact_type: string; file_path: string; file_name: string; funding: string | null; dataset_date: string | null }>;
};

type DatasetEditOptions = {
	organizations: Organization[];
	knownTags: string[];
	disabilityCategories: DisabilityCategory[];
};

function formatDate(value: Date) {
	return value.toUTCString();
}

export function DatasetDetailPage(dataset: DatasetDetail, editOptions?: DatasetEditOptions, splitOptions?: Pick<DatasetEditOptions, 'organizations' | 'disabilityCategories'>, suggestionPanel?: SuggestionPanel) {

	//console.log(dataset.added_at);
	//console.log(dataset.updated_at);
	const tags = dataset.tags.length === 0
		? '<span>None</span>'
		: dataset.tags.map((tag) => `<span>${escapeHtml(tag.name)}</span>`).join('');
	const description = dataset.dataset_description
		? `<p>${escapeHtml(dataset.dataset_description)}</p>`
		: '<p>No description provided.</p>';
	const disabilityCategories = dataset.disability_kind_cataloged.length > 0
		? dataset.disability_kind_cataloged
		: ['general'];

	// Render the catalog as a multi-select and retain the dataset's current values for editing.
	const disabilityCategoryOptions = editOptions?.disabilityCategories.map((category) =>
		`<option value="${escapeHtml(category.acronym)}"${disabilityCategories.includes(category.acronym) ? ' selected' : ''}>${escapeHtml(category.description)}</option>`
	).join('') ?? '';
	const source = editOptions
		? `<label for="dataset-source">Source
			<select id="dataset-source" name="org_id" required>
				${editOptions.organizations.map((organization) =>
					`<option value="${escapeHtml(organization.acronym)}"${organization.acronym === dataset.org_id ? ' selected' : ''}>${escapeHtml(organization.org_full)} (${escapeHtml(organization.acronym)})</option>`
				).join('')}
			</select>
		</label>`
		: `<div><dt>Source</dt><dd>${escapeHtml(dataset.org_id)}</dd></div>`;
	
	const isSingle = dataset.artifacts.length === 1;


	const artifactRows = dataset.artifacts.map((artifact) => {

		const isCsv = artifact.artifact_type.toLowerCase() === 'csv' || artifact.file_name.toLowerCase().endsWith('.csv');
		const isPdf = artifact.artifact_type.toLowerCase() === 'pdf' || artifact.file_name.toLowerCase().endsWith('.pdf');
		const isUrl = artifact.artifact_type.toLowerCase() === 'url';

		return `<li><span>${escapeHtml(artifact.file_name)}</span>
			<small>Dataset date: ${escapeHtml(artifact.dataset_date || dataset.dataset_date || 'Unknown')}</small>
			<div class="artifact-actions">
				<a class="artifact-link secondary" href="/datasets/${dataset.dataset_id}/artifacts/${artifact.id}/changes">Change history</a>
				${isCsv ? `<a class="artifact-link" href="/datasets/${dataset.dataset_id}/artifacts/${artifact.id}/view">View CSV</a>` : ''}
				${isPdf ? `<a class="artifact-link" href="/datasets/${dataset.dataset_id}/artifacts/${artifact.id}/view">View PDF</a>` : ''}
				${isUrl
					? `<a class="artifact-link secondary" href="${escapeHtml(artifact.file_path)}" target="_blank" rel="noopener noreferrer">Visit website</a>`
					: `<a class="artifact-link secondary" href="${escapeHtml(artifact.file_path)}" download>Download</a>`}
				${canDeleteArtifacts ? DeleteFile(dataset.dataset_id, artifact) : ''}
			</div></li>`;
	}).join('');

	const datasetAction = isSingle
		? artifactRows
		: `<a class="artifact-link" href="/datasets/${dataset.dataset_id}/download">Download all as ZIP</a>
			<ul class="artifact-list">${artifactRows}</ul>`;

	const suggestionRows = suggestionPanel?.suggestions.length
		? suggestionPanel.suggestions.map((suggestion) => `
			<article class="suggestion-row">
				<p><strong>${escapeHtml(suggestion.suggestion_type)}</strong> &middot; ${escapeHtml(suggestion.status)} &middot; ${escapeHtml(suggestion.username)} <span class="user-label">${escapeHtml(userTierLabel(suggestion))}</span> &middot; ${suggestion.created_at.toLocaleString()}</p>
				<p>${escapeHtml(suggestion.suggestion_text)}</p>
			</article>`).join('')
		: '<p>No suggestions yet.</p>';
	const suggestionForm = !suggestionPanel?.isLoggedIn
		? '<p><a href="/login">Log in</a> to suggest a change to this dataset.</p>'
		: suggestionPanel.canSuggest
			? `<form method="post" action="/datasets/${dataset.dataset_id}/suggestions">
				<label for="suggestion-type">Suggestion type
					<select id="suggestion-type" name="suggestion_type" required>
						<option value="category">Disability category</option>
						<option value="tag">Tag</option>
						<option value="description">Description</option>
						<option value="general">General</option>
					</select>
				</label>
				<label for="suggestion-text">Your suggestion
					<textarea id="suggestion-text" name="suggestion_text" required maxlength="2000" placeholder="Name the category or tag you propose, or explain the change"></textarea>
				</label>
				<button type="submit">Submit suggestion</button>
			</form>`
			: '<p>Your account cannot submit suggestions right now.</p>';
	const suggestionsSection = suggestionPanel
		? `<section class="suggestion-panel" id="suggestions" aria-labelledby="suggestions-heading">
			<h2 id="suggestions-heading">Suggest a change</h2>
			<p>Suggestions from any signed-in user help classify and describe existing datasets. A reviewer who accepts your suggestion earns you reputation.</p>
			${suggestionRows}
			${suggestionForm}
		</section>`
		: '';

	// Link public dataset records to the submission page with this grouping preselected
	return `
		<a class="back-link" href="/datasets">← Back to datasets</a>
		<section class="dataset-detail" aria-labelledby="dataset-title">
			<h1 id="dataset-title">${escapeHtml(dataset.file_name)}</h1>
			<p class="detail-type">${dataset.artifacts.length} artifact${dataset.artifacts.length === 1 ? '' : 's'}</p>

			<div class="detail-grid">
				<div>
					<h2>Dataset information</h2>
					<dl class="detail-list">
						${editOptions ? '' : source}
						<div><dt>Files</dt><dd>${dataset.artifacts.length}</dd></div>
						<div><dt>Dataset date</dt><dd>${escapeHtml(dataset.dataset_date ?? 'Unknown')}</dd></div>
						<div><dt>Funding amount</dt><dd>${escapeHtml(dataset.funding ?? 'Not provided')}</dd></div>
						<div><dt>Disability categories</dt><dd>${escapeHtml(disabilityCategories.join(', '))}</dd></div>
						${editOptions ? '' : `<div><dt>Subject</dt><dd class="detail-tags">${tags}</dd></div>`}
					</dl>
					${editOptions
						? `<form method="post" action="/datasets/${dataset.dataset_id}/metadata">
							<label for="dataset-name">Dataset name
								<input id="dataset-name" name="file_name" value="${escapeHtml(dataset.file_name)}" maxlength="512" required>
							</label>
							${source}
							<h2>Tags</h2>
							${TagWrangler(dataset.tags.map((tag) => tag.name), editOptions.knownTags)}
							<label for="dataset-disability-kind">Disability categories
								<small>Select one or more. If none are selected, the dataset is categorized as general.</small>
								<select id="dataset-disability-kind" name="disability_kind_cataloged" multiple size="5">
									${disabilityCategoryOptions}
									<option value="other">Other</option>
								</select>
							</label>
							<label id="dataset-other-disability-kind-label" for="dataset-other-disability-kind" hidden>Other disability category
								<input id="dataset-other-disability-kind" name="other_disability_kind" maxlength="50">
							</label>
							<h2>Description</h2>
							<label for="dataset-description">Dataset description
								<textarea id="dataset-description" name="description" maxlength="12000">${escapeHtml(dataset.dataset_description ?? '')}</textarea>
							</label>
							<h2>Funding amounts</h2>
							<p>Total funding: ${escapeHtml(dataset.funding ?? 'Not provided')}</p>
							${dataset.artifacts.map((artifact) => `<label for="funding-${artifact.id}">Funding amount for ${escapeHtml(artifact.file_name)}
								<input id="funding-${artifact.id}" name="funding_${artifact.id}" type="number" min="0" step="0.01" value="${escapeHtml(artifact.funding ?? '')}">
							</label>`).join('')}
							<h2>Artifact dates</h2>
							<p>Leave an artifact date blank to use the dataset grouping date (${escapeHtml(dataset.dataset_date ?? 'Unknown')}).</p>
							${dataset.artifacts.map((artifact) => `<label for="dataset-date-${artifact.id}">Date for ${escapeHtml(artifact.file_name)}
								<input id="dataset-date-${artifact.id}" name="dataset_date_${artifact.id}" type="text" maxlength="100" placeholder="YYYY, YYYY-MM, or YYYY-MM-DD" value="${escapeHtml(artifact.dataset_date ?? '')}">
							</label>`).join('')}
							<button type="submit">Save changes</button>
						</form>
						<!-- Reveal custom category entry only when the user selects "Other". -->
						<script>
							const disabilityKindSelect = document.getElementById('dataset-disability-kind');
							const otherDisabilityKindLabel = document.getElementById('dataset-other-disability-kind-label');
							const otherDisabilityKindInput = document.getElementById('dataset-other-disability-kind');
							disabilityKindSelect.addEventListener('change', () => {
								const isOther = [...disabilityKindSelect.selectedOptions].some((option) => option.value === 'other');
								otherDisabilityKindLabel.hidden = !isOther;
								otherDisabilityKindInput.required = isOther;
								if (!isOther) otherDisabilityKindInput.value = '';
							});
						</script>`
						: description}
					${editOptions ? '' : `<h2>Subject</h2><p class="detail-tags">${tags}</p>`}
				</div>
				<div>
					<h2>Archive record</h2>
					<dl class="detail-list">
						<div><dt>Added</dt><dd>${formatDate(dataset.added_at)}</dd></div>
						<div><dt>Last updated</dt><dd>${formatDate(dataset.updated_at)}</dd></div>
					</dl>
					${splitOptions ? SplitArtifact(dataset, splitOptions) : ''}
				</div>
			</div>

			<div class="artifact-actions">${datasetAction}</div>
			${`<p><a class="artifact-link" href="/submit?dataset_id=${dataset.dataset_id}">Want to add to this artifact?</a></p>`}
			${suggestionsSection}
		</section>
	`;
}