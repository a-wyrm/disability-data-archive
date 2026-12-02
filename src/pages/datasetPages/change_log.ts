import type { ArtifactChange } from '../../db/db.js';
import { escapeHtml } from '../../utilities/escape_html.js';

type ArtifactChangeEntry = {
	change_id: number;
	changed_at: Date;
	changes: ArtifactChange[];
	username: string | null;
};

type ArtifactChangeLog = {
	artifact: {
		id: number;
		file_name: string;
		dataset_name: string;
	};
	changes: ArtifactChangeEntry[];
};

export function ArtifactChangeLogPage(log: ArtifactChangeLog) {
	const entries = log.changes.length === 0
		? '<p>No change history has been recorded for this artifact yet.</p>'
		: log.changes.map((entry) => `
			<article>
				<header>
					<time datetime="${entry.changed_at.toISOString()}">${escapeHtml(entry.changed_at.toUTCString())}</time>
					${entry.username ? `by ${escapeHtml(entry.username)}` : ''}
				</header>
				<ul>
					${entry.changes.map((change) => `
						<li><strong>${escapeHtml(change.field)}:</strong>
							${escapeHtml(change.oldValue ?? 'None')}
							<span aria-hidden="true">→</span>
							${escapeHtml(change.newValue ?? 'None')}
						</li>`).join('')}
				</ul>
			</article>`).join('');

	return `
		<a class="back-link" href="/datasets">Back to datasets</a>
		<section aria-labelledby="change-log-title">
			<h1 id="change-log-title">Change history</h1>
			<p>${escapeHtml(log.artifact.dataset_name)} — ${escapeHtml(log.artifact.file_name)}</p>
			${entries}
		</section>
	`;
}