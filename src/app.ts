import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { statSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import unzipper from 'unzipper';
import 'dotenv/config';


// Azure 
import { BlobServiceClient } from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';

// components
import { Header } from './components/header.js';
import { addArtifactsToDataset, createArtifactGroup, createDatasetSuggestion, createReviewComment, createUser, findArtifactGroup,
        findArtifactWithTags, findPendingArtifact, findUserByLogin, getAllArtifacts,
        getAllTags, getDatasetSuggestions, getDisabilityCategories, getHomeStats, getOrganizations, getPendingArtifactTags, getPendingArtifacts, getPendingSuggestions, getPublishedDatasetOptions,
        getArtifactChangeLog, getReviewComments, getUserById, getUserPasswordHash, getUserSuggestions, resolveOrganization, reviewArtifact, reviewDatasetSuggestion, searchArtifacts,
        resolveDisabilityCategories, splitArtifactGroup, toggleCommentLike, updateDatasetMetadata, updateReviewComment, updateUserPassword, updateUserProfile } from './db/db_functions.js';
import { escapeHtml } from "./utilities/escape_html.js";
import { clearSession, getSession, hashPassword, setSessionCookie, verifyPassword } from './utilities/auth.js';
import { canContribute, canEditDatasetMetadata, canMakeAdminChanges, canSplitArtifacts, isSuggestionType } from './utilities/reputation.js';

// pages
import { DatasetPage, type DatasetFilters } from './pages/dataset_page.js';
import { DatasetDetailPage } from './pages/datasetPages/dataset_detail_page.js';
import { ArtifactChangeLogPage } from './pages/datasetPages/change_log.js';
import { AboutPage } from './pages/about.js';
import { SearchPage } from './pages/search_page.js';
import { SubmitPage, submitError, submitSuccess } from './pages/submit_db.js';
import { CsvViewer } from './components/data-interaction/csv_viewer.js';
import { PdfViewer } from './components/data-interaction/pdf_viewer.js';
import { CreateAccountPage, accountError } from './pages/userPages/create_account.js';
import { LoginPage, loginError } from './pages/userPages/login.js';
import { ReviewListPage } from './pages/userPages/review_list.js';
import { ReviewFilePage } from './pages/userPages/review_files.js';
import { ManageAccountPage } from './pages/userPages/manage_account.js';
import { SuggestionsPage } from './pages/userPages/suggestions.js';
import { HomePage } from './pages/home.js';
import { FederalOfficesPage, FEDERAL_OFFICES } from './pages/federal_offices.js';
import { NonFederalOfficesPage } from './pages/nonfederal_offices.js';
import { Archiver } from 'archiver';


// upload stuff
const USE_LOCAL_STORAGE = process.env.USE_LOCAL_STORAGE?.toLowerCase() !== 'false';
const uploadDirectory = resolve(process.env.UPLOAD_DIRECTORY ?? 'uploads');
const CONTAINER_NAME = process.env.BLOB_CONTAINER_NAME ?? 'uploads';

function parseFundingAmount(value: unknown): string | null | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const amount = value.trim();
  if (!amount) {
    return null;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    return undefined;
  }
  const integerPart = amount.split('.')[0].replace(/^0+(?=\d)/, '');
  if (integerPart.length > 17) {
    return undefined;
  }
  return `${integerPart}${amount.includes('.') ? `.${amount.split('.')[1]}` : ''}`;
}

let blobServiceClient: BlobServiceClient | null = null;

if (!USE_LOCAL_STORAGE) {
  const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;
  if (!accountName) {
    throw new Error('AZURE_STORAGE_ACCOUNT_NAME is required when USE_LOCAL_STORAGE is false');
  }
  
  const accountUrl = `https://${accountName}.blob.core.windows.net`;
  blobServiceClient = new BlobServiceClient(accountUrl, new DefaultAzureCredential());
}


export async function uploadFile(content: Buffer | string, extension: string){

  const storedName = `${randomUUID()}${extension}`;

  // if local storage is being used
  if (USE_LOCAL_STORAGE) {

    await mkdir(uploadDirectory, { recursive: true });
    const storedPath = join(uploadDirectory, storedName);
    await writeFile(storedPath, content, { flag: 'wx' });

    return {
      storedName, filePath: `/uploads/${storedName}` 
    };
  } 

  // Azure
  else {

    if (!blobServiceClient) {
      throw new Error('Blob service client is not initialized');
    }

    const containerClient = blobServiceClient.getContainerClient(CONTAINER_NAME);

    // Ensure container exists
    try {
      await containerClient.createIfNotExists();
    } 
    catch (error) {
      console.error('Failed to create container:', error);
      throw error;
    }

    // Upload blob
    const blockBlobClient = containerClient.getBlockBlobClient(storedName);
    const bufferContent = typeof content === 'string' ? Buffer.from(content) : content;

    const uploadOptions = extension.toLowerCase() === '.pdf'
      ? { blobHTTPHeaders: { blobContentType: 'application/pdf' } }
      : {};
    await blockBlobClient.upload(bufferContent, bufferContent.length, uploadOptions);

    // Return the blob URL
    const blobUrl = blockBlobClient.url;
    return {
      storedName,
      filePath: blobUrl, // Full blob URL for Azure Storage
    };
  }
}

// delete files
export async function deleteFile(storedName: string) {
  if (USE_LOCAL_STORAGE) {

    const filePath = join(uploadDirectory, storedName);
    await unlink(filePath);
  } 
  else {
    if (!blobServiceClient) {
      throw new Error('Blob service client is not initialized');
    }

    const containerClient = blobServiceClient.getContainerClient(CONTAINER_NAME);
    const blockBlobClient = containerClient.getBlockBlobClient(storedName);
    await blockBlobClient.delete();
  }
}

const maxUploadBytes = 10 * 1024 * 1024;
const allowedExtensions = new Map([
  ['.csv', { type: 'csv', mimeTypes: ['text/csv', 'application/csv', 'application/vnd.ms-excel'] }],
  ['.txt', { type: 'text', mimeTypes: ['text/plain'] }],
  ['.md', { type: 'text', mimeTypes: ['text/markdown', 'text/plain'] }],
  ['.json', { type: 'text', mimeTypes: ['application/json'] }],
  ['.xml', { type: 'text', mimeTypes: ['application/xml', 'text/xml'] }],

  ['.jpg', { type: 'image', mimeTypes: ['image/jpeg'] }],
  ['.jpeg', { type: 'image', mimeTypes: ['image/jpeg'] }],
  ['.png', { type: 'image', mimeTypes: ['image/png'] }],
  ['.gif', { type: 'image', mimeTypes: ['image/gif'] }],
  ['.webp', { type: 'image', mimeTypes: ['image/webp'] }],
  ['.avif', { type: 'image', mimeTypes: ['image/avif'] }],
  ['.tif', { type: 'image', mimeTypes: ['image/tiff'] }],
  ['.tiff', { type: 'image', mimeTypes: ['image/tiff'] }],

  ['.pdf', { type: 'pdf', mimeTypes: ['application/pdf'] }],
]);

