import { escapeHtml } from '../utilities/escape_html.js';

type ArtifactToDelete = {
	id: number;
	file_name: string;
};

export function DeleteFile(datasetId: number, artifact: ArtifactToDelete) {
	return `
		<form class="delete-artifact-form" method="post" action="/datasets/${datasetId}/artifacts/${artifact.id}/delete" onsubmit="return confirm('Delete this artifact permanently?')">
			<button class="secondary" type="submit" aria-label="Delete ${escapeHtml(artifact.file_name)}">Delete</button>
		</form>
	`;
}
