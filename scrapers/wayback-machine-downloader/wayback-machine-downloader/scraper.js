#!/usr/bin/env node

import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";

import { WaybackMachineDownloader } from "./lib/downloader.js";
import { fetchWayback } from "./lib/wayback-fetch.js";

const START_URL = "https://www.cdc.gov/nchs/nhis/documentation/2026-nhis.html";
const ARCHIVE_ROOT = "https://web.archive.org";
const DEFAULT_OUTPUT = path.resolve("nhis-2026-data");
const DEFAULT_MAX_PAGES = 1000;
const DEFAULT_MAX_DEPTH = 20;

// accepted download extensions
const downloadableExtensions = new Set([
  ".7z", ".csv", ".dat", ".dbf", ".dta", ".gz", ".mdb", ".pdf", ".sav",
  ".sas", ".sas7bdat", ".sps", ".txt", ".zip", ".xlsx"
]);

function parseArgs(argv) {
  const options = {
    startUrl: START_URL,
    output: DEFAULT_OUTPUT,
    maxPages: DEFAULT_MAX_PAGES,
    maxDepth: DEFAULT_MAX_DEPTH,
    singlePage: false,
    maxPagesSpecified: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--start-url") options.startUrl = argv[++i];
    else if (arg === "--output") options.output = path.resolve(argv[++i]);
    else if (arg === "--max-pages") {
      options.maxPages = Number(argv[++i]);
      options.maxPagesSpecified = true;
    }
    else if (arg === "--max-depth") options.maxDepth = Number(argv[++i]);
    else if (arg === "--single-page") options.singlePage = true;
    else if (arg === "--help") {
      console.log(
        "Usage: node brfss-scraper.js [--start-url URL] [--output DIRECTORY] " +
        "[--max-pages N] [--max-depth N] [--single-page]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!options.startUrl || !Number.isInteger(options.maxPages) || options.maxPages < 1) {
    throw new Error("--start-url and --max-pages must be valid");
  }
  if (!Number.isInteger(options.maxDepth) || options.maxDepth < 0) {
    throw new Error("--max-depth must be a non-negative integer");
  }
  return options;
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function csvRow(values) {
  return values.map(csvCell).join(",");
}

function isSameSite(url, startUrl) {
  const candidate = new URL(url);
  const start = new URL(startUrl);
  const candidateHost = candidate.hostname.toLowerCase().replace(/^www\./, "");
  const startHost = start.hostname.toLowerCase().replace(/^www\./, "");
  return candidateHost === startHost;
}

function getSectionPath(startUrl) {
  const pathname = new URL(startUrl).pathname;
  if (pathname === "/") return "/";
  if (pathname.endsWith("/")) return pathname.replace(/\/+$/, "") || "/";

  // Use the page filename's stem as the section root, e.g. /acs.html -> /acs/.
  const leaf = pathname.slice(pathname.lastIndexOf("/") + 1);
  const extension = path.posix.extname(leaf);
  let sectionPath = extension ? pathname.slice(0, -extension.length) : pathname;
  if (/\/(?:index|default|home)$/i.test(sectionPath)) {
    sectionPath = sectionPath.slice(0, sectionPath.lastIndexOf("/")) || "/";
  }
  return sectionPath.replace(/\/+$/, "") || "/";
}


// check if we're still on the same site
function isWithinStartSection(url, startUrl) {
  const candidate = new URL(url);
  const start = new URL(startUrl);
  if (!isSameSite(candidate.href, start.href)) return false;
  if (candidate.pathname === start.pathname) return true;

  const sectionPath = getSectionPath(startUrl);
  return sectionPath === "/" ||
    candidate.pathname === sectionPath ||
    candidate.pathname.startsWith(`${sectionPath}/`);
}

function normalizeOriginalUrl(href, pageUrl) {
  if (!href || /^(#|javascript:|mailto:|tel:|data:)/i.test(href.trim())) {
    return null;
  }

  try {
    const candidate = new URL(href, pageUrl);
    candidate.hash = "";
    if (!/^https?:$/i.test(candidate.protocol)) {
      return null;
    }
    return candidate.href;
  } catch {
    return null;
  }
}

function isDownloadCandidate(url) {
  const parsed = new URL(url);
  const extension = path.posix.extname(parsed.pathname).toLowerCase();
  return downloadableExtensions.has(extension);
}

async function getSnapshots(originalUrl, includeDuplicateSnapshots = false) {
  const endpoint = new URL("https://web.archive.org/cdx/search/cdx");
  const params = new URLSearchParams({
    url: originalUrl,
    output: "json",
    fl: "timestamp,original,statuscode,mimetype",
    filter: "statuscode:200",
    sort: "timestamp",
    from: "1990",
    to: "2026",
  });
  // Single-page mode needs every CDX capture, including repeated content digests.
  if (!includeDuplicateSnapshots) params.set("collapse", "digest");
  endpoint.search = params;

  const response = await fetchWayback(endpoint);
  if (!response.ok) {
    throw new Error(`CDX request failed (${response.status}) for ${originalUrl}`);
  }
  
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length < 2) {
    return [];
  }

  const headers = rows[0];
  return rows.slice(1)
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index]])))
    .filter((snapshot) => snapshot.timestamp && snapshot.original)
    .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
}

