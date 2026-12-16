import 'dotenv/config';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, relative, resolve } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

import { deleteFile, uploadFile } from '../../app.js';
import { closeDatabase, db } from '../db.js';
import { createArtifactGroup, getOrganizations, resolveOrganization } from '../db_functions.js';

const maxUploadBytes = 10 * 1024 * 1024;
// Keep this list in sync with the supported file types in the web submission flow.
const allowedTypes = new Map<string, string>([
  ['.csv', 'csv'],
  ['.txt', 'text'],
  ['.md', 'text'],
  ['.json', 'text'],
  ['.xml', 'text'],
  ['.jpg', 'image'],
  ['.jpeg', 'image'],
  ['.png', 'image'],
  ['.gif', 'image'],
  ['.webp', 'image'],
  ['.avif', 'image'],
  ['.tif', 'image'],
  ['.tiff', 'image'],
  ['.pdf', 'pdf'],
  ['.sas7bdat', 'application'],
  ['xls', 'application']
] );

interface FileGrouping {
  directory: string;
  files: string[];
}

// get user input 
async function ask(rl: readline.Interface, prompt: string) {
  return (await rl.question(prompt)).trim();
}

async function findGroupings(directory: string){
  const groupings: FileGrouping[] = [];

  async function walk(currentDirectory: string): Promise<void> {
    const entries = await readdir(currentDirectory, { withFileTypes: true });
    const files: string[] = [];
    const subdirectories = entries.filter((entry) => entry.isDirectory());

    // Only leaf folders become groupings. Their files are uploaded together.
    for (const entry of entries) {
      if (entry.isDirectory() || entry.isSymbolicLink()) continue;

      const extension = extname(entry.name).toLowerCase();
      if (!allowedTypes.has(extension)) continue;

      const filePath = resolve(currentDirectory, entry.name);
      const fileStat = await stat(filePath);
      if (fileStat.isFile() && fileStat.size > 0 && fileStat.size <= maxUploadBytes) {
        files.push(filePath);
      }
    }

    if (subdirectories.length === 0 && files.length > 0) {
      groupings.push({ directory: currentDirectory, files });
    }

    // Recurse through directories until every deepest folder has been checked.
    for (const entry of subdirectories) {
      await walk(resolve(currentDirectory, entry.name));
    }
  }

  await walk(directory);
  return groupings;
}

async function ensureUnknownOrganization(){
  // An explicit UNKNOWN organization avoids requiring an organization for every upload.
  const existing = await db
    .selectFrom('org_acronym')
    .select('acronym')
    .where('acronym', '=', 'UNKNOWN')
    .executeTakeFirst();
  if (existing) return existing.acronym;

  const created = await db
    .insertInto('org_acronym')
    .values({ acronym: 'UNKNOWN', org_full: 'Unknown organization' })
    .onConflict((conflict) => conflict.column('acronym').doNothing())
    .returning('acronym')
    .executeTakeFirst();
  if (created) return created.acronym;

  return (await db
    .selectFrom('org_acronym')
    .select('acronym')
    .where((expression) =>
      expression.or([
        expression('acronym', '=', 'UNKNOWN'),
        expression('org_full', '=', 'Unknown organization'),
      ]),
    )
    .executeTakeFirstOrThrow()).acronym;
}

async function promptOrganization(
  rl: readline.Interface,
  groupingName: string,
){
  const organizations = await getOrganizations();
  console.log(`\nOrganization for grouping "${groupingName}" (optional):`);
  organizations.forEach((organization, index) => {
    console.log(`  ${index + 1}. ${organization.org_full} (${organization.acronym})`);
  });
  console.log('  other. Enter a full organization name and acronym');

  const selection = await ask(
    rl,
    'Selection (number, acronym, "other", or Enter for unknown): ',
  );
  if (!selection) return ensureUnknownOrganization();

  if (selection.toLowerCase() === 'other') {
    // Resolve "other" through the shared database helper, which creates a new organization if needed.
    const orgFull = await ask(rl, 'Full organization name: ');
    const orgAcronym = await ask(rl, 'Organization acronym: ');
    if (!orgFull || !orgAcronym) {
      throw new Error('Both the full organization name and acronym are required for "other".');
    }
    const resolved = await resolveOrganization('other', orgFull, orgAcronym);
    if (!resolved) throw new Error('The organization could not be created.');
    return resolved;
  }

  const byNumber = Number(selection);
  const acronym = byNumber >= 1 && byNumber <= organizations.length
    ? organizations[byNumber - 1].acronym
    : selection.toUpperCase();
  const resolved = await resolveOrganization(acronym, null, null);
  if (!resolved) throw new Error(`Unknown organization selection: "${selection}"`);
  return resolved;
}