// upload multiple files when a group of files is uploaded
async function getUploadedArtifacts(files: File[]) {
  const uploads: Array<{ name: string; extension: string; type: string; content: Buffer }> = [];
  for (const file of files) {
    const originalName = file.name.replaceAll('\\', '/').split('/').pop() ?? '';
    const extension = originalName.slice(originalName.lastIndexOf('.')).toLowerCase();
    console.log("EXTENSION: ", extension);

    // if the file is a zip file we need to split it into its separate files and check each file for its extension and size
    if (extension === '.zip') {
      const directory = await unzipper.Open.buffer(Buffer.from(await file.arrayBuffer()));
      for (const entry of directory.files) {
        if (entry.type !== 'File') { 
          continue;
        }
        const entryName = entry.path.replaceAll('\\', '/');
        const pathParts = entryName.split('/');
        if (pathParts.some((part) => part === '..') || entryName.startsWith('/')) {
          continue;
        }
        if (pathParts.some((part) => part.startsWith('.') || part === '__MACOSX')) {
          continue;
        }
        const entryExtension = entryName.slice(entryName.lastIndexOf('.')).toLowerCase();
        const allowed = allowedExtensions.get(entryExtension);
        if (!allowed) throw new Error('ZIP contains an unsupported file type.');
        const content = await entry.buffer();
        if (content.length === 0 || content.length > maxUploadBytes) {
          throw new Error('ZIP contains an invalid or oversized file.');
        }
        uploads.push({ name: basename(entryName), extension: entryExtension, type: allowed.type, content });
      }
      continue;
    }
    const allowed = allowedExtensions.get(extension);
    if (!allowed || !allowed.mimeTypes.includes(file.type.toLowerCase())) {
      throw new Error('Only CSV, JPG, PNG, and ZIP files with a matching file type are accepted.');
    }
    const content = Buffer.from(await file.arrayBuffer());
    if (content.length === 0 || content.length > maxUploadBytes || (allowed.type === 'csv' && content.includes(0))) {
      throw new Error('The uploaded file is invalid or oversized.');
    }
    uploads.push({ name: originalName, extension, type: allowed.type, content });
  }
  if (uploads.length === 0) throw new Error('The upload did not contain any supported files.');
  return uploads;
}

const submissionAttempts = new Map<string, number[]>();
type ArtifactRecord = Awaited<ReturnType<typeof getAllArtifacts>>[number];


function recordRows(records: ArtifactRecord[]) {
  return records.length === 0
    ? '<p class="empty">No artifacts found.</p>'
    : records.map((record) => {
      const isCsv = record.artifact_type.toLowerCase() === 'csv'
        || record.file_name.toLowerCase().endsWith('.csv');
      const isPdf = record.artifact_type.toLowerCase() === 'pdf'
        || record.file_name.toLowerCase().endsWith('.pdf');
      const artifactUrl = isCsv || isPdf
        ? `/datasets/${record.dataset_id}/artifacts/${record.id}/view`
        : record.file_path;

      return `
        <article class="record-row">
          <div>
            <h2>${escapeHtml(record.file_name)}</h2>
            <p>${escapeHtml(record.org_id)} · ${escapeHtml(record.artifact_type)}</p>
          </div>
          <a href="${escapeHtml(artifactUrl)}">Open artifact</a>
        </article>
      `;
    }).join('');
}



// HTMX stuff
type Variables = { isHtmx: boolean };
export const app = new Hono<{ Variables: Variables }>();
app.use('*', async (c, next) => {
  c.set('isHtmx', c.req.header('HX-Request') === 'true');
  await next();
});

// CSS sheets need to be re-rendered on pages when they are updated
// this code block syncs the most recent version of the css files to display the most recent version
const devStart = Date.now().toString();
const stylesheetPaths = ['./static/css/styles.css', './static/css/csv_viewer.css', './static/css/pdf_viewer.css', './static/css/header_styles.css', './static/css/user_pages.css'];
export function getDevRevision() {
  const stylesheetRevisions = stylesheetPaths
    .map((stylesheetPath) => statSync(stylesheetPath).mtimeMs)
    .join('-');
  return `${devStart}-${stylesheetRevisions}`;
}


function checkAuth(result: string | undefined) {
  if (result != null) {
    return true;
  }

  return false;
}

// static files
app.use('/static/*', serveStatic({ root: './' }));
if (USE_LOCAL_STORAGE) {
  const rewriteUploadPath = (path: string) => path.replace(/^\/uploads/, '');
  app.use('/uploads/*', serveStatic({
    root: uploadDirectory,
    rewriteRequestPath: rewriteUploadPath,
  }));
  const uploadFallbackDirectory = process.env.UPLOAD_FALLBACK_DIRECTORY;
  if (uploadFallbackDirectory) {
    app.use('/uploads/*', serveStatic({
      root: resolve(uploadFallbackDirectory),
      rewriteRequestPath: rewriteUploadPath,
    }));
  }
}
app.get('/__dev/revision', (c) => c.text(getDevRevision()));

// The function that actually lays out the html content
// includes the skip main content field
function layout(content: string, isAuthenticated: boolean) {
  return `
  <!doctype html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <link rel="icon" href="/static/disability-pride-flag.png"></link>
        <title>Disability Data Archive</title>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@picocss/pico@2.1.1/css/pico.min.css"
        >
        <link rel="stylesheet" href="/static/css/styles.css">
    </head>
    <body>
        <a class="skip-link" href="#main-content">Skip to main content</a>
        ${Header(isAuthenticated)}
        <main id="main-content" class="container" tabindex="-1">
        ${content}
        </main>
    </body>
    </html>
    <script>
      (() => {
        const revision = '${getDevRevision()}';
        setInterval(async () => {
          try {
            const response = await fetch('/__dev/revision', { cache: 'no-store' });
            if ((await response.text()) !== revision) window.location.reload();
          } 
          catch {
            // The server may be restarting after a source change.
          }
        }, 500);
      })();
    </script>`;
}

app.get('/', async (c) => {
  const session = await getSession(c);
  const res = checkAuth(session?.token);

  return c.html(layout(HomePage(await getHomeStats()), res));
});

