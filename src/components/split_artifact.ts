import type { DisabilityCategory, Organization } from '../db/db.js';
import { escapeHtml } from '../utilities/escape_html.js';

type DatasetToSplit = {
	dataset_id: number;
	file_name: string;
	org_id: string;
	dataset_date: string | null;
	dataset_description: string | null;
	tags: Array<{ name: string }>;
	disability_kind_cataloged: string[];
	artifacts: Array<{ id: number; file_name: string }>;
};

type SplitArtifactOptions = {
	organizations: Organization[];
	disabilityCategories: DisabilityCategory[];
};

export function SplitArtifact(dataset: DatasetToSplit, options: SplitArtifactOptions) {
	return `
		<details class="split-artifact">
			<summary>Split artifacts into a new grouping</summary>
			<form method="post" action="/datasets/${dataset.dataset_id}/split">
				<label for="split-artifact-ids">Artifacts to move
                    <div>
					<small>Select one or more artifacts.</small>
					</div>
                    <select id="split-artifact-ids" name="artifact_ids" multiple size="5" required>
						${dataset.artifacts.map((artifact) =>
							`<option value="${artifact.id}">${escapeHtml(artifact.file_name)}</option>`
						).join('')}
					</select>
				</label>
				<label for="split-file-name">New artifact grouping name (required)
					<input id="split-file-name" name="file_name" maxlength="512" placeholder="Enter a name" required>
				</label>
				<label for="split-org-id">Source
					<select id="split-org-id" name="org_id">
						<option value="">Keep ${escapeHtml(dataset.org_id)}</option>
						${options.organizations.map((organization) =>
							`<option value="${escapeHtml(organization.acronym)}"${organization.acronym === dataset.org_id ? ' selected' : ''}>${escapeHtml(organization.org_full)} (${escapeHtml(organization.acronym)})</option>`
						).join('')}
					</select>
				</label>
				<label for="split-dataset-date">Dataset date
					<input id="split-dataset-date" name="dataset_date" maxlength="100" value="${escapeHtml(dataset.dataset_date ?? '')}">
				</label>
				<label for="split-tags">Tags <small>(comma-separated)</small>
					<input id="split-tags" name="tags" maxlength="2000" value="${escapeHtml(dataset.tags.map((tag) => tag.name).join(', '))}">
				</label>
				<label for="split-disability-categories">Disability categories
					<small>Select one or more. Leave unselected to keep the current categories.</small>
					<select id="split-disability-categories" name="disability_kind_cataloged" multiple size="5">
						${options.disabilityCategories.map((category) =>
							`<option value="${escapeHtml(category.acronym)}"${dataset.disability_kind_cataloged.includes(category.acronym) ? ' selected' : ''}>${escapeHtml(category.description)}</option>`
						).join('')}
					</select>
				</label>
				<label for="split-description">Description
					<textarea id="split-description" name="description" maxlength="12000">${escapeHtml(dataset.dataset_description ?? '')}</textarea>
				</label>
				<p><small>Optional details default to the existing grouping. Funding amounts stay with their artifacts.</small></p>
				<button type="submit">Create new grouping</button>
			</form>
		</details>
	`;
}