function getArgumentValue(name: string){
  const prefix = `--${name}=`;
  const argument = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return argument?.slice(prefix.length).trim() || null;
}

function hasArgument(name: string){
  return process.argv.slice(2).includes(`--${name}`);
}

async function resolveSharedOrganization(rl: readline.Interface, organizationArgument: string | null): Promise<string> {
  if (!organizationArgument) {
    return promptOrganization(rl, 'all discovered folders');
  }

  const resolved = organizationArgument.toLowerCase() === 'unknown'
    ? await ensureUnknownOrganization()
    : await resolveOrganization(organizationArgument.toUpperCase(), null, null);

  if (!resolved) {
    throw new Error(`Unknown organization: "${organizationArgument}"`);
  }
  return resolved;
}

async function main(){
  const rl = readline.createInterface({ input, output });

  try {
    if (hasArgument('help')) {
      console.log([
        'Usage: npm run mass-upload -- [path] [--same-org] [--organization=<acronym>]',
        '       npm run mass-upload-same-org -- [path] [--organization=<acronym>]',
        '',
        '--same-org        Ask once for an organization and apply it to every found folder.',
        '--organization   Apply an existing organization acronym to every found folder.',
      ].join('\n'));
      return;
    }

    const providedPath = process.argv.slice(2).find((value) => !value.startsWith('--'))?.trim();
    // Accept a path as an argument or ask for it when the script is run interactively.
    const inputPath = providedPath || await ask(rl, 'Enter a file or folder path: ');
    if (!inputPath) throw new Error('A file or folder path is required.');

    const absolutePath = resolve(inputPath);
    const pathStat = await stat(absolutePath);
    // A file path uses its containing folder as the upload root.
    const baseDirectory = pathStat.isDirectory() ? absolutePath : dirname(absolutePath);
    const groupings = await findGroupings(baseDirectory);

    if (groupings.length === 0) {
      throw new Error('No supported files (150 MB or less) were found in the folder.');
    }

    const useSharedOrganization = hasArgument('same-org')
      || hasArgument('same-organization')
      || getArgumentValue('organization') !== null;
    const sharedOrganization = useSharedOrganization
      ? await resolveSharedOrganization(
        rl,
        getArgumentValue('organization'),
      )
      : null;

    for (const grouping of groupings) {
      const relativeDirectory = relative(baseDirectory, grouping.directory);
      const groupingName = relativeDirectory || basename(baseDirectory);
      const orgId = sharedOrganization
        ?? await promptOrganization(rl, groupingName);
      const storedNames: string[] = [];

      try {
        const storedArtifacts = [];
        for (const filePath of grouping.files) {
          const extension = extname(filePath).toLowerCase();
          const artifactType = allowedTypes.get(extension);
          if (!artifactType) continue;

          const uploaded = await uploadFile(await readFile(filePath), extension);
          storedNames.push(uploaded.storedName);

          // Store the public or blob URL in the artifact record, while preserving the original file name.
          storedArtifacts.push({
            artifact_type: artifactType,
            file_path: uploaded.filePath,
            file_name: basename(filePath),
          });
        }

        await createArtifactGroup({
          reviewed: false,
          dataset_date: null,
          dataset_description: null,
          dataset_kind: 'unknown',
          dataset_status: 'unknown',
          org_id: orgId,
        }, storedArtifacts, [], groupingName, relativeDirectory || '.');
        console.log(`Uploaded grouping "${groupingName}" (${storedArtifacts.length} file(s)).`);
      } catch (error) {
        // If database creation fails, delete files that were already stored.
        for (const storedName of storedNames) {
          await deleteFile(storedName).catch(() => undefined);
        }
        throw error;
      }
    }
  } finally {
    rl.close();
    await closeDatabase();
  }
}

main().catch((error) => {
  console.error(`Mass upload failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});