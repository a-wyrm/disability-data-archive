import { escapeHtml } from "../utilities/escape_html.js";
import type { Organization } from "../db/db.js";
import blurb from "../../static/json/blurbs.json" with {type: "json"};

export function SubmitPage(organizations: Organization[], message = "") {
  const organizationOptions = organizations.map((organization) =>
    `<option value="${escapeHtml(organization.acronym)}">${escapeHtml(organization.org_full)} (${escapeHtml(organization.acronym)})</option>`
  ).join('');

  return `
    <section class="submit-page" aria-labelledby="submit-title">
      <h1 id="submit-title">Submit a dataset or artifact</h1>
      <p class="submit-intro">Share a disability-related dataset or artifact to the archive. Submissions are validated before they are added to the public archive.</p>
      ${message}

      <form class="submit-form" method="post" action="/submit" enctype="multipart/form-data">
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
          <select id="org_id" name="org_id">
            <option value="">Select an organization</option>
            ${organizationOptions}
            <option value="other">Other</option>
          </select>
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
            <input id="file_name" name="file_name" type="text" maxlength="255" autocomplete="off">
          </label>

          <label for="dataset_date">When was the dataset published? <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_date)}</small>
            <br></br>
            <input id="dataset_date" name="dataset_date" type="text" maxlength="100" placeholder="YYYY, YYYY-MM, or YYYY-MM-DD">
          </label>

          <label for="dataset_description">Dataset description <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_description)}</small>
            <br></br>
            <textarea id="dataset_description" name="dataset_description" maxlength="12000" rows="5"></textarea>
          </label>

          <label for="dataset_kind">Dataset access
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_kind)}</small>
            <br></br>
            <select id="dataset_kind" name="dataset_kind">
              <option value="">Select access</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </label>

          <label for="dataset_status">Dataset status
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.dataset_status)}</small>
            <br></br>
            <select id="dataset_status" name="dataset_status">
              <option value="">Select status</option>
              <option value="available">Available</option>
              <option value="study">Study</option>
              <option value="removed">Removed</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>

          <label for="funding">Dataset total funding amount <small>(optional)</small>
            <br></br>
              <small>${escapeHtml(blurb.guidelines_for_submission.funding)}</small>
            <br></br>
            <input id="funding" name="funding" type="number" min="0" step="0.01" value="">
          </label>

          <label for="tags_input">Tags</label>
              <small>${escapeHtml(blurb.guidelines_for_submission.tags)}</small>
            <br></br>
          <div id="tags" aria-live="polite"></div>
          <input id="tags_input" type="text" maxlength="25" autocomplete="off" placeholder="Type a tag and press Enter">

          <label for="artifact-file">File
            <input
              id="artifact-file"
              name="artifact_file"
              type="file"
              accept=".csv,.txt,.md,.json,.xml,.jpg,.jpeg,.png,.gif,.webp,.avif,.tif,.tiff,.pdf,.mp3,.wav,.ogg,.flac,.m4a,.mp4,.webm,.mov,text/csv,application/csv,application/vnd.ms-excel,text/plain,text/markdown,application/json,application/xml,text/xml,image/jpeg,image/png,image/gif,image/webp,image/avif,image/tiff,application/pdf,audio/mpeg,audio/wav,audio/x-wav,audio/ogg,application/ogg,audio/flac,audio/x-flac,audio/mp4,audio/x-m4a,video/mp4,video/webm,video/quicktime"
            >
            <small>Each file may be up to 10 MB.</small>
          </label>
        </div>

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
        const submissionTypeInputs = document.querySelectorAll('input[name="submission_type"]');
        const fileSubmissionFields = document.getElementById('file-submission-fields');
        const urlSubmissionFields = document.getElementById('url-submission-fields');
        const active = [];

        const updateSubmissionFields = () => {
            const isUrl = document.querySelector('input[name="submission_type"]:checked').value === 'url';
            fileSubmissionFields.hidden = isUrl;
            urlSubmissionFields.hidden = !isUrl;
            fileSubmissionFields.querySelectorAll('input, select, textarea').forEach((input) => {
              input.disabled = isUrl;
            });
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
                remove.addEventListener('click', () => {
                    active.splice(active.indexOf(tag), 1);
                    renderChips();
                });

                chip.append(label, remove);
                const hidden = document.createElement('input');
                hidden.type = 'hidden';
                hidden.name = 'tags';
                hidden.value = tag;
                chip.append(hidden);
                tagList.append(chip);
            }
        };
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