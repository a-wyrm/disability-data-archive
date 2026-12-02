import { escapeHtml } from '../utilities/escape_html.js';

export const FEDERAL_OFFICES = [
	{ acronym: 'CDC', org_full: 'Centers for Disease Control and Prevention' },
	{ acronym: 'FDA', org_full: 'Food and Drug Administration' },
	{ acronym: 'NIH', org_full: 'National Institutes of Health' },
	{ acronym: 'EPA', org_full: 'Environmental Protection Agency' },
	{ acronym: 'FBI', org_full: 'Federal Bureau of Investigation' },
	{ acronym: 'NASA', org_full: 'National Aeronautics and Space Administration' },
	{ acronym: 'NOAA', org_full: 'National Oceanic and Atmospheric Administration' },
	{ acronym: 'USDA', org_full: 'United States Department of Agriculture' },
	{ acronym: 'HHS', org_full: 'Department of Health and Human Services' },
	{ acronym: 'DHS', org_full: 'Department of Homeland Security' },
	{ acronym: 'DOJ', org_full: 'Department of Justice' },
	{ acronym: 'DOE', org_full: 'Department of Energy' },
	{ acronym: 'DOL', org_full: 'Department of Labor' },
	{ acronym: 'DOT', org_full: 'Department of Transportation' },
	{ acronym: 'HUD', org_full: 'Department of Housing and Urban Development' },
	{ acronym: 'VA', org_full: 'Department of Veterans Affairs' },
	{ acronym: 'SSA', org_full: 'Social Security Administration' },
	{ acronym: 'FEMA', org_full: 'Federal Emergency Management Agency' },
	{ acronym: 'FCC', org_full: 'Federal Communications Commission' },
	{ acronym: 'FTC', org_full: 'Federal Trade Commission' },
	{ acronym: 'SEC', org_full: 'Securities and Exchange Commission' },
	{ acronym: 'IRS', org_full: 'Internal Revenue Service' },
	{ acronym: 'USPS', org_full: 'United States Postal Service' },
	{ acronym: 'NIST', org_full: 'National Institute of Standards and Technology' },
	{ acronym: 'NSF', org_full: 'National Science Foundation' },
	{ acronym: 'OSHA', org_full: 'Occupational Safety and Health Administration' },
	{ acronym: 'USCB', org_full: 'The United States Census Bureau' },
] as const;

export function FederalOfficesPage(officeCounts: Map<string, number> = new Map()) {
	return `
		<link rel="stylesheet" href="/static/css/office.css">
		<section class="office-page" aria-labelledby="offices-title">
			<div class="office-page-intro">
				<h1 id="offices-title">Federal Offices</h1>
				<p>Browse datasets by federal office or agency.</p>
			</div>
			<div class="office-grid" aria-label="Offices represented in the archive">
				${FEDERAL_OFFICES.map((organization) => `
						<a class="office-card" href="/datasets?org_id=${encodeURIComponent(organization.acronym)}">
							<strong>${escapeHtml(organization.acronym)} <span class="office-count">(${officeCounts.get(organization.acronym) ?? 0} datasets)</span></strong>
							<span>${escapeHtml(organization.org_full)}</span>
						</a>`).join('')}
			</div>
		</section>
	`;
}

export const OfficePage = FederalOfficesPage;