// search
app.get("/search", async (c) => {

  // search context can change especially for the db filtering
	const searchValue = c.req.query("q") ?? "";

  const session = await getSession(c);
  const res = checkAuth(session?.token);

  // search for the grouping with the individual artifact ids
  const artifacts = await searchArtifacts(searchValue);
  const datasetIds = [...new Set(artifacts.map((artifact) => artifact.dataset_id))];
  const results = (await Promise.all(datasetIds.map((datasetId) => findArtifactGroup(datasetId)))).filter((dataset): dataset is NonNullable<typeof dataset> => dataset !== null);

  return c.html(layout(SearchPage(results, searchValue), res));
});

app.get('/offices', async (c) => {
  const session = await getSession(c);
  const artifacts = await getAllArtifacts();
  const officeCounts = new Map<string, number>();
  for (const artifact of artifacts) {
    officeCounts.set(artifact.org_id, (officeCounts.get(artifact.org_id) ?? 0) + 1);
  }
  return c.html(layout(FederalOfficesPage(officeCounts), checkAuth(session?.token)));
});

app.get('/non-federal-offices', async (c) => {
  const session = await getSession(c);
  const [organizations, artifacts] = await Promise.all([getOrganizations(), getAllArtifacts()]);
  const federalAcronyms = new Set(FEDERAL_OFFICES.map((office) => office.acronym));
  const nonFederalOrganizations = organizations.filter((organization) =>
    organization.acronym !== 'temp'
    && organization.org_full !== 'temp'
    && !federalAcronyms.has(organization.acronym as (typeof FEDERAL_OFFICES)[number]['acronym'])
  );
  const officeCounts = new Map<string, number>();
  for (const artifact of artifacts) {
    officeCounts.set(artifact.org_id, (officeCounts.get(artifact.org_id) ?? 0) + 1);
  }
  return c.html(layout(NonFederalOfficesPage(nonFederalOrganizations, officeCounts), checkAuth(session?.token)));
});


app.get('/datasets', async (c) => {
  const artifacts = await getAllArtifacts();

  const groupedArtifacts = [...new Map(artifacts.map((artifact) => [artifact.dataset_id, artifact])).values()]
    .map((artifact) => ({
      ...artifact,
      id: artifact.dataset_id,
      dataset_date: artifact.grouping_dataset_date,
      file_name: artifact.grouping_file_name,
      representative_id: artifact.id,
    }));



  // get counts of each artifact in grouping
	const agencyCounts = new Map<string, number>();
	for (const dataset of artifacts) {
    agencyCounts.set(String(dataset.dataset_id), (agencyCounts.get(String(dataset.dataset_id)) ?? 0) + 1);
	}

  const taggedArtifacts = await Promise.all(groupedArtifacts.map((artifact) => findArtifactWithTags(Number(artifact.representative_id))));

  // map artifacts to their tags
  const tagsByArtifactId = new Map(
    taggedArtifacts.filter((artifact): artifact is NonNullable<typeof artifact> => artifact !== null).map((artifact) => [artifact.id, artifact.tags.map((tag) => tag.name)])
  );

  const rawFrom = Number(c.req.query('from'));
  const rawTo = Number(c.req.query('to'));
  const rawPage = Number(c.req.query('page'));
  const rawRecent = c.req.query('recent');
  const organizations = await getOrganizations();

  // The filter value is the same acronym stored in disability_artifacts.org_id.
  const normalizeOrganization = (value: string) => value.trim().toLocaleLowerCase();
  const selectedOrganizationId = c.req.query('org_id')?.trim()
    || c.req.query('org_name')?.trim()
    || undefined;


  //search tags
  const selectedTags = (c.req.query('tag') ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

  const filters: DatasetFilters = {
    tag: selectedTags[0],
    org_name: selectedOrganizationId,
    from: Number.isInteger(rawFrom) ? rawFrom : undefined,
    to: Number.isInteger(rawTo) ? rawTo : undefined,
    page: Number.isInteger(rawPage) && rawPage > 0 ? rawPage : undefined,
    recent: rawRecent === 'week' || rawRecent === 'month' || rawRecent === 'quarter' || rawRecent === 'year'
      ? rawRecent
      : undefined,
  };

  // dict for converting things to milliseconds
  const recentMilliseconds = {
    week: 7 * 24 * 60 * 60 * 1000,
    month: 30 * 24 * 60 * 60 * 1000,
    quarter: 90 * 24 * 60 * 60 * 1000,
    year: 365 * 24 * 60 * 60 * 1000,
  };

  const filteredRecords = groupedArtifacts.filter((record) => {

    // get matching tag
    const recordTags = tagsByArtifactId.get(record.representative_id) ?? [];
    const matchingTag = selectedTags.length === 0 || selectedTags.some((tag) => recordTags.includes(tag));

    // Match the selected agency directly against the artifact's org_id.
    // if there isn't a matching agency (!selectedOrganization) just skip, otherwise check if the dataset names are the same 
    const matchingAgency = !selectedOrganizationId || normalizeOrganization(record.org_id) === normalizeOrganization(selectedOrganizationId);
    const publishedYear = Number.parseInt(record.dataset_date ?? '', 10) || 0;
    const afterStart = filters.from === undefined || publishedYear >= filters.from;
    const beforeEnd = filters.to === undefined || publishedYear <= filters.to;
    const matchingRecent = !filters.recent || Date.now() - new Date(record.updated_at).getTime() <= recentMilliseconds[filters.recent];
    return matchingTag && matchingAgency && afterStart && beforeEnd && matchingRecent;
  });

  // send the filtered records, filters, and options to the dataset page
  // filters are the start, end, recency, agency, and year they were published
  // specifically, the artifacts dataset and organization db
  // because id is generated by the db we pass unknown to parameter 1
  const session = await getSession(c);
  const res = checkAuth(session?.token);;
  return c.html(layout(await DatasetPage(
    filteredRecords as unknown as Parameters<typeof DatasetPage>[0],
    filters,
    { allDatasets: groupedArtifacts as unknown as Parameters<typeof DatasetPage>[0], organizations},
    agencyCounts
  ), res));
});

// show dataset with specific id
app.get('/datasets/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) {
    return c.notFound();
  }

  const dataset = await findArtifactGroup(id);
  if (!dataset) {
    return c.notFound();
  }

  const session = await getSession(c);
  const res = checkAuth(session?.token);
  const user = session ? await getUserById(session.userId) : undefined;
  const canEditMetadata = canEditDatasetMetadata(user);
  const editOptions = canEditMetadata
    ? await Promise.all([getOrganizations(), getAllTags(), getDisabilityCategories()])
      .then(([organizations, knownTags, disabilityCategories]) => ({ organizations, knownTags, disabilityCategories }))
    : undefined;
  const userCanSplitArtifacts = canSplitArtifacts(user) && dataset.artifacts.length > 1;
  const splitOptions = userCanSplitArtifacts
    ? await Promise.all([getOrganizations(), getDisabilityCategories()])
      .then(([organizations, disabilityCategories]) => ({ organizations, disabilityCategories }))
    : undefined;
  const suggestions = await getDatasetSuggestions(id);

  return c.html(layout(DatasetDetailPage(dataset, editOptions, splitOptions, {
    suggestions,
    canSuggest: canContribute(user),
    isLoggedIn: Boolean(session),
  }), res));
});

