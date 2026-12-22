import { db, NewDisabilityArtifact, type ArtifactChange, type SuggestionTypeValue } from "./db.js";
import { REP_FOR_ACCEPTED_SUGGESTION, REP_FOR_APPROVED_REVIEW, REP_FOR_COMMENT_LIKE } from "../utilities/reputation.js";
import { sql } from "kysely";

export async function getOrganizations() {
  return await db
    .selectFrom('org_acronym')
    .selectAll()
    .orderBy('org_full', 'asc')
    .execute();
}

// Return the reusable disability-category options shown in submission and edit forms
export async function getDisabilityCategories() {
  return await db.selectFrom('disability_categories')
    .select(['id', 'acronym', 'description'])
    .orderBy('description', 'asc')
    .execute();
}

// Resolve selected catalog values and add a user-entered "other" value to the shared catalog
export async function resolveDisabilityCategories(values: string[], otherCategory: string | null) {
  return await db.transaction().execute(async (trx) => {
    const categories = [...new Set(values.filter((value) => value !== 'other'))];
    if (values.includes('other')) {
      if (!otherCategory) return null;
      const existing = await trx.selectFrom('disability_categories')
        .select('acronym')
        .where((eb) => eb.or([
          eb(sql`lower(acronym)`, '=', otherCategory.toLowerCase()),
          eb(sql`lower(description)`, '=', otherCategory.toLowerCase()),
        ]))
        .executeTakeFirst();
      if (existing) {
        categories.push(existing.acronym);
      } else {
        await trx.insertInto('disability_categories')
          .values({ acronym: otherCategory, description: otherCategory })
          .execute();
        categories.push(otherCategory);
      }
    }

    const normalized = [...new Set(categories.length > 0 ? categories : ['general'])];
    const knownCategories = await trx.selectFrom('disability_categories')
      .select('acronym')
      .where('acronym', 'in', normalized)
      .execute();
    return knownCategories.length === normalized.length ? normalized : null;
  });
}

// Return published dataset names and organizations for the submission selector
export async function getPublishedDatasetOptions() {
  const datasets = await db.selectFrom('artifact_grouping')
    .select(['dataset_id', 'file_name', 'org_id', 'dataset_date', 'dataset_description', 'dataset_kind', 'dataset_status', 'funding', 'disability_kind_cataloged'])
    .where('reviewed', '=', true)
    .orderBy('file_name', 'asc')
    .execute();

  if (datasets.length === 0) {
    return [];
  }

  const datasetIds = datasets.map((dataset) => dataset.dataset_id);
  const datasetTags = await db.selectFrom('disability_artifacts')
    .innerJoin('artifact_tags', 'artifact_tags.artifact_id', 'disability_artifacts.id')
    .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .select(['disability_artifacts.dataset_id', 'tags.name'])
    .where('disability_artifacts.dataset_id', 'in', datasetIds)
    .orderBy('disability_artifacts.id', 'asc')
    .execute();
  const datasetCategories = await db.selectFrom('artifact_grouping_disability_categories')
    .innerJoin('disability_categories', 'disability_categories.id', 'artifact_grouping_disability_categories.disability_category_id')
    .select(['artifact_grouping_disability_categories.dataset_id', 'disability_categories.acronym'])
    .where('artifact_grouping_disability_categories.dataset_id', 'in', datasetIds)
    .execute();
  const tagsByDatasetId = new Map<number, Set<string>>();
  for (const { dataset_id, name } of datasetTags) {
    const tags = tagsByDatasetId.get(dataset_id) ?? new Set<string>();
    tags.add(name);
    tagsByDatasetId.set(dataset_id, tags);
  }
  const categoriesByDatasetId = new Map<number, Set<string>>();
  for (const { dataset_id, acronym } of datasetCategories) {
    const categories = categoriesByDatasetId.get(dataset_id) ?? new Set<string>();
    categories.add(acronym);
    categoriesByDatasetId.set(dataset_id, categories);
  }

  return datasets.map((dataset) => ({
    ...dataset,
    tags: [...(tagsByDatasetId.get(dataset.dataset_id) ?? [])],
    disability_kind_cataloged: [...(categoriesByDatasetId.get(dataset.dataset_id) ?? [dataset.disability_kind_cataloged ?? 'general'])],
  }));
}

export async function getAllTags(){
  const tags = await db
    .selectFrom('tags')
    .select('name')
    .orderBy('name', 'asc')
    .execute();
  return tags.map((tag) => tag.name);
}

export async function resolveOrganization(acronym: string, orgFull: string | null, orgAcr: string | null) {
  return await db.transaction().execute(async (trx) => {
    if (acronym !== 'other') {
      const organization = await trx
        .selectFrom('org_acronym')
        .select('acronym')
        .where('acronym', '=', acronym)
        .executeTakeFirst();
      return organization?.acronym ?? null;
    }

    if (!orgFull || !orgAcr) {
      return null;
    }

    const existing = await trx
      .selectFrom('org_acronym')
      .select('acronym')
      .where('org_full', '=', orgFull)
      .executeTakeFirst();
    if (existing) {
      return existing.acronym;
    }

    // put org acronym -- if there isn't an existing acronym nor full name
    if (acronym === 'other' && orgFull !== null && orgAcr !== null) {
      await trx.insertInto('org_acronym').values({
        acronym: orgAcr,
        org_full: orgFull,
      }).execute();

      return orgAcr;
    }

    return null;
  });
}

// Public results require both the artifact and its dataset grouping to be reviewed
export async function getAllArtifacts() {
  return await db
    .selectFrom('disability_artifacts')
    .innerJoin('artifact_grouping', 'artifact_grouping.dataset_id', 'disability_artifacts.dataset_id')
    .selectAll('disability_artifacts')
    .select('artifact_grouping.file_name as grouping_file_name')
    .select('artifact_grouping.dataset_date as grouping_dataset_date')
    .where('disability_artifacts.reviewed', '=', true)
    .where('artifact_grouping.reviewed', '=', true)
    .where(({ exists, selectFrom }) => exists(
      selectFrom('artifacts_review')
        .select('review_id')
        .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
        .where('artifacts_review.review_status', '=', 'approved')
    ))
    .execute();
}

export async function getHomeStats() {
  const [datasets, volunteers] = await Promise.all([
    db.selectFrom('disability_artifacts')
      .select(({ fn }) => fn.count<number>('id').as('count'))
      .where('reviewed', '=', true)
      .executeTakeFirstOrThrow(),
    db.selectFrom('users')
      .select(({ fn }) => fn.count<number>('user_id').as('count'))
      .executeTakeFirstOrThrow(),
  ]);

  return {
    rescuedDatasets: Number(datasets.count),
    volunteers: Number(volunteers.count),
  };
}

