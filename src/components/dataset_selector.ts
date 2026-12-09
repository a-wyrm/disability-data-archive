import { escapeHtml } from "../utilities/escape_html.js";
import { DatasetOption } from "../pages/submit_db.js"


// Render a searchable selector whose hidden value identifies the published dataset receiving the addition
export function DatasetSelector(datasets: DatasetOption[], selectedDatasetId?: string) {

	// Match a requested id against the published options before rendering it as selected
	const selectedDataset = datasets.find((dataset) => String(dataset.dataset_id) === selectedDatasetId);

	// Render each public grouping as a searchable result
	const options = datasets.map((dataset) => `
	<button type="button" role="option" data-dataset-id="${dataset.dataset_id}" data-dataset-name="${escapeHtml(dataset.file_name)}" data-organization-id="${escapeHtml(dataset.org_id)}" data-dataset-date="${escapeHtml(dataset.dataset_date ?? '')}" data-dataset-description="${escapeHtml(dataset.dataset_description ?? '')}" data-dataset-kind="${escapeHtml(dataset.dataset_kind ?? '')}" data-dataset-status="${escapeHtml(dataset.dataset_status ?? '')}" data-funding="${escapeHtml(dataset.funding ?? '')}" data-tags="${escapeHtml(JSON.stringify(dataset.tags))}" data-disability-kind-cataloged="${escapeHtml(JSON.stringify(dataset.disability_kind_cataloged))}">
			${escapeHtml(dataset.file_name)}
		</button>`).join('');

	return `
		<div class="dataset-selector" data-dataset-selector>
			<label for="dataset-selector-search">Add to an existing dataset <small>(optional)</small>
				<input id="dataset-selector-search" type="search" autocomplete="off" placeholder="Search dataset names" aria-controls="dataset-selector-options">
			</label>
			<input type="hidden" name="target_dataset_id" value="${selectedDataset?.dataset_id ?? ''}">
			<div data-dataset-selector-selection aria-live="polite"${selectedDataset ? '' : ' hidden'}>
				<span>${selectedDataset ? escapeHtml(selectedDataset.file_name) : ''}</span>
				<button type="button" data-dataset-selector-clear aria-label="Remove selected dataset">×</button>
			</div>
			<div id="dataset-selector-options" role="listbox" aria-label="Matching datasets" hidden>
				${options}
				<p data-dataset-selector-empty hidden>No matching datasets</p>
			</div>
		</div>
		<script>
			// Filter dataset choices and show results only while a search is active
			const datasetSelector = document.querySelector('[data-dataset-selector]');
			if (datasetSelector) {
				const search = datasetSelector.querySelector('input[type="search"]');
				const selectedId = datasetSelector.querySelector('input[name="target_dataset_id"]');
				const selection = datasetSelector.querySelector('[data-dataset-selector-selection]');
				const selectionName = selection.querySelector('span');
				const optionsList = datasetSelector.querySelector('[role="listbox"]');
				const noResults = datasetSelector.querySelector('[data-dataset-selector-empty]');
				const choices = [...datasetSelector.querySelectorAll('[role="option"]')];

				// Display matching options as the user types and hide the list for an empty query
				search.addEventListener('input', () => {
					const query = search.value.trim().toLocaleLowerCase();
					let matchCount = 0;
					choices.forEach((choice) => {
						const matches = query.length > 0 && choice.dataset.datasetName.toLocaleLowerCase().includes(query);
						choice.hidden = !matches;
						if (matches) matchCount += 1;
					});
					noResults.hidden = !query || matchCount > 0;
					optionsList.hidden = !query;
				});

				// Save a chosen grouping, display its name, and close the result list
				choices.forEach((choice) => choice.addEventListener('click', () => {
					selectedId.value = choice.dataset.datasetId;
					selectionName.textContent = choice.dataset.datasetName;
					selection.hidden = false;
					search.value = '';
					optionsList.hidden = true;

					// Notify the submission form so it can lock the matching organization
					document.dispatchEvent(new CustomEvent('dataset-group-selection', {
						detail: {
							organizationId: choice.dataset.organizationId,
							fileName: choice.dataset.datasetName,
							yearInput: choice.dataset.datasetDate,
							metadata: {
								description: choice.dataset.datasetDescription,
								kind: choice.dataset.datasetKind,
								status: choice.dataset.datasetStatus,
								funding: choice.dataset.funding,
								tags: JSON.parse(choice.dataset.tags),
								disabilityKindCataloged: JSON.parse(choice.dataset.disabilityKindCataloged),
							},
						},
					}));
				}));

				// Clear the grouping selection so the form creates a new dataset instead
				datasetSelector.querySelector('[data-dataset-selector-clear]').addEventListener('click', () => {
					selectedId.value = '';
					selectionName.textContent = '';
					selection.hidden = true;
					search.focus();
					// Notify the submission form so the organization can be changed again
					document.dispatchEvent(new CustomEvent('dataset-group-selection', {
						detail: { organizationId: null, fileName: null, yearInput: null, },
					}));
				});
			}
		</script>
	`;
}