app.post('/datasets/:id/split', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const user = await getUserById(session.userId);
  if (!canSplitArtifacts(user)) {
    return c.text('You do not have enough reputation to split artifact groupings.', 403);
  }

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) {
    return c.notFound();
  }

  const dataset = await findArtifactGroup(id);
  if (!dataset) {
    return c.notFound();
  }

  const body = await c.req.parseBody({ all: true });
  const artifactIdValues = (Array.isArray(body.artifact_ids) ? body.artifact_ids : [body.artifact_ids])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim());
  const artifactIds = artifactIdValues.map((value) => /^\d+$/.test(value) ? Number(value) : NaN);
  const fileName = typeof body.file_name === 'string' ? body.file_name.trim() : '';
  const requestedOrgId = typeof body.org_id === 'string' ? body.org_id.trim() : '';
  const orgId = requestedOrgId || dataset.org_id;
  const requestedDate = typeof body.dataset_date === 'string' ? body.dataset_date.trim() : '';
  const datasetDate = requestedDate || dataset.dataset_date;
  const requestedDescription = typeof body.description === 'string' ? body.description.trim() : '';
  const description = requestedDescription || dataset.dataset_description;
  const tagsValue = typeof body.tags === 'string' ? body.tags : '';
  const parsedTags = [...new Set(tagsValue.split(',').map((tag) => tag.trim()).filter(Boolean))];
  const tags = parsedTags.length > 0 ? parsedTags : dataset.tags.map((tag) => tag.name);
  const categoryValues = (Array.isArray(body.disability_kind_cataloged) ? body.disability_kind_cataloged : [body.disability_kind_cataloged])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean);
  const categories = [...new Set(categoryValues.length > 0 ? categoryValues : dataset.disability_kind_cataloged)];
  const [organizations, availableCategories] = await Promise.all([getOrganizations(), getDisabilityCategories()]);

  if (!fileName || fileName.length > 512
    || artifactIds.length === 0 || artifactIds.some((artifactId) => !Number.isInteger(artifactId) || artifactId < 1)
    || new Set(artifactIds).size !== artifactIds.length || artifactIds.length >= dataset.artifacts.length
    || !organizations.some((organization) => organization.acronym === orgId)
    || (datasetDate !== null && datasetDate.length > 100)
    || (description !== null && description.length > 12000)
    || tagsValue.length > 2000 || tags.some((tag) => tag.length > 25) || tags.length > 80
    || categories.length > 80 || categories.some((category) => category.length > 50)
    || categories.some((category) => !availableCategories.some((available) => available.acronym === category))) {
    return c.text('The artifact grouping split is invalid.', 400);
  }

  const newDatasetId = await splitArtifactGroup(id, session.userId, {
    artifactIds,
    file_name: fileName,
    org_id: orgId,
    dataset_date: datasetDate,
    dataset_description: description,
    funding: dataset.funding,
    tags,
    disability_kind_cataloged: categories,
  });
  if (newDatasetId === null) {
    return c.text('The selected artifacts could not be split from this grouping.', 400);
  }

  return c.redirect(`/datasets/${newDatasetId}`);
});

app.post('/datasets/:id/metadata', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const user = await getUserById(session.userId);
  if (!canEditDatasetMetadata(user)) {
    return c.text('You do not have enough reputation to edit dataset descriptions.', 403);
  }

  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) {
    return c.notFound();
  }

  const body = await c.req.parseBody({ all: true });
  const fileName = typeof body.file_name === 'string' ? body.file_name.trim() : '';
  const orgId = typeof body.org_id === 'string' ? body.org_id.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : null;
  const tagsValue = typeof body.tags === 'string' ? body.tags : '';
  const rawTags = tagsValue.split(',').map((tag) => tag.trim()).filter(Boolean);
  const tags = [...new Set(rawTags)];

  // Parse the multi-select and treat an empty selection as the default general category
  const selectedCategoryValues = (Array.isArray(body.disability_kind_cataloged) ? body.disability_kind_cataloged : [body.disability_kind_cataloged])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean);
  const selectedCategories = selectedCategoryValues.length > 0 ? selectedCategoryValues : ['general'];
  const otherDisabilityCategory = typeof body.other_disability_kind === 'string'
    ? body.other_disability_kind.trim()
    : '';
  const [organizations, dataset] = await Promise.all([getOrganizations(), findArtifactGroup(id)]);
  
  if (!dataset) {
    return c.notFound();
  }

  const validOrganization = organizations.some((organization) => organization.acronym === orgId);
  const fundingByArtifact = dataset?.artifacts.map((artifact) => ({
    id: artifact.id,
    funding: parseFundingAmount(body[`funding_${artifact.id}`]),
  })) ?? [];

  if (!fileName || fileName.length > 512 || !validOrganization
    || description === null || description.length > 12000
    || fundingByArtifact.some((artifact) => artifact.funding === undefined)
    || tagsValue.length > 2000 || rawTags.some((tag) => tag.length > 25) || tags.length > 80
    || selectedCategories.length > 80 || selectedCategories.some((category) => category.length > 50)
    || otherDisabilityCategory.length > 50) {
    return c.text('The dataset metadata is invalid.', 400);
  }

  // Resolve custom categories through the shared catalog before saving the edit.
  const disabilityKindCataloged = await resolveDisabilityCategories(selectedCategories, otherDisabilityCategory || null);
  if (!disabilityKindCataloged) {
    return c.text('Select valid disability categories and provide a name for "Other".', 400);
  }

  if (!await updateDatasetMetadata(id, session.userId, {
    file_name: fileName,
    org_id: orgId,
    dataset_description: description || null,
    tags,
    disability_kind_cataloged: disabilityKindCataloged,
    fundingByArtifact: fundingByArtifact.map((artifact) => ({
      id: artifact.id,
      funding: artifact.funding ?? null,
    })),
  }))
  {
    return c.notFound();
  }

  return c.redirect(`/datasets/${id}`);
});