export async function getPendingArtifacts() {
  return await db
    .selectFrom('disability_artifacts')
    .selectAll()
    .where('disability_artifacts.reviewed', '=', false)
    // a prior review record means this artifact should no longer appear in the queue
    .where(({ not, exists, selectFrom }) => not(exists(
      selectFrom('artifacts_review')
        .select('review_id')
        .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
    )))
    .orderBy('added_at', 'asc')
    .execute();
}

// Create artifact grouping w/ tags
export async function createArtifactWithTags(artifact: NewDisabilityArtifact, tagNames: string[]) {
  return await db.transaction().execute(async (trx) => {

    // insert and return dataset_id 
    const group = await trx.insertInto('artifact_grouping')
    .values({
      file_name: artifact.file_name,
      org_id: artifact.org_id,
      reviewed: artifact.reviewed,
      dataset_date: artifact.dataset_date,
      dataset_description: artifact.dataset_description,
      dataset_kind: artifact.dataset_kind,
      dataset_status: artifact.dataset_status,
      funding: artifact.funding,
    })
    .returning('dataset_id')
    .executeTakeFirstOrThrow();

    // Insert artifact -- trx is transaction
    const insertedArtifact = await trx
      .insertInto('disability_artifacts')
      .values({ ...artifact, dataset_id: group.dataset_id })
      .returningAll()
      .executeTakeFirstOrThrow();

    // Create or fetch tags
    for (const tagName of tagNames) {
      const tag = await trx
        .insertInto('tags')
        .values({ name: tagName })
        .onConflict((oc) => oc.column('name').doNothing())
        .returningAll()
        .executeTakeFirst();

      // Get tag ID (whether we just created it or it existed)
      const tagId = tag?.id || (await trx
        .selectFrom('tags')
        .select('id')
        .where('name', '=', tagName)
        .executeTakeFirstOrThrow()).id;


      // Link artifact to tag
      await trx
        .insertInto('artifact_tags')
        .values({ artifact_id: insertedArtifact.id, tag_id: tagId })
        .onConflict((oc) => oc.doNothing())
        .execute();
    }

    return insertedArtifact;
  });
}
  
