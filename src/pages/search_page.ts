import { escapeHtml } from "../utilities/escape_html.js";
type SearchResult = {
	dataset_id: number;
	file_name: string;
	org_id: string;
	tags: { id: number; name: string }[];
	artifacts: { id: number }[];
};

export function SearchPage(datasets: SearchResult[], searchValue: string) {
	const results = datasets.length === 0
		? `<p class="empty">
			No datasets found for
			<strong>${escapeHtml(searchValue)}</strong>.
		</p>`
		: datasets.map((dataset) => `<article class="dataset-result">
			<h2>
				<a href="/datasets/${dataset.dataset_id}">
					${escapeHtml(dataset.file_name)}
				</a>
			</h2>

			<p>
				${escapeHtml(dataset.org_id)}
			</p>

			<p>
				${dataset.artifacts.length} artifact${dataset.artifacts.length === 1 ? "" : "s"}
			</p>

			${dataset.tags.length > 0 ? `
				<p>
					${dataset.tags.map((tag) => escapeHtml(tag.name)).join(" · ")}
				</p>
			` : ""}
			</article>
		`).join("");

	return `
    <section>
        <h1>Search results</h1>
        ${results}
    </section>`;
}