app.get('/datasets/:datasetId/artifacts/:artifactId/changes', async (c) => {
  const datasetId = Number(c.req.param('datasetId'));
  const artifactId = Number(c.req.param('artifactId'));
  if (!Number.isInteger(datasetId) || datasetId < 1 || !Number.isInteger(artifactId) || artifactId < 1) {
    return c.notFound();
  }

  // The history is public, while the query itself excludes artifacts not yet published.
  const log = await getArtifactChangeLog(datasetId, artifactId);
  if (!log) {
    return c.notFound();
  }

  const session = await getSession(c);
  return c.html(layout(ArtifactChangeLogPage(log), checkAuth(session?.token)));
});

app.get('/datasets/:datasetId/artifacts/:id/view', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) {
    return c.notFound();
  }

  const dataset = await findArtifactWithTags(id);
  if (!dataset) {
    return c.notFound();
  }

  const isCsv = dataset.artifact_type.toLowerCase() === 'csv' || dataset.file_name.toLowerCase().endsWith('.csv');
  const isPdf = dataset.artifact_type.toLowerCase() === 'pdf' || dataset.file_name.toLowerCase().endsWith('.pdf');
  if (!isCsv && !isPdf) {
    return c.redirect(`/datasets/${id}`);
  }

  const session = await getSession(c);
  const res = checkAuth(session?.token);
  return c.html(layout(isCsv
    ? CsvViewer(dataset, getDevRevision())
    : PdfViewer(dataset, getDevRevision()), res));
});

app.get('/datasets/:id/download', async (c) => {
  const group = await findArtifactGroup(Number(c.req.param('id')));
  if (!group || group.artifacts.length < 2) { 
    return c.notFound();
  }
  const archive = new Archiver;
  const chunks: Buffer[] = [];
  archive.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve, reject) => {
    archive.on('end', resolve);
    archive.on('error', reject);
  });
  for (const artifact of group.artifacts) {
    if (artifact.file_path.startsWith('/uploads/')) {
      archive.file(join(process.cwd(), artifact.file_path.slice('/uploads/'.length)), { name: artifact.file_name });
    } else {
      const response = await fetch(artifact.file_path);
      if (!response.ok) {
        throw new Error(`Unable to download ${artifact.file_name}`);
      }
      archive.append(Buffer.from(await response.arrayBuffer()), { name: artifact.file_name });
    }
  }
  await archive.finalize();
  await done;
  return new Response(Buffer.concat(chunks), {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="dataset-${group.dataset_id}.zip"` },
  });
});

app.get('/records', async (c) => {
  const query = c.req.query('q')?.trim() ?? '';
  const artifacts = await getAllArtifacts();
  const records = query ? artifacts.filter((artifact) => [
      artifact.file_name,
      artifact.file_path,
      artifact.org_id,
      artifact.artifact_type,
      artifact.dataset_date,
    ].some((value) => value?.toLowerCase().includes(query.toLowerCase())))
    : artifacts;

  return c.html(recordRows(records));
});

// about page
app.get('/about', async (c) => {
  const session = await getSession(c);
  const res = checkAuth(session?.token); 
  return c.html(layout(AboutPage(), res));
});


// signup page functionality
app.get('/signup', async (c) => c.html(layout(CreateAccountPage(), Boolean(await getSession(c)))));
app.post('/signup', async (c) => {

  const body = await c.req.parseBody();
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!/^[a-zA-Z0-9_]{3,100}$/.test(username) || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12) {
    return c.html(layout(CreateAccountPage(accountError('Use a valid username, email, and a password of at least 12 characters.')), false), 400);
  }
  
  try {
    const user = await createUser(username, email, await hashPassword(password));
    await setSessionCookie(c, user.user_id);
    return c.redirect('/');
  } 
  catch {
    return c.html(layout(CreateAccountPage(accountError('That username or email is already in use.')), false), 409);
  }
});

app.get('/login', async (c) => c.html(layout(LoginPage(), Boolean(await getSession(c)))));
app.post('/login', async (c) => {
  const body = await c.req.parseBody();
  const login = typeof body.login === 'string' ? body.login.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const user = await findUserByLogin(login);
  if (!user || user.is_locked || !(await verifyPassword(password, user.password_hash))) {
    return c.html(layout(LoginPage(loginError('The login details are not valid.')), false), 401);
  }

  // this sets the cookie
  await setSessionCookie(c, user.user_id);
  return c.redirect('/');
});

app.get('/logout', async (c) => {
  await clearSession(c);
  return c.redirect('/');
});

app.get('/userPages/review_list', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }
  return c.html(layout(ReviewListPage(await getPendingArtifacts()), true));
});

app.get('/userPages/review_files/:id', async (c) => {

  // check to see if session exists
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  // check if id not found
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id < 1) {
    return c.notFound();
  }

  // check if artifact exists
  const artifact = await findPendingArtifact(id);
  if (!artifact) { 
    return c.notFound();
  }

  const [user, organizations, tags, knownTags] = await Promise.all([
    getUserById(session.userId),
    getOrganizations(),
    getPendingArtifactTags(id),
    getAllTags(),
  ]);

  const organization = organizations.find((candidate) => candidate.acronym === artifact.org_id);
  const message = artifact.org_id === 'temp' ||
    organization?.acronym === 'temp' ||
    organization?.org_full === 'temp'
    ? 'org should not be temp. If you cannot track down the source of a dataset, deny the request.'
    : '';

  const returnHTML =  c.html(layout(ReviewFilePage(
    artifact,
    artifact.dataset_funding,
    await getReviewComments(id, session.userId),
    session.userId,
    user?.reputation ?? 0,
    organizations,
    tags.map((tag) => tag.name),
    knownTags,
    message,
    user?.flag_amount ?? 0,
    user?.is_locked ?? false
  ), true))

  return returnHTML;
});




app.post('/userPages/review_files/:id/comments', async (c) => {

  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const id = Number(c.req.param('id'));
  const body = await c.req.parseBody();
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
  const rawParentId = typeof body.parent_comment_id === 'string' ? body.parent_comment_id : '';
  const parentCommentId = rawParentId ? Number(rawParentId) : null;

  if (!Number.isInteger(id) || id < 1 || !comment || comment.length > 5000
    || (parentCommentId !== null && (!Number.isInteger(parentCommentId) || parentCommentId < 1))) {
    return c.notFound();
  }

  if (!(await findPendingArtifact(id))){
    return c.notFound();
  }

  if (!await createReviewComment(id, session.userId, comment, parentCommentId)){
    return c.notFound();
  }
  return c.redirect(`/userPages/review_files/${id}`);
});

app.post('/userPages/review_files/comments/:commentId/edit', async (c) => {
  const session = await getSession(c);
  if (!session){ 
    return c.redirect('/login');
  }

  const commentId = Number(c.req.param('commentId'));
  const body = await c.req.parseBody();
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';

  if (!Number.isInteger(commentId) || commentId < 1 || !comment || comment.length > 5000){
    return c.notFound();
  }

  const updated = await updateReviewComment(commentId, session.userId, comment);
  if (!updated){
    return c.notFound();
  }
  return c.redirect(c.req.header('Referer') ?? '/userPages/review_list');
});

// Liking a comment awards its author reputation; liking again removes the like.
app.post('/userPages/review_files/comments/:commentId/like', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const commentId = Number(c.req.param('commentId'));
  if (!Number.isInteger(commentId) || commentId < 1) {
    return c.notFound();
  }

  const result = await toggleCommentLike(commentId, session.userId);
  if (!result) {
    return c.notFound();
  }
  return c.redirect(c.req.header('Referer') ?? '/userPages/review_list');
});

// Any signed-in, unlocked user may suggest changes to a published dataset.
app.post('/datasets/:id/suggestions', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const id = Number(c.req.param('id'));
  const body = await c.req.parseBody();
  const suggestionType = body.suggestion_type;
  const suggestionText = typeof body.suggestion_text === 'string' ? body.suggestion_text.trim() : '';

  if (!Number.isInteger(id) || id < 1 || !isSuggestionType(suggestionType) || !suggestionText || suggestionText.length > 2000) {
    return c.text('The suggestion is invalid.', 400);
  }

  const user = await getUserById(session.userId);
  if (!canContribute(user)) {
    return c.text('You do not have permission to submit suggestions.', 403);
  }

  const created = await createDatasetSuggestion(id, session.userId, suggestionType, suggestionText);
  if (!created) {
    return c.notFound();
  }
  return c.redirect(`/datasets/${id}#suggestions`);
});