// artifact grouping
// takes meta data w/o dataset id, file path, name, and type
// takes a list of artifacts
// and tags
export async function createArtifactGroup(
      metadata: Omit<NewDisabilityArtifact, 'dataset_id' | 'artifact_type' | 'file_path' | 'file_name'>,
      artifacts: Array<Pick<NewDisabilityArtifact, 'artifact_type' | 'file_path' | 'file_name'>>,
      tagNames: string[],
      groupingFileName: string,
      folderPath: string | null = null,
      disabilityKindCataloged: string[] = ['general'],
  ) {
    return await db.transaction().execute(async (trx) => {
      // Keep the legacy single-value column aligned with the first selected catalog category.
      const categoryValues = disabilityKindCataloged.length > 0 ? disabilityKindCataloged : ['general'];
      const categoryRows = await trx.selectFrom('disability_categories')
        .select('id')
        .where('acronym', 'in', categoryValues)
        .execute();
      if (categoryRows.length !== categoryValues.length) {
        throw new Error('A selected disability category is not in the catalog');
      }
      // A grouping is one reviewable dataset containing all files in a leaf folder.
      const group = await trx.insertInto('artifact_grouping')
      .values({ ...metadata, disability_kind_cataloged: categoryValues[0], file_name: groupingFileName, folder_path: folderPath })
      .returningAll()
      .executeTakeFirstOrThrow();
      await trx.insertInto('artifact_grouping_disability_categories')
        .values(categoryRows.map((category) => ({ dataset_id: group.dataset_id, disability_category_id: category.id })))
        .execute();

      // insert artifacts into disability_artifacts table
      for (const artifact of artifacts) {
        const inserted = await trx.insertInto('disability_artifacts')
          .values({
            ...artifact,
            dataset_id: group.dataset_id,
            org_id: metadata.org_id,
            reviewed: metadata.reviewed,
            dataset_description: metadata.dataset_description,
            dataset_kind: metadata.dataset_kind,
            dataset_status: metadata.dataset_status,
            disability_kind_cataloged: categoryValues[0],
            funding: null,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        // add tags to each artifact
        // if a tag already exists do nothing
        for (const tagName of tagNames) {
          const tag = await trx.insertInto('tags').values({ name: tagName }).onConflict((oc) => oc.column('name').doNothing()).returningAll().executeTakeFirst();
          const tagId = tag?.id ?? (await trx.selectFrom('tags').select('id').where('name', '=', tagName).executeTakeFirstOrThrow()).id;
          await trx.insertInto('artifact_tags').values({ artifact_id: inserted.id, tag_id: tagId }).onConflict((oc) => oc.doNothing()).execute();
        }
      }
    return group;
  });
}

// Add pending artifacts to a published grouping while inheriting its dataset metadata and tags
export async function addArtifactsToDataset(
  datasetId: number,
  artifacts: Array<Pick<NewDisabilityArtifact, 'artifact_type' | 'file_path' | 'file_name'>>,
) {
  return await db.transaction().execute(async (trx) => {
    const group = await trx.selectFrom('artifact_grouping')
      .selectAll()
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .executeTakeFirst();
    if (!group) {
      return false;
    }

    // Copy grouping tags from an existing artifact so the addition matches the dataset's current subjects
    const existingArtifact = await trx.selectFrom('disability_artifacts')
      .select('id')
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .executeTakeFirst();
    const tags = existingArtifact
      ? await trx.selectFrom('artifact_tags')
        .select('tag_id')
        .where('artifact_id', '=', existingArtifact.id)
        .execute()
      : [];

    // Create each addition as pending so the established review process still applies
    for (const artifact of artifacts) {
      const inserted = await trx.insertInto('disability_artifacts')
        .values({
          ...artifact,
          dataset_id: datasetId,
          org_id: group.org_id,
          reviewed: false,
          dataset_date: group.dataset_date,
          dataset_description: group.dataset_description,
          dataset_kind: group.dataset_kind ?? 'unknown',
          dataset_status: group.dataset_status ?? 'unknown',
          disability_kind_cataloged: group.disability_kind_cataloged ?? 'general',
          funding: null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

      // Link the new artifact to the current dataset tags
      if (tags.length > 0) {
        await trx.insertInto('artifact_tags')
          .values(tags.map((tag) => ({ artifact_id: inserted.id, tag_id: tag.tag_id })))
          .execute();
      }
    }

    return true;
  });
}

// find artifact group via individual artifact id 
export async function findArtifactGroup(datasetId: number) {
  const group = await db.selectFrom('artifact_grouping').selectAll().where('dataset_id', '=', datasetId).where('reviewed', '=', true).executeTakeFirst();
  if (!group) {
    return null;
  }
  const artifacts = await db.selectFrom('disability_artifacts')
    .selectAll()
    .where('dataset_id', '=', datasetId)
    .where(({ exists, selectFrom }) => exists(
      selectFrom('artifacts_review')
        .select('review_id')
        .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
        .where('artifacts_review.review_status', '=', 'approved')
    ))
    .orderBy('id', 'asc')
    .execute();
  
  // Group creation copies the same tags to every artifact, so one artifact represents the group
  const tags = artifacts.length === 0 ? [] : await db.selectFrom('artifact_tags')
    .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .select(['tags.id', 'tags.name']).where('artifact_tags.artifact_id', '=', artifacts[0].id).execute();
  const categories = await db.selectFrom('artifact_grouping_disability_categories')
    .innerJoin('disability_categories', 'disability_categories.id', 'artifact_grouping_disability_categories.disability_category_id')
    .select('disability_categories.acronym')
    .where('artifact_grouping_disability_categories.dataset_id', '=', datasetId)
    .execute();
  const disabilityKindCataloged = categories.map((category) => category.acronym);
  return {
    ...group,
    artifacts,
    tags,
    disability_kind_cataloged: disabilityKindCataloged.length > 0
      ? disabilityKindCataloged
      : [group.disability_kind_cataloged ?? 'general'],
  };
}

export async function deletePublishedArtifact(datasetId: number, artifactId: number) {
  return await db.transaction().execute(async (trx) => {
    const artifact = await trx.selectFrom('disability_artifacts')
      .select(['id', 'artifact_type', 'file_path'])
      .where('id', '=', artifactId)
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .where(({ exists, selectFrom }) => exists(
        selectFrom('artifacts_review')
          .select('review_id')
          .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
          .where('artifacts_review.review_status', '=', 'approved')
      ))
      .executeTakeFirst();
    if (!artifact) {
      return null;
    }

    await trx.deleteFrom('artifacts_review')
      .where('artifact_id', '=', artifactId)
      .execute();
    await trx.deleteFrom('disability_artifacts')
      .where('id', '=', artifactId)
      .where('dataset_id', '=', datasetId)
      .execute();

    const remainingArtifact = await trx.selectFrom('disability_artifacts')
      .select('id')
      .where('dataset_id', '=', datasetId)
      .executeTakeFirst();
    if (!remainingArtifact) {
      await trx.deleteFrom('artifact_grouping')
        .where('dataset_id', '=', datasetId)
        .execute();
      return { ...artifact, datasetDeleted: true };
    }

    const funding = await trx.selectFrom('disability_artifacts')
      .select(sql<string | null>`sum(funding)::text`.as('funding'))
      .where('dataset_id', '=', datasetId)
      .executeTakeFirstOrThrow();
    const approvedArtifact = await trx.selectFrom('disability_artifacts')
      .select('disability_artifacts.id')
      .where('disability_artifacts.dataset_id', '=', datasetId)
      .where('disability_artifacts.reviewed', '=', true)
      .where(({ exists, selectFrom }) => exists(
        selectFrom('artifacts_review')
          .select('review_id')
          .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
          .where('artifacts_review.review_status', '=', 'approved')
      ))
      .executeTakeFirst();
    await trx.updateTable('artifact_grouping')
      .set({ funding: funding.funding, reviewed: Boolean(approvedArtifact), updated_at: new Date() })
      .where('dataset_id', '=', datasetId)
      .execute();
    return { ...artifact, datasetDeleted: false };
  });
}

export async function splitArtifactGroup(
  datasetId: number,
  userId: number,
  metadata: {
    artifactIds: number[];
    file_name: string;
    org_id: string;
    dataset_date: string | null;
    dataset_description: string | null;
    funding: string | null;
    tags: string[];
    disability_kind_cataloged: string[];
  },
) {
  return await db.transaction().execute(async (trx) => {
    const group = await trx.selectFrom('artifact_grouping')
      .selectAll()
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .executeTakeFirst();
    if (!group || metadata.artifactIds.length === 0) {
      return null;
    }

    const publishedArtifacts = await trx.selectFrom('disability_artifacts')
      .select(['id', 'funding', 'file_name'])
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .where(({ exists, selectFrom }) => exists(
        selectFrom('artifacts_review')
          .select('review_id')
          .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
          .where('artifacts_review.review_status', '=', 'approved')
      ))
      .execute();
    const selectedArtifacts = publishedArtifacts.filter((artifact) => metadata.artifactIds.includes(artifact.id));
    if (selectedArtifacts.length !== metadata.artifactIds.length
      || selectedArtifacts.length >= publishedArtifacts.length) {
      return null;
    }

    const categoryValues = [...new Set(metadata.disability_kind_cataloged)];
    const categoryRows = await trx.selectFrom('disability_categories')
      .select('id')
      .where('acronym', 'in', categoryValues)
      .execute();
    if (categoryValues.length === 0 || categoryRows.length !== categoryValues.length) {
      return null;
    }

    const hasArtifactFunding = publishedArtifacts.some((artifact) => artifact.funding !== null);
    const selectedIds = selectedArtifacts.map((artifact) => artifact.id);
    const newGroup = await trx.insertInto('artifact_grouping')
      .values({
        file_name: metadata.file_name,
        org_id: metadata.org_id,
        reviewed: true,
        dataset_date: metadata.dataset_date,
        dataset_description: metadata.dataset_description,
        dataset_kind: group.dataset_kind,
        dataset_status: group.dataset_status,
        folder_path: group.folder_path,
        funding: metadata.funding,
        disability_kind_cataloged: categoryValues[0],
      })
      .returning('dataset_id')
      .executeTakeFirstOrThrow();
    const changedAt = new Date();

    await trx.updateTable('disability_artifacts')
      .set({
        dataset_id: newGroup.dataset_id,
        org_id: metadata.org_id,
        dataset_date: metadata.dataset_date,
        dataset_description: metadata.dataset_description,
        disability_kind_cataloged: categoryValues[0],
        updated_at: changedAt,
      })
      .where('id', 'in', selectedIds)
      .where('dataset_id', '=', datasetId)
      .execute();

    await trx.insertInto('artifact_grouping_disability_categories')
      .values(categoryRows.map((category) => ({
        dataset_id: newGroup.dataset_id,
        disability_category_id: category.id,
      })))
      .execute();

    await trx.deleteFrom('artifact_tags')
      .where('artifact_id', 'in', selectedIds)
      .execute();
    const tagIds: number[] = [];
    for (const tagName of metadata.tags) {
      const insertedTag = await trx.insertInto('tags')
        .values({ name: tagName })
        .onConflict((oc) => oc.column('name').doNothing())
        .returning('id')
        .executeTakeFirst();
      const tagId = insertedTag?.id ?? (await trx.selectFrom('tags')
        .select('id')
        .where('name', '=', tagName)
        .executeTakeFirstOrThrow()).id;
      tagIds.push(tagId);
    }
    if (tagIds.length > 0) {
      await trx.insertInto('artifact_tags')
        .values(selectedIds.flatMap((artifactId) => tagIds.map((tagId) => ({ artifact_id: artifactId, tag_id: tagId }))))
        .execute();
    }

    for (const artifact of selectedArtifacts) {
      const changes: ArtifactChange[] = [{
        field: 'Artifact grouping',
        oldValue: group.file_name,
        newValue: metadata.file_name,
      }];
      await trx.insertInto('artifact_change_log').values({
        artifact_id: artifact.id,
        user_id: userId,
        changed_at: changedAt,
        changes: JSON.stringify(changes),
      }).execute();
    }

    if (hasArtifactFunding) {
      const [sourceFunding, newFunding] = await Promise.all([
        trx.selectFrom('disability_artifacts')
          .select(sql<string | null>`sum(funding)::text`.as('funding'))
          .where('dataset_id', '=', datasetId)
          .executeTakeFirstOrThrow(),
        trx.selectFrom('disability_artifacts')
          .select(sql<string | null>`sum(funding)::text`.as('funding'))
          .where('dataset_id', '=', newGroup.dataset_id)
          .executeTakeFirstOrThrow(),
      ]);
      await trx.updateTable('artifact_grouping')
        .set({ funding: sourceFunding.funding, updated_at: changedAt })
        .where('dataset_id', '=', datasetId)
        .execute();
      await trx.updateTable('artifact_grouping')
        .set({ funding: newFunding.funding })
        .where('dataset_id', '=', newGroup.dataset_id)
        .execute();
    } else {
      await trx.updateTable('artifact_grouping')
        .set({ updated_at: changedAt })
        .where('dataset_id', '=', datasetId)
        .execute();
    }

    return newGroup.dataset_id;
  });
}

export async function updateDatasetMetadata(
  datasetId: number,
  userId: number,
  metadata: {
    file_name: string;
    org_id: string;
    dataset_description: string | null;
    tags: string[];
    disability_kind_cataloged: string[];
    fundingByArtifact: Array<{ id: number; funding: string | null }>;
    datasetDateByArtifact: Array<{ id: number; dataset_date: string | null }>;
  },
) {
  // Keep the grouping, its artifacts, tags, and aggregate funding in sync as one transaction
  return await db.transaction().execute(async (trx) => {
    const group = await trx.selectFrom('artifact_grouping')
      .selectAll()
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .executeTakeFirst();

    if (!group) {
      return false;
    }

    // Capture prior values before shared metadata and tags are replaced
    const artifacts = await trx
      .selectFrom('disability_artifacts')
      .select(['id', 'funding', 'dataset_date'])
      .where('dataset_id', '=', datasetId)
      .execute();
    const artifactIds = artifacts.map((artifact) => artifact.id);
    const previousTags = artifactIds.length === 0 ? [] : await trx
      .selectFrom('artifact_tags')
      .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
      .select(['artifact_tags.artifact_id', 'tags.name'])
      .where('artifact_tags.artifact_id', 'in', artifactIds)
      .execute();
    const previousTagsByArtifact = new Map<number, string[]>();
    for (const tag of previousTags) {
      const tags = previousTagsByArtifact.get(tag.artifact_id) ?? [];
      tags.push(tag.name);
      previousTagsByArtifact.set(tag.artifact_id, tags);
    }
    const previousCategories = await trx.selectFrom('artifact_grouping_disability_categories')
      .innerJoin('disability_categories', 'disability_categories.id', 'artifact_grouping_disability_categories.disability_category_id')
      .select('disability_categories.acronym')
      .where('artifact_grouping_disability_categories.dataset_id', '=', datasetId)
      .execute();
    const categoryValues = metadata.disability_kind_cataloged.length > 0
      ? [...new Set(metadata.disability_kind_cataloged)]
      : ['general'];
    const categoryRows = await trx.selectFrom('disability_categories')
      .select('id')
      .where('acronym', 'in', categoryValues)
      .execute();
    if (categoryRows.length !== categoryValues.length) {
      return false;
    }

    const changedAt = new Date();
    await trx.updateTable('artifact_grouping')
      .set({
        file_name: metadata.file_name,
        org_id: metadata.org_id,
        dataset_description: metadata.dataset_description,
        disability_kind_cataloged: categoryValues[0],
        updated_at: changedAt,
      })
      .where('dataset_id', '=', datasetId)
      .where('reviewed', '=', true)
      .execute();

    await trx
      .updateTable('disability_artifacts')
      .set({
        org_id: metadata.org_id,
        dataset_description: metadata.dataset_description,
        disability_kind_cataloged: categoryValues[0],
        updated_at: changedAt,
      })
      .where('dataset_id', '=', datasetId)
      .execute();
    await trx.deleteFrom('artifact_grouping_disability_categories')
      .where('dataset_id', '=', datasetId)
      .execute();
    await trx.insertInto('artifact_grouping_disability_categories')
      .values(categoryRows.map((category) => ({ dataset_id: datasetId, disability_category_id: category.id })))
      .execute();

    for (const artifact of metadata.fundingByArtifact) {
      await trx.updateTable('disability_artifacts')
        .set({ funding: artifact.funding, updated_at: changedAt })
        .where('id', '=', artifact.id)
        .where('dataset_id', '=', datasetId)
        .execute();
    }

    for (const artifact of metadata.datasetDateByArtifact) {
      await trx.updateTable('disability_artifacts')
        .set({ dataset_date: artifact.dataset_date, updated_at: changedAt })
        .where('id', '=', artifact.id)
        .where('dataset_id', '=', datasetId)
        .execute();
    }

    const hasArtifactFunding = artifacts.some((artifact) => artifact.funding !== null)
      || metadata.fundingByArtifact.some((artifact) => artifact.funding !== null);
    // Keep a submitted dataset-level total when no per-artifact breakdown exists.
    if (hasArtifactFunding) {
      const fundingTotal = await trx
        .selectFrom('disability_artifacts')
        .select(sql<string | null>`sum(funding)::text`.as('funding'))
        .where('dataset_id', '=', datasetId)
        .executeTakeFirstOrThrow();
      await trx.updateTable('artifact_grouping')
        .set({ funding: fundingTotal.funding })
        .where('dataset_id', '=', datasetId)
        .execute();
    }

    // add tags to each artifact in artifact grouping
    if (artifactIds.length > 0) {
      await trx.deleteFrom('artifact_tags').where('artifact_id', 'in', artifactIds).execute();
      const tagIds: number[] = [];
      for (const tagName of metadata.tags) {
        const insertedTag = await trx
          .insertInto('tags')
          .values({ name: tagName })
          .onConflict((oc) => oc.column('name').doNothing())
          .returning('id')
          .executeTakeFirst();
        const tagId = insertedTag?.id ?? (await trx
          .selectFrom('tags')
          .select('id')
          .where('name', '=', tagName)
          .executeTakeFirstOrThrow()).id;
        tagIds.push(tagId);
      }

      // make sure to link each artifact to each tag
      if (tagIds.length > 0) {
        await trx.insertInto('artifact_tags').values(
          artifactIds.flatMap((artifactId) => tagIds.map((tagId) => ({ artifact_id: artifactId, tag_id: tagId }))),
        ).execute();
      }
    }

    // Shared metadata affects every artifact, so write a separate diff for each one.
    const fundingByArtifact = new Map(metadata.fundingByArtifact.map((artifact) => [artifact.id, artifact.funding]));
    const datasetDateByArtifact = new Map(metadata.datasetDateByArtifact.map((artifact) => [artifact.id, artifact.dataset_date]));
    for (const artifact of artifacts) {
      const changes: ArtifactChange[] = [];
      const addChange = (field: string, oldValue: string | null, newValue: string | null) => {
        if (oldValue !== newValue) {
          changes.push({ field, oldValue, newValue });
        }
      };
      addChange('Dataset name', group.file_name, metadata.file_name);
      addChange('Source', group.org_id, metadata.org_id);
      addChange('Description', group.dataset_description, metadata.dataset_description);

      const oldTags = [...(previousTagsByArtifact.get(artifact.id) ?? [])].sort();
      const newTags = [...metadata.tags].sort();
      if (JSON.stringify(oldTags) !== JSON.stringify(newTags)) {
        addChange('Tags', oldTags.length ? oldTags.join(', ') : null, newTags.length ? newTags.join(', ') : null);
      }
      const oldCategories = previousCategories.map((category) => category.acronym).sort();
      const newCategories = [...categoryValues].sort();
      if (JSON.stringify(oldCategories) !== JSON.stringify(newCategories)) {
        addChange('Disability categories', oldCategories.length ? oldCategories.join(', ') : null, newCategories.join(', '));
      }

      addChange('Funding', artifact.funding, fundingByArtifact.get(artifact.id) ?? null);
      addChange('Publication date', artifact.dataset_date, datasetDateByArtifact.get(artifact.id) ?? null);
      if (changes.length > 0) {
        await trx.insertInto('artifact_change_log').values({
          artifact_id: artifact.id,
          user_id: userId,
          changed_at: changedAt,
          changes: JSON.stringify(changes),
        }).execute();
      }
    }

    return true;
  });
}

export async function getArtifactChangeLog(datasetId: number, artifactId: number) {
  // Only serve history for an artifact that belongs to a published dataset
  const artifact = await db.selectFrom('disability_artifacts')
    .innerJoin('artifact_grouping', 'artifact_grouping.dataset_id', 'disability_artifacts.dataset_id')
    .select(['disability_artifacts.id', 'disability_artifacts.file_name', 'artifact_grouping.file_name as dataset_name'])
    .where('disability_artifacts.id', '=', artifactId)
    .where('disability_artifacts.dataset_id', '=', datasetId)
    .where('disability_artifacts.reviewed', '=', true)
    .where('artifact_grouping.reviewed', '=', true)
    .executeTakeFirst();

  if (!artifact) {
    return null;
  }

  const changes = await db.selectFrom('artifact_change_log')
    .leftJoin('users', 'users.user_id', 'artifact_change_log.user_id')
    .select([
      'artifact_change_log.change_id',
      'artifact_change_log.changed_at',
      'artifact_change_log.changes',
      'users.username',
    ])
    .where('artifact_change_log.artifact_id', '=', artifactId)
    .orderBy('artifact_change_log.changed_at', 'desc')
    .orderBy('artifact_change_log.change_id', 'desc')
    .execute();

  return { artifact, changes };
}

export async function findArtifactsByTags(tagNames: string[]) {
  return await db
    .selectFrom('disability_artifacts')
    .selectAll('disability_artifacts')
    .innerJoin('artifact_tags', 'artifact_tags.artifact_id', 'disability_artifacts.id')
    .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .where('tags.name', 'in', tagNames)
    .where('disability_artifacts.reviewed', '=', true)
    .distinct()
    .execute();
}

export async function findArtifactsByOrgSource(orgSource: string) {
  return await db
    .selectFrom('disability_artifacts')
    .selectAll()
    .where('org_id', '=', orgSource)
    .where('reviewed', '=', true)
    .execute();
}

// Find artifacts with full metadata and tags
export async function findArtifactWithTags(artifactId: number) {
  const artifact = await db
    .selectFrom('disability_artifacts')
    .selectAll()
    .where('id', '=', artifactId)
    .where('reviewed', '=', true)
    .where(({ exists, selectFrom }) => exists(
      selectFrom('artifacts_review')
        .select('review_id')
        .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
        .where('artifacts_review.review_status', '=', 'approved')
    ))
    .executeTakeFirst();

  if (!artifact) {
    return null;
  }

  const tags = await db
    .selectFrom('artifact_tags')
    .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .select(['tags.id', 'tags.name'])
    .where('artifact_tags.artifact_id', '=', artifactId)
    .execute();

  return {
    ...artifact,
    tags: tags.map(t => ({ id: t.id, name: t.name }))
  };
}

export async function searchArtifacts(query: string) {
	const words = query.trim().split(/\s+/).filter(Boolean);
  let request = db
    .selectFrom('disability_artifacts')
    .leftJoin('artifact_tags', 'artifact_tags.artifact_id', 'disability_artifacts.id')
    .leftJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .selectAll('disability_artifacts')
    .distinct();

  request = request.where('disability_artifacts.reviewed', '=', true);
  request = request.where(({ exists, selectFrom }) => exists(
    selectFrom('artifacts_review')
      .select('review_id')
      .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
      .where('artifacts_review.review_status', '=', 'approved')
  ));

	// Each term must match at least one searchable field; terms can match different fields.
	for (const word of words) {
		const searchTerm = `%${word}%`;
		request = request.where((eb) =>
			eb.or([
				eb('file_name', 'ilike', searchTerm),
				eb('org_id', 'ilike', searchTerm),
				eb('artifact_type', 'ilike', searchTerm),
        eb('tags.name', 'ilike', searchTerm),
			])
		);
	}

	return await request.execute();
}

export async function findPendingArtifact(artifactId: number) {
  const artifact = await db
    .selectFrom('disability_artifacts')
    .innerJoin('artifact_grouping', 'artifact_grouping.dataset_id', 'disability_artifacts.dataset_id')
    .selectAll('disability_artifacts')
    // Keep the submitted total available to reviewers without treating it as per-artifact funding
    .select('artifact_grouping.funding as dataset_funding')
    .select('artifact_grouping.dataset_date as grouping_dataset_date')
    .where('disability_artifacts.id', '=', artifactId)
    .where('disability_artifacts.reviewed', '=', false)
    .where(({ not, exists, selectFrom }) => not(exists(
      selectFrom('artifacts_review')
        .select('review_id')
        .whereRef('artifacts_review.artifact_id', '=', 'disability_artifacts.id')
    )))
    .executeTakeFirst();

  if (!artifact) {
    return undefined;
  }

  return { ...artifact, grouping_dataset_date: artifact.grouping_dataset_date };
}

// Metadata accepted during approval; denied reviews do not apply these edits.
export interface ArtifactReviewEdits {
  dataset_description: string | null;
  funding: string | null;
  dataset_date: string | null;
  dataset_kind: string;
  dataset_status: string;
  org_id: string;
  tags: string[];
}

export async function getUserById(userId: number) {
  return await db
    .selectFrom('users')
    .select(['user_id', 'username', 'email', 'reputation', 'flag_amount', 'is_locked', 'created_at'])
    .where('user_id', '=', userId)
    .executeTakeFirst();
}

export async function getUserPasswordHash(userId: number) {
  const user = await db
    .selectFrom('users')
    .select('password_hash')
    .where('user_id', '=', userId)
    .executeTakeFirst();
  return user?.password_hash ?? null;
}

export async function updateUserProfile(userId: number, username: string, email: string) {
  return await db
    .updateTable('users')
    .set({ username, email })
    .where('user_id', '=', userId)
    .returning(['user_id', 'username', 'email'])
    .executeTakeFirst();
}

export async function updateUserPassword(userId: number, passwordHash: string) {
  const updated = await db
    .updateTable('users')
    .set({ password_hash: passwordHash })
    .where('user_id', '=', userId)
    .returning(['user_id'])
    .executeTakeFirst();
  return Boolean(updated);
}

export async function getPendingArtifactTags(artifactId: number) {
  return await db
    .selectFrom('artifact_tags')
    .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
    .select(['tags.id', 'tags.name'])
    .where('artifact_tags.artifact_id', '=', artifactId)
    .execute();
}

export async function reviewArtifact(
  artifactId: number,
  userId: number,
  status: 'approved' | 'denied',
  edits?: ArtifactReviewEdits,
) {

  // Apply edits and the review decision atomically so group status and totals cannot lag behind
  return await db.transaction().execute(async (trx) => {

    // Do not replace a submitted dataset total unless the reviewer changes this artifact's amount
    let shouldRecalculateFundingTotal = false;
    
    // Load the target artifact and its grouping state before applying review changes
    const artifactBeforeReview = await trx.selectFrom('disability_artifacts')
      .selectAll()
      .where('id', '=', artifactId)
      .executeTakeFirstOrThrow();

    const groupBeforeReview = await trx.selectFrom('artifact_grouping')
      .select(['reviewed', 'file_name'])
      .where('dataset_id', '=', artifactBeforeReview.dataset_id)
      .executeTakeFirstOrThrow();

    if (status === 'approved' && edits) {
      // Record the before/after values in the same transaction as the approval
      shouldRecalculateFundingTotal = artifactBeforeReview.funding !== edits.funding;
      const previousTags = await trx.selectFrom('artifact_tags')
        .innerJoin('tags', 'tags.id', 'artifact_tags.tag_id')
        .select('tags.name')
        .where('artifact_tags.artifact_id', '=', artifactId)
        .execute();
      const changes: ArtifactChange[] = [
        { field: 'Review status', oldValue: 'Pending review', newValue: 'Approved' },
      ];
      const addReviewChange = (field: string, oldValue: string | null, newValue: string | null) => {
        if (oldValue !== newValue) {
          changes.push({ field, oldValue, newValue });
        }
      };
    
      addReviewChange('Description', artifactBeforeReview.dataset_description, edits.dataset_description);
      addReviewChange('Publication date', artifactBeforeReview.dataset_date, edits.dataset_date);
      addReviewChange('Dataset kind', artifactBeforeReview.dataset_kind, edits.dataset_kind);
      addReviewChange('Dataset status', artifactBeforeReview.dataset_status, edits.dataset_status);
      addReviewChange('Source', artifactBeforeReview.org_id, edits.org_id);
      addReviewChange('Funding', artifactBeforeReview.funding, edits.funding);
      const oldTagNames = previousTags.map((tag) => tag.name).sort();
      const newTagNames = [...edits.tags].sort();
      if (JSON.stringify(oldTagNames) !== JSON.stringify(newTagNames)) {
        changes.push({
          field: 'Tags',
          oldValue: oldTagNames.length ? oldTagNames.join(', ') : null,
          newValue: newTagNames.length ? newTagNames.join(', ') : null,
        });
      }

      // Record an approved addition on its own history and the histories of existing group artifacts
      if (groupBeforeReview.reviewed) {
        changes.push({
          field: 'Added to dataset',
          oldValue: null,
          newValue: groupBeforeReview.file_name,
        });
        const existingArtifacts = await trx.selectFrom('disability_artifacts')
          .select('id')
          .where('dataset_id', '=', artifactBeforeReview.dataset_id)
          .where('id', '!=', artifactId)
          .where('reviewed', '=', true)
          .execute();
        for (const existingArtifact of existingArtifacts) {
          await trx.insertInto('artifact_change_log').values({
            artifact_id: existingArtifact.id,
            user_id: userId,
            changes: JSON.stringify([{
              field: 'Artifact added',
              oldValue: null,
              newValue: artifactBeforeReview.file_name,
            }]),
          }).execute();
        }
      }

      await trx
        .updateTable('disability_artifacts')
        .set({
          dataset_description: edits.dataset_description,
          funding: edits.funding,
          dataset_date: edits.dataset_date,
          dataset_kind: edits.dataset_kind,
          dataset_status: edits.dataset_status,
          org_id: edits.org_id,
        })
        .where('id', '=', artifactId)
        .execute();

      await trx.deleteFrom('artifact_tags').where('artifact_id', '=', artifactId).execute();
      for (const tagName of edits.tags) {
        const tag = await trx
          .insertInto('tags')
          .values({ name: tagName })
          .onConflict((oc) => oc.column('name').doNothing())
          .returning('id')
          .executeTakeFirst();
        const tagId = tag?.id ?? (await trx
          .selectFrom('tags')
          .select('id')
          .where('name', '=', tagName)
          .executeTakeFirstOrThrow()).id;
        await trx.insertInto('artifact_tags')
          .values({ artifact_id: artifactId, tag_id: tagId })
          .onConflict((oc) => oc.doNothing())
          .execute();
      }

      await trx.insertInto('artifact_change_log').values({
        artifact_id: artifactId,
        user_id: userId,
        changes: JSON.stringify(changes),
      }).execute();
    }

    const artifactGroupId = artifactBeforeReview.dataset_id;
    if (status === 'denied') {
      await trx.deleteFrom('disability_artifacts')
        .where('id', '=', artifactId)
        .execute();
    } else {
      await trx.insertInto('artifacts_review').values({
        artifact_id: artifactId,
        user_id: userId,
        review_status: status,
        review_ratings: null,
      }).execute();

      await trx
        .updateTable('disability_artifacts')
        .set({ reviewed: true, updated_at: new Date() })
        .where('id', '=', artifactId)
        .execute();
    }

    if (status === 'approved' && edits) {
      await trx.updateTable('artifact_grouping')
        .set({
          dataset_description: edits.dataset_description,
          dataset_kind: edits.dataset_kind,
          dataset_status: edits.dataset_status,
          org_id: edits.org_id,
          updated_at: new Date(),
        })
        .where('dataset_id', '=', artifactGroupId)
        .execute();
    }
    if (shouldRecalculateFundingTotal) {
      const fundingTotal = await trx
        .selectFrom('disability_artifacts')
        .select(sql<string | null>`sum(funding)::text`.as('funding'))
        .where('dataset_id', '=', artifactGroupId)
        .executeTakeFirstOrThrow();
      await trx.updateTable('artifact_grouping')
        .set({ funding: fundingTotal.funding })
        .where('dataset_id', '=', artifactGroupId)
        .execute();
    }

    const remainingArtifact = await trx
      .selectFrom('disability_artifacts')
      .select('id')
      .where('dataset_id', '=', artifactGroupId)
      .executeTakeFirst();
    if (!remainingArtifact) {
      await trx.deleteFrom('artifact_grouping')
        .where('dataset_id', '=', artifactGroupId)
        .execute();
    } else {
      const approvedArtifact = await trx
        .selectFrom('disability_artifacts')
        .select('id')
        .where('dataset_id', '=', artifactGroupId)
        .where('reviewed', '=', true)
        .executeTakeFirst();
      await trx.updateTable('artifact_grouping')
        .set({ reviewed: Boolean(approvedArtifact), updated_at: new Date() })
        .where('dataset_id', '=', artifactGroupId)
        .execute();
    }

    if (status === 'approved') {
      await trx
        .updateTable('users')
        .set(({ eb }) => ({ reputation: eb('reputation', '+', REP_FOR_APPROVED_REVIEW) }))
        .where('user_id', '=', userId)
        .execute();
    }

    return true;
  });
}

export async function getReviewComments(artifactId: number, viewerUserId?: number) {
  const comments = await db
    .selectFrom('review_comments')
    .innerJoin('users', 'users.user_id', 'review_comments.user_id')
    .select([
      'review_comments.comment_id',
      'review_comments.artifact_id',
      'review_comments.parent_comment_id',
      'review_comments.user_id',
      'review_comments.comment_text',
      'review_comments.comment_date',
      'review_comments.edited_at',
      'users.username',
      'users.reputation',
      'users.flag_amount',
    ])
    .where('review_comments.artifact_id', '=', artifactId)
    .orderBy('review_comments.comment_date', 'asc')
    .execute();

  if (comments.length === 0) {
    return comments.map((comment) => ({ ...comment, like_count: 0, liked_by_user: false }));
  }

  const likes = await db
    .selectFrom('comment_likes')
    .select(['comment_id', 'user_id'])
    .where('comment_id', 'in', comments.map((comment) => comment.comment_id))
    .execute();
  const likeCounts = new Map<number, number>();
  for (const like of likes) {
    likeCounts.set(like.comment_id, (likeCounts.get(like.comment_id) ?? 0) + 1);
  }

  return comments.map((comment) => ({
    ...comment,
    like_count: likeCounts.get(comment.comment_id) ?? 0,
    liked_by_user: viewerUserId !== undefined
      && likes.some((like) => like.comment_id === comment.comment_id && like.user_id === viewerUserId),
  }));
}

// Toggle a like on a comment. Liking awards the comment author reputation and
// unliking takes it back, so a like can only ever count once per user. Users
// cannot like their own comments.
export async function toggleCommentLike(commentId: number, userId: number) {
  return await db.transaction().execute(async (trx) => {
    const comment = await trx
      .selectFrom('review_comments')
      .select(['comment_id', 'user_id'])
      .where('comment_id', '=', commentId)
      .executeTakeFirst();
    if (!comment) {
      return null;
    }

    const likeCount = async () => {
      const row = await trx
        .selectFrom('comment_likes')
        .select(sql<number>`count(*)`.as('count'))
        .where('comment_id', '=', commentId)
        .executeTakeFirstOrThrow();
      return Number(row.count);
    };

    if (comment.user_id === userId) {
      return { liked: false, likeCount: await likeCount() };
    }

    const existing = await trx
      .selectFrom('comment_likes')
      .select(['comment_id', 'user_id'])
      .where('comment_id', '=', commentId)
      .where('user_id', '=', userId)
      .executeTakeFirst();

    const author = await trx
      .selectFrom('users')
      .select('reputation')
      .where('user_id', '=', comment.user_id)
      .executeTakeFirstOrThrow();

    if (existing) {
      await trx
        .deleteFrom('comment_likes')
        .where('comment_id', '=', commentId)
        .where('user_id', '=', userId)
        .execute();
      await trx
        .updateTable('users')
        .set({ reputation: Math.max(0, author.reputation - REP_FOR_COMMENT_LIKE) })
        .where('user_id', '=', comment.user_id)
        .execute();
      return { liked: false, likeCount: await likeCount() };
    }

    await trx
      .insertInto('comment_likes')
      .values({ comment_id: commentId, user_id: userId })
      .execute();
    await trx
      .updateTable('users')
      .set({ reputation: author.reputation + REP_FOR_COMMENT_LIKE })
      .where('user_id', '=', comment.user_id)
      .execute();
    return { liked: true, likeCount: await likeCount() };
  });
}

export async function createDatasetSuggestion(
  datasetId: number,
  userId: number,
  suggestionType: SuggestionTypeValue,
  suggestionText: string,
) {
  const dataset = await db
    .selectFrom('artifact_grouping')
    .select('dataset_id')
    .where('dataset_id', '=', datasetId)
    .where('reviewed', '=', true)
    .executeTakeFirst();
  if (!dataset) {
    return null;
  }

  return await db
    .insertInto('dataset_suggestions')
    .values({
      dataset_id: datasetId,
      user_id: userId,
      suggestion_type: suggestionType,
      suggestion_text: suggestionText,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function getDatasetSuggestions(datasetId: number) {
  return await db
    .selectFrom('dataset_suggestions')
    .innerJoin('users', 'users.user_id', 'dataset_suggestions.user_id')
    .select([
      'dataset_suggestions.suggestion_id',
      'dataset_suggestions.dataset_id',
      'dataset_suggestions.user_id',
      'dataset_suggestions.suggestion_type',
      'dataset_suggestions.suggestion_text',
      'dataset_suggestions.status',
      'dataset_suggestions.reviewed_by',
      'dataset_suggestions.reviewed_at',
      'dataset_suggestions.created_at',
      'users.username',
      'users.reputation',
      'users.flag_amount',
    ])
    .where('dataset_suggestions.dataset_id', '=', datasetId)
    .orderBy('dataset_suggestions.created_at', 'desc')
    .execute();
}

export async function getPendingSuggestions() {
  return await db
    .selectFrom('dataset_suggestions')
    .innerJoin('users', 'users.user_id', 'dataset_suggestions.user_id')
    .innerJoin('artifact_grouping', 'artifact_grouping.dataset_id', 'dataset_suggestions.dataset_id')
    .select([
      'dataset_suggestions.suggestion_id',
      'dataset_suggestions.dataset_id',
      'dataset_suggestions.user_id',
      'dataset_suggestions.suggestion_type',
      'dataset_suggestions.suggestion_text',
      'dataset_suggestions.status',
      'dataset_suggestions.reviewed_by',
      'dataset_suggestions.reviewed_at',
      'dataset_suggestions.created_at',
      'users.username',
      'users.reputation',
      'users.flag_amount',
      'artifact_grouping.file_name as dataset_name',
    ])
    .where('dataset_suggestions.status', '=', 'pending')
    .orderBy('dataset_suggestions.created_at', 'asc')
    .execute();
}

export async function getUserSuggestions(userId: number) {
  return await db
    .selectFrom('dataset_suggestions')
    .innerJoin('users', 'users.user_id', 'dataset_suggestions.user_id')
    .innerJoin('artifact_grouping', 'artifact_grouping.dataset_id', 'dataset_suggestions.dataset_id')
    .select([
      'dataset_suggestions.suggestion_id',
      'dataset_suggestions.dataset_id',
      'dataset_suggestions.user_id',
      'dataset_suggestions.suggestion_type',
      'dataset_suggestions.suggestion_text',
      'dataset_suggestions.status',
      'dataset_suggestions.reviewed_by',
      'dataset_suggestions.reviewed_at',
      'dataset_suggestions.created_at',
      'users.username',
      'users.reputation',
      'users.flag_amount',
      'artifact_grouping.file_name as dataset_name',
    ])
    .where('dataset_suggestions.user_id', '=', userId)
    .orderBy('dataset_suggestions.created_at', 'desc')
    .execute();
}

// Accepting a suggestion awards its author reputation. Category and tag
// suggestions are also applied to the dataset when they name a known
// category or a short tag; other types are left for a reviewer to apply by
// editing the dataset. Authors cannot review their own suggestions.
export async function reviewDatasetSuggestion(
  suggestionId: number,
  reviewerUserId: number,
  decision: 'accepted' | 'rejected',
) {
  return await db.transaction().execute(async (trx) => {
    const suggestion = await trx
      .selectFrom('dataset_suggestions')
      .selectAll()
      .where('suggestion_id', '=', suggestionId)
      .where('status', '=', 'pending')
      .executeTakeFirst();
    if (!suggestion || suggestion.user_id === reviewerUserId) {
      return null;
    }

    const updated = await trx
      .updateTable('dataset_suggestions')
      .set({ status: decision, reviewed_by: reviewerUserId, reviewed_at: new Date() })
      .where('suggestion_id', '=', suggestionId)
      .where('status', '=', 'pending')
      .returning(['suggestion_id'])
      .executeTakeFirst();
    if (!updated) {
      return null;
    }

    if (decision !== 'accepted') {
      return { status: decision };
    }

    await trx
      .updateTable('users')
      .set(({ eb }) => ({ reputation: eb('reputation', '+', REP_FOR_ACCEPTED_SUGGESTION) }))
      .where('user_id', '=', suggestion.user_id)
      .execute();

    if (suggestion.suggestion_type === 'category') {
      const proposed = suggestion.suggestion_text.trim().toLowerCase();
      const category = await trx
        .selectFrom('disability_categories')
        .select('id')
        .where((eb) => eb.or([
          eb(sql`lower(acronym)`, '=', proposed),
          eb(sql`lower(description)`, '=', proposed),
        ]))
        .executeTakeFirst();
      if (category) {
        await trx
          .insertInto('artifact_grouping_disability_categories')
          .values({ dataset_id: suggestion.dataset_id, disability_category_id: category.id })
          .onConflict((oc) => oc.doNothing())
          .execute();
      }
    } else if (suggestion.suggestion_type === 'tag') {
      const tagNames = [...new Set(
        suggestion.suggestion_text.split(',').map((tag) => tag.trim()).filter((tag) => tag.length > 0 && tag.length <= 25),
      )];
      if (tagNames.length > 0) {
        const artifacts = await trx
          .selectFrom('disability_artifacts')
          .select('id')
          .where('dataset_id', '=', suggestion.dataset_id)
          .execute();
        for (const tagName of tagNames) {
          const insertedTag = await trx
            .insertInto('tags')
            .values({ name: tagName })
            .onConflict((oc) => oc.column('name').doNothing())
            .returning('id')
            .executeTakeFirst();
          const tagId = insertedTag?.id ?? (await trx
            .selectFrom('tags')
            .select('id')
            .where('name', '=', tagName)
            .executeTakeFirstOrThrow()).id;
          if (artifacts.length > 0) {
            await trx
              .insertInto('artifact_tags')
              .values(artifacts.map((artifact) => ({ artifact_id: artifact.id, tag_id: tagId })))
              .onConflict((oc) => oc.doNothing())
              .execute();
          }
        }
      }
    }

    return { status: decision };
  });
}

export async function createReviewComment(
  artifactId: number,
  userId: number,
  commentText: string,
  parentCommentId: number | null = null,
) {
  if (parentCommentId !== null) {

    // Replies must stay within the same artifact's discussion thread
    const parent = await db
      .selectFrom('review_comments')
      .select('comment_id')
      .where('comment_id', '=', parentCommentId)
      .where('artifact_id', '=', artifactId)
      .executeTakeFirst();

    if (!parent){
      return null;
    }
  }

  return await db
    .insertInto('review_comments')
    .values({
      artifact_id: artifactId,
      parent_comment_id: parentCommentId,
      user_id: userId,
      comment_text: commentText,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function updateReviewComment(commentId: number, userId: number, commentText: string) {
  return await db
    .updateTable('review_comments')
    .set({ comment_text: commentText, edited_at: new Date() })
    .where('comment_id', '=', commentId)
    .where('user_id', '=', userId)
    .returning(['comment_id'])
    .executeTakeFirst();
}

export async function findUserByLogin(login: string) {
  return await db.selectFrom('users').selectAll()
    .where((eb) => eb.or([eb('email', '=', login), eb('username', '=', login)]))
    .executeTakeFirst();
}

export async function createUser(username: string, email: string, passwordHash: string) {
  return await db.insertInto('users')
    .values({ username, email, password_hash: passwordHash })
    .returning(['user_id', 'username', 'email', 'is_locked'])
    .executeTakeFirstOrThrow();
}


export interface UploadResult {
  storedName: string;
  filePath: string; // This is what goes into the database
}