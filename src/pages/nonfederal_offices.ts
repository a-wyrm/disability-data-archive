import type { Organization } from '../db/db.js';
import { escapeHtml } from '../utilities/escape_html.js';

export function NonFederalOfficesPage(organizations: Organization[], officeCounts: Map<string, number>) {
	return `
		<link rel="stylesheet" href="/static/css/office.css">
		<section class="office-page" aria-labelledby="non-federal-sources-title">
			<div class="office-page-intro">
				<h1 id="non-federal-sources-title">Non-Federal Sources</h1>
				<p>Browse datasets contributed by state, local, academic, nonprofit, and other non-federal organizations.</p>
			</div>
			<div class="office-grid" aria-label="Non-federal dataset sources represented in the archive">
				${organizations.length === 0
					? '<p class="empty">No non-federal sources found.</p>'
					: organizations.map((organization) => `
						<a class="office-card" href="/datasets?org_id=${encodeURIComponent(organization.acronym)}">
							<strong>${escapeHtml(organization.org_full)} <span class="office-count">(${officeCounts.get(organization.acronym) ?? 0} datasets)</span></strong>
							<span>${escapeHtml(organization.acronym)}</span>
						</a>`).join('')}
			</div>
		</section>
	`;
}

export const NonFederalOfficePage = NonFederalOfficesPage;