app.get('/suggestions', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const user = await getUserById(session.userId);
  const [pending, own] = await Promise.all([
    getPendingSuggestions(),
    getUserSuggestions(session.userId),
  ]);
  return c.html(layout(SuggestionsPage(pending, own, canMakeAdminChanges(user)), true));
});

app.post('/suggestions/:suggestionId/review', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const suggestionId = Number(c.req.param('suggestionId'));
  const body = await c.req.parseBody();
  const decision = body.decision;
  if (!Number.isInteger(suggestionId) || suggestionId < 1 || (decision !== 'accepted' && decision !== 'rejected')) {
    return c.notFound();
  }

  const user = await getUserById(session.userId);
  if (!canMakeAdminChanges(user)) {
    return c.text('You do not have enough reputation to review suggestions.', 403);
  }

  const reviewed = await reviewDatasetSuggestion(suggestionId, session.userId, decision);
  if (!reviewed) {
    return c.text('That suggestion was not found, was already reviewed, or is your own suggestion.', 404);
  }
  return c.redirect('/suggestions');
});

app.get('/account', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const user = await getUserById(session.userId);
  if (!user) {
    return c.redirect('/login');
  }
  return c.html(layout(ManageAccountPage(user), true));
});

app.post('/account/profile', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const body = await c.req.parseBody();
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const currentUser = await getUserById(session.userId);
  if (!currentUser) {
    return c.redirect('/login');
  }

  if (!/^[a-zA-Z0-9_]{3,100}$/.test(username) || !/^\S+@\S+\.\S+$/.test(email)) {
    return c.html(layout(ManageAccountPage(currentUser, 'Use a valid username and email.'), true), 400);
  }

  try {
    await updateUserProfile(session.userId, username, email);
  } catch {
    return c.html(layout(ManageAccountPage(currentUser, 'That username or email is already in use.'), true), 409);
  }
  return c.redirect('/account');
});

app.post('/account/password', async (c) => {
  const session = await getSession(c);
  if (!session) {
    return c.redirect('/login');
  }

  const body = await c.req.parseBody();
  const currentPassword = typeof body.current_password === 'string' ? body.current_password : '';
  const newPassword = typeof body.new_password === 'string' ? body.new_password : '';
  const currentUser = await getUserById(session.userId);
  const storedHash = await getUserPasswordHash(session.userId);
  if (!currentUser) {
    return c.redirect('/login');
  }

  if (!storedHash || !(await verifyPassword(currentPassword, storedHash))) {
    return c.html(layout(ManageAccountPage(currentUser, 'Your current password is not correct.'), true), 401);
  }
  if (newPassword.length < 12) {
    return c.html(layout(ManageAccountPage(currentUser, 'Use a new password of at least 12 characters.'), true), 400);
  }

  await updateUserPassword(session.userId, await hashPassword(newPassword));
  return c.redirect('/account');
});

app.post('/userPages/review_files/:id', async (c) => {
  const session = await getSession(c);
  if (!session){
    return c.redirect('/login');
  }
  const id = Number(c.req.param('id'));
  const body = await c.req.parseBody();
  const decision = body.decision;
  console.log(decision)

  if (!Number.isInteger(id) || id < 1 || (decision !== 'approved' && decision !== 'denied')) {
    return c.notFound();
  }

  // Reviewing is an admin-level change: at least 50 rep, no flags, not locked.
  const user = await getUserById(session.userId);
  if (!canMakeAdminChanges(user)) {
    return c.text('You do not have enough reputation to review datasets.', 403);
  }

  let edits;

  if (decision === 'approved') {
    const description = typeof body.dataset_description === 'string' ? body.dataset_description.trim() : '';
    const original_date_of_dataset = typeof body.dataset_date === 'string' ? body.dataset_date.trim() : '';
    const datasetKind = typeof body.dataset_kind === 'string' ? body.dataset_kind : '';
    const datasetStatus = typeof body.dataset_status === 'string' ? body.dataset_status : '';
    const funding = parseFundingAmount(body.funding);
    const orgId = typeof body.org_id === 'string' ? body.org_id : '';
    const tags = typeof body.tags === 'string' ? [...new Set(body.tags.split(',').map((tag) => tag.trim()).filter(Boolean))] : [];
    const organizations = await getOrganizations();
    const validOrg = organizations.some((organization) => organization.acronym === orgId);
    const selectedOrganization = organizations.find((organization) => organization.acronym === orgId);

    if (orgId === 'temp' || selectedOrganization?.acronym === 'temp' || selectedOrganization?.org_full === 'temp') {
      return c.text('org should not be temp. If you cannot track down the source of a dataset, deny the request.', 400);
    }

    if (!original_date_of_dataset || (original_date_of_dataset.toLowerCase() !== 'unknown' && !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(original_date_of_dataset)) || !['public', 'private'].includes(datasetKind) || !['available', 'study', 'removed', 'unknown'].includes(datasetStatus) || !validOrg || funding === undefined || tags.some((tag) => tag.length > 25) || tags.length > 80 || description.length > 12000) {
      return c.text('The review edits are invalid.', 400);
    }

    edits = {
      dataset_description: description || null,
      funding,
      dataset_date: original_date_of_dataset,
      dataset_kind: datasetKind,
      dataset_status: datasetStatus,
      org_id: orgId,
      tags,
    };
  }

  const dataset = decision === 'denied' ? await findPendingArtifact(id) : undefined;
  const reviewed = await reviewArtifact(id, session.userId, decision, edits);

  if (decision === 'denied') {
    if (reviewed && dataset?.file_path && dataset.artifact_type !== 'url') {
      try {
        await deleteFile(basename(dataset.file_path));
      } catch (error) {
        if (USE_LOCAL_STORAGE && error instanceof Error && 'code' in error && error.code === 'ENOENT') {
          console.warn(`No standalone upload found for denied artifact ${id}; archived source was not removed.`);
        } 
        else {
          throw error;
        }
      }
      return c.redirect('/userPages/review_list');
    }
  }
  return c.redirect('/userPages/review_list');
});