async function fetchSnapshot(snapshot) {
  const archiveUrl = `${ARCHIVE_ROOT}/web/${snapshot.timestamp}id_/${snapshot.original}`;
  const response = await fetchWayback(archiveUrl, { redirect: "follow" });
  if (!response.ok) {
    throw new Error(`Archive page request failed (${response.status}) for ${snapshot.original}`);
  }
  const contentType = response.headers.get("content-type") || "";
  if (!/html|text/i.test(contentType)) {
    throw new Error(`Archive page returned non-HTML content (${contentType}) for ${snapshot.original}`);
  }
  return { archiveUrl, html: await response.text() };
}

async function writeCatalog(catalogPath, rows) {
  const header = [
    "source_page",
    "source_archive_url",
    "linked_url",
    "linked_archive_url",
    "relationship",
    "depth",
    "archived_at",
    "status",
  ];
  const content = [csvRow(header), ...rows.map((row) => csvRow(header.map((key) => row[key])))].join("\n");
  await fs.writeFile(catalogPath, `${content}\n`, "utf8");
}

async function downloadFile(downloader, snapshot, outputDirectory) {
  downloader.directory = path.join(outputDirectory, "snapshots", snapshot.timestamp);
  const originalPath = new URL(snapshot.original).pathname || snapshot.original;
  const extension = path.posix.extname(originalPath);
  // Keep the archive timestamp in each filename so it remains identifiable outside its snapshot folder.
  const fileId =
    `${originalPath.slice(0, originalPath.length - extension.length)}` +
    `-archive-date-${snapshot.timestamp}${extension}`;
  const paths = downloader.assetManager.determinePaths(snapshot.original, fileId);
  if (!paths) return false;

  const existed = await fs.stat(paths.filePath).then(() => true).catch(() => false);
  downloader._processed = 0;
  const downloaded = await downloader._download_single(
    { file_url: snapshot.original, timestamp: snapshot.timestamp, file_id: fileId },
    1,
  );
  const fileExists = await fs.stat(paths.filePath).then(() => true).catch(() => false);
  if (downloaded && fileExists && !existed) {
    console.log(`Downloaded ${snapshot.original} (${snapshot.timestamp})`);
  }
  return downloaded && fileExists;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const startUrl = new URL(options.startUrl).href;
  await fs.mkdir(options.output, { recursive: true });

  // change if you want another path
  const catalogPath = path.join(options.output, "cdc-nhis-pages.csv");
  const catalog = [];
  const queue = [{
    url: startUrl,
    depth: 0,
    parent: "",
    snapshots: null,
    snapshotIndex: 0,
  }];
  const visited = new Set();

  // Track queued URLs too, so links repeated across pages or snapshots are only enqueued once.
  const queued = new Set([startUrl]);
  const downloaded = new Set();
  const downloadParents = new Map();
  let processedSnapshots = 0;
  const downloader = new WaybackMachineDownloader({
    base_url: startUrl,
    exact_url: true,
    directory: options.output,
    rewrite_mode: "as-is",
    threads_count: 1,
  });

  // In single-page mode the default page limit must not silently omit older or newer captures.
  const canProcessMorePages = () =>
    !options.singlePage || !options.maxPagesSpecified || processedSnapshots < options.maxPages;
  while (queue.length > 0 && canProcessMorePages()) {
    const current = queue.shift();
    queued.delete(current.url);
    if (current.depth > options.maxDepth) continue;

    try {
      if (current.snapshots === null) {
        current.snapshots = await getSnapshots(current.url, options.singlePage);
        visited.add(current.url);
      }

      if (current.snapshots.length === 0) {
        catalog.push({
          source_page: current.parent || current.url,
          source_archive_url: "",
          linked_url: current.url,
          linked_archive_url: "",
          relationship: "page",
          depth: current.depth,
          archived_at: "",
          status: "no snapshot",
        });
        continue;
      }

      const snapshot = current.snapshots[current.snapshotIndex];
      current.snapshotIndex += 1;
      processedSnapshots += 1;
      const page = await fetchSnapshot(snapshot);
      if (page) {
        catalog.push({
          source_page: current.parent || current.url,
          source_archive_url: page.archiveUrl,
          linked_url: current.url,
          linked_archive_url: page.archiveUrl,
          relationship: current.parent ? "followed page" : "start page",
          depth: current.depth,
          archived_at: snapshot.timestamp,
          status: "visited",
        });

        const $ = cheerio.load(page.html);
        $("a[href]").each((_index, element) => {
          const anchor = $(element);
          const linkedUrl = normalizeOriginalUrl(anchor.attr("href"), current.url);
          if (!linkedUrl) return;
          if (isDownloadCandidate(linkedUrl)) {
            if (!downloaded.has(linkedUrl)) {
              downloaded.add(linkedUrl);
              downloadParents.set(linkedUrl, current.url);
            }
            return;
          }
          if (options.singlePage || !isWithinStartSection(linkedUrl, startUrl)) return;
          if (!visited.has(linkedUrl) && !queued.has(linkedUrl) && current.depth < options.maxDepth) {
            queue.push({
              url: linkedUrl,
              depth: current.depth + 1,
              parent: current.url,
              snapshots: null,
              snapshotIndex: 0,
            });
            queued.add(linkedUrl);
          }
        });
      }
    } catch (error) {
      catalog.push({
        source_page: current.parent || current.url,
        source_archive_url: "",
        linked_url: current.url,
        linked_archive_url: "",
        relationship: "page",
        depth: current.depth,
        archived_at: "",
        status: `error: ${error.message}`,
      });
    }

    const pendingDownloads = [...downloaded].filter((url) => !visited.has(url));
    for (const fileUrl of pendingDownloads) {
      const sourcePage = downloadParents.get(fileUrl) || "";
      let fileSnapshots;
      try {
        fileSnapshots = await getSnapshots(fileUrl, options.singlePage);
      } catch (error) {
        catalog.push({
          source_page: sourcePage,
          source_archive_url: "",
          linked_url: fileUrl,
          linked_archive_url: "",
          relationship: "download",
          depth: current.depth + 1,
          archived_at: "",
          status: `error: ${error.message}`,
        });
        visited.add(fileUrl);
        continue;
      }
      if (fileSnapshots.length === 0) {
        catalog.push({
          source_page: sourcePage,
          source_archive_url: "",
          linked_url: fileUrl,
          linked_archive_url: "",
          relationship: "download",
          depth: current.depth + 1,
          archived_at: "",
          status: "no snapshot",
        });
      }
      for (const fileSnapshot of fileSnapshots) {
        const didDownload = await downloadFile(downloader, fileSnapshot, options.output);
        catalog.push({
          source_page: sourcePage,
          source_archive_url: "",
          linked_url: fileUrl,
          linked_archive_url: `${ARCHIVE_ROOT}/web/${fileSnapshot.timestamp}id_/${fileSnapshot.original}`,
          relationship: "download",
          depth: current.depth + 1,
          archived_at: fileSnapshot.timestamp,
          status: didDownload ? "downloaded" : "not downloaded",
        });
      }
      visited.add(fileUrl);
    }

    if (current.snapshots && current.snapshotIndex < current.snapshots.length) {
      queue.push(current);
      queued.add(current.url);
    }
  }

  await writeCatalog(catalogPath, catalog);
  console.log(`Processed ${processedSnapshots} archived page points and ${downloaded.size} candidate files.`);
  console.log(`Catalog written to ${catalogPath}`);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  main().catch((error) => {
    console.error(`FATAL: ${error.stack || error}`);
    process.exitCode = 1;
  });
}

export { isDownloadCandidate, isWithinStartSection, main, normalizeOriginalUrl };
