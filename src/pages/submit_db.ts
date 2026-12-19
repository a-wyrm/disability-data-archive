import { escapeHtml } from "../utilities/escape_html.js";
import type { DisabilityCategory, Organization } from "../db/db.js";
import { findArtifactGroup } from "../db/db_functions.js";
import blurb from "../../static/json/blurbs.json" with {type: "json"};
import { DatasetSelector } from "../components/dataset_selector.js";
import { group } from "node:console";

// Define the grouping values needed by the submission selector
export type DatasetOption = {
	dataset_id: number;
	file_name: string;
	org_id: string;
	dataset_date: string | null;
	dataset_description: string | null;
	dataset_kind: string | null;
	dataset_status: string | null;
	funding: string | null;
	tags: string[];
	disability_kind_cataloged: string[];
};

// Render submission fields with available groupings and any dataset selected from its detail page
export function SubmitPage(
  organizations: Organization[],
  message = "",
  datasets: DatasetOption[] = [],
  selectedDatasetId?: string,
  artifact_grouping?: any | null,
  disabilityCategories: DisabilityCategory[] = [],
) {
  
  // Select the grouping organization and retain a fallback when its acronym is no longer listed
  const groupedOrganization = artifact_grouping?.org_id ?? '';
  const hasOrganizationOption = organizations.some((organization) => organization.acronym === groupedOrganization);
  const organizationOptions = organizations.map((organization) =>
    `<option value="${escapeHtml(organization.acronym)}"${organization.acronym === groupedOrganization ? ' selected' : ''}>${escapeHtml(organization.org_full)} (${escapeHtml(organization.acronym)})</option>`
  ).join('');


  // Prefill and lock the dataset name when adding to an existing grouping
  const groupedFileName = artifact_grouping?.file_name ?? '';

  const groupedYear = artifact_grouping?.dataset_date ?? '';
  const groupedDescription = artifact_grouping?.dataset_description ?? '';

  const groupedKind = artifact_grouping?.dataset_kind ?? '';
  const lowever = groupedKind.toLowerCase();
  
  const groupedStatus = artifact_grouping?.dataset_status ?? '';
  const groupedFunding = artifact_grouping?.funding ?? '';
  const groupedTags = artifact_grouping?.tags?.map((tag: { name: string; }) => tag.name) ?? [];
  // Default newly submitted groupings to the general catalog entry.
  const groupedDisabilityCategories: string[] = artifact_grouping?.disability_kind_cataloged ?? ['general'];
  const disabilityCategoryOptions = disabilityCategories.map((category) =>
    `<option value="${escapeHtml(category.acronym)}"${groupedDisabilityCategories.includes(category.acronym) ? ' selected' : ''}>${escapeHtml(category.description)}</option>`
  ).join('');

  return `
    <section class="submit-page" aria-labelledby="submit-title">
      <h1 id="submit-title">Submit a dataset or artifact</h1>
      <p class="submit-intro">Share a disability-related dataset or artifact to the archive. Submissions are validated before they are added to the public archive.</p>
      ${message}

      <form class="submit-form" method="post" action="/submit" enctype="multipart/form-data">
        <p>
          ${DatasetSelector(datasets, selectedDatasetId)}
        </p>

        <fieldset>
          <legend>What are you submitting?</legend>
          <small>${escapeHtml(blurb.guidelines_for_submission.kind_of_submission)}</small>
          <br></br>
          <label><input type="radio" name="submission_type" value="files" checked> Files</label>
          <label><input type="radio" name="submission_type" value="url"> Website URL</label>
        </fieldset>

        <label for="org_id">Organization or source
          <br></br>
          <small>${escapeHtml(blurb.guidelines_for_submission.source_of_data)}</small>
          <br></br>

          <select id="org_id" name="org_id"${artifact_grouping ? ' disabled' : ''}>
            ${artifact_grouping && !hasOrganizationOption ? `<option value="${escapeHtml(groupedOrganization)}" selected>${escapeHtml(groupedOrganization)}</option>` : ''}
            ${artifact_grouping ? '' : '<option value="">Select an organization</option>'}
            ${organizationOptions}
            ${artifact_grouping ? '' : '<option value="other">Other</option>'}
          </select>
          <!-- Mirror the disabled organization select because disabled fields are not submitted -->
          <input type="hidden" name="org_id" data-group-organization value="${escapeHtml(groupedOrganization)}"${artifact_grouping ? '' : ' disabled'}>

        </label>


        <label id="other-org-full-label" for="other_org_full" hidden>Full organization name
          <br></br>
          <small>${escapeHtml(blurb.guidelines_for_submission.other_org_full)}</small>
          <br></br>
          <input id="other_org_full" name="other_org_full" type="text" maxlength="300" autocomplete="organization">
        </label>

        <label id="other-org-acronym-label" for="other_org_acronym" hidden>Organization Acronym
          <br></br>
          <small>${escapeHtml(blurb.guidelines_for_submission.other_org_full)}</small>
          <br></br>
          <input id="other_org_acronym" name="other_org_acronym" type="text" maxlength="50">
        </label>

        <div id="file-submission-fields">
          <label for="file_name">Dataset or artifact name
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.file_name)}</small>
            <br></br>

            <input id="file_name" name="file_name" type="text" maxlength="255" autocomplete="off" value="${escapeHtml(groupedFileName)}"
            ${artifact_grouping ? ' disabled' : ''}>
          </label>

          <label for="dataset_date">When was the dataset published? <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_date)}</small>
            <br></br>
            
            <input id="dataset_date" name="dataset_date" type="text" maxlength="100" placeholder="YYYY, YYYY-MM, or YYYY-MM-DD" value="${escapeHtml(groupedYear)}"
            ${artifact_grouping ? ' disabled' : ''}>
          </label>

          <label for="dataset_description">Dataset description <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_description)}</small>
            <br></br>

            <textarea id="dataset_description" name="dataset_description" maxlength="12000" rows="5">${escapeHtml(groupedDescription)}</textarea
            ${artifact_grouping ? ' disabled' : ''}>
          </label>

          <label for="dataset_kind">Dataset access
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_kind)}</small>
            <br></br>
            <select id="dataset_kind" name="dataset_kind">
              <option value="">Select access</option>
              <option value="public"${groupedKind === 'public' ? ' selected' : ''}>Public</option>
              <option value="private"${groupedKind === 'private' ? ' selected' : ''}>Private</option>
              <option value="unknown"${groupedKind === 'unknown' ? ' selected' : ''}>Unknown</option>
            </select>
          </label>

          <label for="dataset_status">Dataset status
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_status)}</small>
            <br></br>
            <select id="dataset_status" name="dataset_status">
              <option value="">Select status</option>
              <option value="available"${groupedStatus === 'available' ? ' selected' : ''}>Available</option>
              <option value="partial"${groupedStatus === 'partial' ? ' selected' : ''}>Partial</option>
              <option value="study"${groupedStatus === 'study' ? ' selected' : ''}>Study</option>
              <option value="removed"${groupedStatus === 'removed' ? ' selected' : ''}>Removed</option>
              <option value="unknown"${groupedStatus === 'unknown' ? ' selected' : ''}>Unknown</option>
            </select>
          </label>

          <label for="funding">Dataset total funding amount <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.funding)}</small>
            <br></br>
            
            <input id="funding" name="funding" type="number" min="0" step="0.01" value="${escapeHtml(groupedFunding)}"></input
            ${artifact_grouping ? ' disabled' : ''}>
          </label>

          <label for="tags_input">Tags</label>
              <small>${escapeHtml(blurb.guidelines_for_submission.tags)}</small>
            <br></br>
          <div id="tags" data-tags="${escapeHtml(JSON.stringify(groupedTags))}" aria-live="polite"></div>
          <input id="tags_input" type="text" maxlength="25" autocomplete="off" placeholder="Type a tag and press Enter">

          <label for="artifact-file">File
            <input
              id="artifact-file"
              name="artifact_file"
              type="file"
              accept=".sas7bdat,.csv,.txt,.md,.json,.xml,.jpg,.jpeg,.png,.gif,.webp,.avif,.tif,.tiff,.pdf,.mp3,.wav,.ogg,.flac,.m4a,.mp4,.webm,.mov,text/csv,application/csv,application/vnd.ms-excel,text/plain,text/markdown,application/json,application/xml,text/xml,image/jpeg,image/png,image/gif,image/webp,image/avif,image/tiff,application/pdf,audio/mpeg,audio/wav,audio/x-wav,audio/ogg,application/ogg,audio/flac,audio/x-flac,audio/mp4,audio/x-m4a,video/mp4,video/webm,video/quicktime"
            >
            <small>Each file may be up to 150 MB.</small>
          </label>
        </div>

        <!-- Keep disability categories available for both file and URL submissions. -->
        <label for="disability_kind_cataloged">Disability categories
          <br></br>
          <small>Select one or more categories. If none are selected, the dataset is categorized as general.</small>
          <br></br>
          <select id="disability_kind_cataloged" name="disability_kind_cataloged" multiple size="5">
            ${disabilityCategoryOptions}
            <option value="other"${groupedDisabilityCategories.includes('other') ? ' selected' : ''}>Other</option>
          </select>
        </label>
        <label id="other-disability-kind-label" for="other_disability_kind" hidden>Other disability category
          <input id="other_disability_kind" name="other_disability_kind" type="text" maxlength="50">
        </label>

        <div id="url-submission-fields" hidden>
          <label for="website_url">Website URL
            <input id="website_url" name="website_url" type="url" maxlength="512" placeholder="https://example.com/data">
          </label>
          <fieldset>
            <legend>Would you like a volunteer to download files from this URL manually? <b>Only select this option if the URL links to a data source directly.</b></legend>
            <label><input type="radio" name="manual_download" value="yes"> Yes</label>
            <label><input type="radio" name="manual_download" value="no"> No</label>
          </fieldset>
        </div>

        <label class="submit-honeypot" aria-hidden="true">Leave this field blank
          <input name="website" type="text" tabindex="-1" autocomplete="off">
        </label>

        <button type="submit">Submit for review</button>

      </form>

      <script>
        const tagsInput = document.getElementById('tags_input');
        const tagList = document.getElementById('tags');
        const organizationSelect = document.getElementById('org_id');
        const otherOrganizationFullLabel = document.getElementById('other-org-full-label');
        const otherOrganizationAcronymLabel = document.getElementById('other-org-acronym-label');
        const otherOrganizationInput = document.getElementById('other_org_full');
        const otherOrganizationAcronymInput = document.getElementById('other_org_acronym');
        const disabilityCategorySelect = document.getElementById('disability_kind_cataloged');
        const otherDisabilityCategoryLabel = document.getElementById('other-disability-kind-label');
        const otherDisabilityCategoryInput = document.getElementById('other_disability_kind');
        const submissionTypeInputs = document.querySelectorAll('input[name="submission_type"]');
        const fileSubmissionFields = document.getElementById('file-submission-fields');
        const urlSubmissionFields = document.getElementById('url-submission-fields');
        const datasetMetadataFieldIds = ['dataset_description', 'dataset_kind', 'dataset_status', 'funding', 'tags_input', 'disability_kind_cataloged', 'other_disability_kind'];
        
        const selectedDatasetId = document.querySelector('input[name="target_dataset_id"]');
        const datasetGroupOrganization = document.querySelector('[data-group-organization]');
        const fileNameInput = document.getElementById('file_name');
        const yearInput = document.getElementById('dataset_date');

        const active = JSON.parse(tagList.dataset.tags || '[]');

        // Keep grouping-controlled fields locked when the submission type changes
        const updateSubmissionFields = () => {
            const isUrl = document.querySelector('input[name="submission_type"]:checked').value === 'url';
            const hasSelectedDataset = selectedDatasetId.value.trim() !== '';
            fileSubmissionFields.hidden = isUrl;
            urlSubmissionFields.hidden = !isUrl;
            fileSubmissionFields.querySelectorAll('input, select, textarea').forEach((input) => {
              input.disabled = isUrl || (hasSelectedDataset && (input.id === 'file_name' || input.id === 'dataset_date' || input.id === 'dataset_description' || datasetMetadataFieldIds.includes(input.id)));
            });
            disabilityCategorySelect.disabled = hasSelectedDataset;
            otherDisabilityCategoryInput.disabled = hasSelectedDataset;
            organizationSelect.disabled = hasSelectedDataset;
            datasetGroupOrganization.disabled = !hasSelectedDataset;
            urlSubmissionFields.querySelectorAll('input').forEach((input) => {
              input.disabled = !isUrl;
              if (input.type === 'url') input.required = isUrl;
            });
            urlSubmissionFields.querySelectorAll('input[name="manual_download"]').forEach((input) => {
              input.required = isUrl;
            });
        };

        submissionTypeInputs.forEach((input) => input.addEventListener('change', updateSubmissionFields));
        updateSubmissionFields();

        organizationSelect.addEventListener('change', function () {
            const isOther = organizationSelect.value === 'other';
            otherOrganizationFullLabel.hidden = !isOther;
            otherOrganizationAcronymLabel.hidden = !isOther;
            otherOrganizationInput.required = isOther;
            otherOrganizationAcronymInput.required = isOther;
            if (!isOther) {
              otherOrganizationInput.value = '';
              otherOrganizationAcronymInput.value = '';
            }
        });

        // Show the custom category field only when "Other" is selected.
        const updateOtherDisabilityCategory = () => {
            const isOther = [...disabilityCategorySelect.selectedOptions].some((option) => option.value === 'other');
            otherDisabilityCategoryLabel.hidden = !isOther;
            otherDisabilityCategoryInput.required = isOther;
            if (!isOther) otherDisabilityCategoryInput.value = '';
        };
        disabilityCategorySelect.addEventListener('change', updateOtherDisabilityCategory);
        updateOtherDisabilityCategory();

        // Lock the source and dataset name to the selected grouping while preserving their submitted values
        document.addEventListener('dataset-group-selection', (event) => {
            const organizationId = event.detail.organizationId;
            const hasSelectedDataset = selectedDatasetId.value.trim() !== '';
            datasetGroupOrganization.value = hasSelectedDataset ? organizationId : '';
            fileNameInput.value = hasSelectedDataset ? event.detail.fileName : '';
            yearInput.value = hasSelectedDataset ? event.detail.yearInput : '';
            document.getElementById('dataset_description').value = hasSelectedDataset ? event.detail.metadata.description : '';
            document.getElementById('dataset_kind').value = hasSelectedDataset ? event.detail.metadata.kind : '';
            document.getElementById('dataset_status').value = hasSelectedDataset ? event.detail.metadata.status : '';
            document.getElementById('funding').value = hasSelectedDataset ? event.detail.metadata.funding : '';
            active.splice(0, active.length, ...(hasSelectedDataset ? event.detail.metadata.tags : []));
            const selectedCategories = hasSelectedDataset ? event.detail.metadata.disabilityKindCataloged : ['general'];
            [...disabilityCategorySelect.options].forEach((option) => {
              option.selected = selectedCategories.includes(option.value);
            });
            updateOtherDisabilityCategory();

            if (hasSelectedDataset) {
              organizationSelect.value = organizationId;
              organizationSelect.dispatchEvent(new Event('change', { bubbles: true }));
            }
            updateSubmissionFields();
            renderChips();
        });

        tagsInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                const tag = tagsInput.value.trim();
                if (!tag || active.includes(tag)) return;

                active.push(tag);
                tagsInput.value = '';
                renderChips();
            
            }

        });

        const renderChips = () => {
            tagList.textContent = '';
            for (const tag of active) {
                const chip = document.createElement('span');
                chip.className = 'badge react';
                chip.style = 'padding-right: 5px;';

                const label = document.createElement('span');
                label.className = 'filter-chip_label';
                label.textContent = tag;

                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'filter-chip_remove';
                remove.setAttribute('aria-label', 'Remove ' + tag + ' tag');
                remove.textContent = 'x';
                if (!tagsInput.disabled) {
                    remove.addEventListener('click', () => {
                        active.splice(active.indexOf(tag), 1);
                        renderChips();
                    });
                } else {
                    remove.disabled = true;
                }

                chip.append(label, remove);
                const hidden = document.createElement('input');
                hidden.type = 'hidden';
                hidden.name = 'tags';
                hidden.value = tag;
                chip.append(hidden);
                tagList.append(chip);
            }
        };
        renderChips();
      </script>

    </section>
  `;
}

export function submitError(message: string) {
  return `<p class="form-message error" role="alert">${escapeHtml(message)}</p>`;
}

export function submitSuccess() {
  return `<p class="form-message success" role="status">Thank you. Your submission was received and is awaiting review.</p>`;
}