// for submitting to db
app.get('/submit', async (c) => {

  const session = await getSession(c);
  const res = checkAuth(session?.token);
  const [datasets, disabilityCategories] = await Promise.all([getPublishedDatasetOptions(), getDisabilityCategories()]);
  const selectedDatasetId = c.req.query('dataset_id') ?? '';
  // Load a published grouping only when the query parameter is a numeric dataset id
  const artifactGrouping = /^\d+$/.test(selectedDatasetId)
    ? await findArtifactGroup(Number(selectedDatasetId))
    : null;

  // Preselect the dataset when submission starts from its detail page
  return c.html(layout(SubmitPage(await getOrganizations(), '', datasets, selectedDatasetId, artifactGrouping, disabilityCategories), res));
});

app.post('/submit', async (c) => {

  // TODO: prevent IP submission from same IP for at least 30 mins afterward 
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const recentAttempts = (submissionAttempts.get(ip) ?? []).filter((time) => now - time < 60 * 60 * 1000);
  if (recentAttempts.length >= 5) {
    const session = await getSession(c);
    const res = checkAuth(session?.token);
    const [organizations, datasets, disabilityCategories] = await Promise.all([
      getOrganizations(),
      getPublishedDatasetOptions(),
      getDisabilityCategories(),
    ]);

    return c.html(layout(SubmitPage(organizations, submitError('Too many submissions from this address. Please try again later.'), datasets, undefined, null, disabilityCategories), res), 429);
  }
  recentAttempts.push(now);
  submissionAttempts.set(ip, recentAttempts);

  // get body -- all of it. hono function
  const body = await c.req.parseBody({ all: true });
  const bodyText = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  // Read the optional target grouping selected in the searchable menu
  const selectedDatasetId = bodyText(body.target_dataset_id);
  const [organizations, datasets, disabilityCategories] = await Promise.all([
    getOrganizations(),
    getPublishedDatasetOptions(),
    getDisabilityCategories(),
  ]);
  // Load the selected grouping so error responses retain the locked organization value
  const targetDatasetId = selectedDatasetId && /^\d+$/.test(selectedDatasetId) ? Number(selectedDatasetId) : null;
  const artifactGrouping = targetDatasetId === null ? null : await findArtifactGroup(targetDatasetId);
  
  // Keep the published dataset options and selected value on validation responses
  const renderSubmitPage = (message = '') => SubmitPage(organizations, message, datasets, selectedDatasetId, artifactGrouping, disabilityCategories);

  if (typeof body.website === 'string' && body.website.trim() !== '') {
    const session = await getSession(c);
    const res = checkAuth(session?.token);
    return c.html(layout(renderSubmitPage(submitSuccess()), res));
  }


  const submissionType = bodyText(body.submission_type);
  // Accept only a numeric dataset identifier before checking it against published options
  const isDatasetAddition = targetDatasetId !== null;
  const isUrlSubmission = submissionType === 'url';
  const websiteUrl = bodyText(body.website_url);
  const manualDownload = bodyText(body.manual_download);
  const fileName = bodyText(body.file_name) || 'temp';
  const orgSelection = bodyText(body.org_id) || 'other';
  const otherOrgFull = bodyText(body.other_org_full) || 'temp';
  const orgAcronym = bodyText(body.other_org_acronym) || 'temp';
  const datasetDate = bodyText(body.dataset_date);
  const datasetDescription = bodyText(body.dataset_description) || 'temp';
  const datasetKind = bodyText(body.dataset_kind) || 'unknown';
  const datasetStatus = bodyText(body.dataset_status) || 'unknown';

  // Treat omitted or empty category selections as the general category
  const selectedCategoryValues = (Array.isArray(body.disability_kind_cataloged)
    ? body.disability_kind_cataloged
    : [body.disability_kind_cataloged])
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean);
  const selectedCategories = selectedCategoryValues.length > 0 ? selectedCategoryValues : ['general'];
  
  const otherDisabilityCategory = bodyText(body.other_disability_kind);
  const funding = parseFundingAmount(body.funding);
  let validWebsiteUrl = false;
  if (isUrlSubmission) {
    try {
      const parsedUrl = new URL(websiteUrl);
      validWebsiteUrl = /^https?:\/\//i.test(websiteUrl)
        && ['http:', 'https:'].includes(parsedUrl.protocol)
        && Boolean(parsedUrl.hostname);
    } catch {
      validWebsiteUrl = false;
    }
  }
  const files = (Array.isArray(body.artifact_file) ? body.artifact_file : [body.artifact_file]).filter((file): file is File => file instanceof File);

  const tags = (Array.isArray(body.tags) ? body.tags : [body.tags]).filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim())
  const session = await getSession(c);
  const res = checkAuth(session?.token);

  if (selectedDatasetId && (!targetDatasetId || !datasets.some((dataset) => dataset.dataset_id === targetDatasetId))) {
    return c.html(layout(renderSubmitPage(submitError('Select an available dataset to add to.')), res), 400);
  }
  else if (!['files', 'url'].includes(submissionType)) {
    return c.html(layout(renderSubmitPage(submitError('Select whether you are submitting files or a website URL.')), res), 400);
  }
  else if (isUrlSubmission && (!websiteUrl || !['yes', 'no'].includes(manualDownload))) {
    return c.html(layout(renderSubmitPage(submitError('Enter a website URL and choose whether you would like a volunteer to download files manually.')), res), 400);
  }
  else if (!isUrlSubmission && files.length === 0) {
    return c.html(layout(renderSubmitPage(submitError(isDatasetAddition
      ? 'Choose at least one file to add to the dataset.'
      : 'Enter a name, organization/source, dataset access, dataset status, and a file.')), res), 400);
  }
  else if (!isDatasetAddition && !isUrlSubmission && (!fileName || !orgSelection || !datasetKind || !datasetStatus)) {
    return c.html(layout(renderSubmitPage(submitError('Enter a name, organization/source, dataset access, dataset status, and a file.')), res), 400);
  }
  else if (websiteUrl.length > 512 || (!isDatasetAddition && (!isUrlSubmission && fileName.length > 255 || orgSelection.length > 50 || otherOrgFull.length > 300 || orgAcronym.length > 50 || (!isUrlSubmission && (datasetDate.length > 100 || datasetDescription.length > 12000 || datasetKind.length > 300 || datasetStatus.length > 20))))) {
    return c.html(layout(renderSubmitPage(submitError('One or more fields are longer than allowed.')), res), 400);
  }
  else if (!isDatasetAddition && !isUrlSubmission && funding === undefined) {
    return c.html(layout(renderSubmitPage(submitError('Enter a valid non-negative funding amount.')), res), 400);
  }
  else if (isUrlSubmission && !validWebsiteUrl) {
    return c.html(layout(renderSubmitPage(submitError('Enter a valid website URL starting with http:// or https://.')), res), 400);
  }
  else if (!isDatasetAddition && !isUrlSubmission && !['public', 'private', 'unknown'].includes(datasetKind)) {
    return c.html(layout(renderSubmitPage(submitError('Select whether the dataset is public or private.')), res), 400);
  }
  else if (!isDatasetAddition && !isUrlSubmission && !['removed', 'available', 'study', 'unknown'].includes(datasetStatus)) {
    return c.html(layout(renderSubmitPage(submitError('Select a valid dataset status.')), res), 400);
  }
  else if (!isDatasetAddition && orgSelection === 'other' && !otherOrgFull) {
    return c.html(layout(renderSubmitPage(submitError('Enter the full name of the organization.')), res), 400);
  }
  else if (!isDatasetAddition && orgSelection === 'other' && !orgAcronym) {
    return c.html(layout(renderSubmitPage(submitError('Enter an acronym for the organization.')), res), 400);
  }
  else if (!isDatasetAddition && !isUrlSubmission && datasetDate && datasetDate.toLowerCase() !== 'unknown' && !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(datasetDate)) {
    return c.html(layout(renderSubmitPage(submitError('Use a date in YYYY, YYYY-MM, YYYY-MM-DD format, or enter unknown.')), res), 400);
  }
  else if (!isDatasetAddition && (selectedCategories.length > 80
    || selectedCategories.some((category) => category.length > 50)
    || otherDisabilityCategory.length > 50
    || (selectedCategories.includes('other') && !otherDisabilityCategory))) {
    return c.html(layout(renderSubmitPage(submitError('Select valid disability categories and provide a name for "Other".')), res), 400);
  }

  let resolvedDisabilityCategories = ['general'];
  if (!isDatasetAddition) {
    const categories = await resolveDisabilityCategories(selectedCategories, otherDisabilityCategory || null);
    if (!categories) {
      return c.html(layout(renderSubmitPage(submitError('Select valid disability categories and provide a name for "Other".')), res), 400);
    }
    resolvedDisabilityCategories = categories;
  }

  let uploadedArtifacts: Awaited<ReturnType<typeof getUploadedArtifacts>> = [];
  if (!isUrlSubmission) {
    try {
      uploadedArtifacts = await getUploadedArtifacts(files);
    }
    catch (error) {
      return c.html(layout(renderSubmitPage(submitError(error instanceof Error ? error.message : 'The upload is invalid.')), res), 400);
    }
  }

  // Resolve the organization only for a new grouping because additions inherit the selected dataset source
  let resolvedOrg: string | null = null;
  if (!isDatasetAddition) {
    resolvedOrg = await resolveOrganization(orgSelection, orgSelection === 'other' ? otherOrgFull : null, orgAcronym || null);
  }
  
  if (!isDatasetAddition && !resolvedOrg) {
    return c.html(layout(renderSubmitPage(submitError('Select a valid organization.')), res), 400);
  }

  const storedNames: string[] = [];
  try {
    const storedArtifacts: Array<{ artifact_type: string; file_path: string; file_name: string }> = [];
    if (isUrlSubmission) {
      storedArtifacts.push({
        artifact_type: 'url',
        file_path: websiteUrl,
        file_name: websiteUrl,
      });
    } else {
      for (const artifact of uploadedArtifacts) {
        const uploadedFile = await uploadFile(artifact.content, artifact.extension);
        storedNames.push(uploadedFile.storedName);
        storedArtifacts.push({ artifact_type: artifact.type, file_path: uploadedFile.filePath, file_name: artifact.name });
      }
    }
    if (isDatasetAddition && targetDatasetId) {
      // Attach new artifacts to the selected published grouping without creating another dataset record
      const added = await addArtifactsToDataset(targetDatasetId, storedArtifacts);
      if (!added) {
        throw new Error('The selected dataset is no longer available for additions');
      }
    } else {
      // Stop if organization resolution unexpectedly failed before creating a new grouping
      if (!resolvedOrg) {
        throw new Error('The selected organization could not be resolved');
      }
      const resolvedDatasetDescription = isUrlSubmission
        ? `The user would ${manualDownload === 'yes' ? '' : 'not '}like a volunteer to download files from this URL manually.`
        : datasetDescription;
      // Funding is a dataset-level total; per-artifact values remain unset until reviewed individually
      await createArtifactGroup({
        reviewed: false,
        dataset_date: isUrlSubmission ? null : datasetDate || null,
        dataset_description: resolvedDatasetDescription || null,
        dataset_kind: isUrlSubmission ? 'public' : datasetKind,
        dataset_status: isUrlSubmission ? 'unknown' : datasetStatus,
        funding: isUrlSubmission ? null : funding ?? null,
        org_id: resolvedOrg,
      }, storedArtifacts, isUrlSubmission ? [] : tags, isUrlSubmission ? websiteUrl : fileName, null, resolvedDisabilityCategories);
    }

  }

  catch (error) {
    for (const storedName of storedNames) await deleteFile(storedName).catch(() => undefined);
    console.error('Failed to save submission:', error);
    return c.html(layout(renderSubmitPage(submitError('The submission could not be saved. Please try again.')), res), 500);
  }

  return c.html(layout(renderSubmitPage(submitSuccess()), res));
});