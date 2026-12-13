#!/usr/bin/env python3

import argparse, csv, os
import re
import zipfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit


ARCHIVE_PATH_RE = re.compile(r"^/web/(\d{4,14})[^/]*/(https?://.+)$")
# Keep the manifest fields in a fixed order for predictable CSV output
MANIFEST_FIELDS = (
    "source_page",
    "zip_folder",
    "linked_url",
    "linked_archive_url",
    "source_file",
    "zip_file",
    "zip_entry",
    "status",
)


def parse_archive_url(archive_url):
    """Return the snapshot timestamp and original URL from a Wayback URL"""
    # Step 1: Check that the input is a Wayback archive URL
    parsed = urlsplit(archive_url)
    if parsed.hostname != "web.archive.org":
        return None

    # Step 2: Extract the snapshot timestamp and archived original URL
    match = ARCHIVE_PATH_RE.match(parsed.path)
    if not match:
        return None
    return match.group(1), match.group(2)


def get_source_file(snapshots_dir, timestamp, original_url):
    # Step 1: Split the original URL path into safe local path components
    url_path = urlsplit(original_url).path
    parts = []
    for part in PurePosixPath(url_path).parts:
        if part == "..":
            return None
        if part in ("/", "", "."):
            continue
        if os.name == "nt":
            part = re.sub(
                r'[:*?&=<>\\|]',
                lambda match: f"%{ord(match.group(0)):x}",
                part,
            )
        parts.append(part)

    # Step 2: Ignore URLs without a usable path
    if not parts:
        return None

    # Step 3: Match the downloader convention for directory URLs
    if url_path.endswith("/") or "." not in parts[-1]:
        parts.append("index.html")
    return snapshots_dir / timestamp / Path(*parts)


def lowest_subdirectory(original_url):
    # Group assets by the final directory before the archived filename
    parent_name = PurePosixPath(urlsplit(original_url).path).parent.name
    if not parent_name:
        return "root", "root"
    return parent_name.casefold(), parent_name


def unique_archive_entry(used_names, basename, timestamp=None):
    # Add the archive timestamp when names repeat and resolve any remaining collisions
    stem, suffix = os.path.splitext(basename)
    candidate = f"{stem}_archived_{timestamp}{suffix}" if timestamp else basename
    base_candidate = candidate
    index = 2
    while candidate in used_names:
        candidate = f"{os.path.splitext(base_candidate)[0]}_{index}{suffix}"
        index += 1
    used_names.add(candidate)
    return candidate


def unique_zip_name(used_names, archive_title):
    # Keep zip names unique and safe for the filesystem
    safe_name = re.sub(r'[<>:"/\\|?*]', "_", archive_title).strip(" .")
    if not safe_name:
        safe_name = "website"

    candidate = f"{safe_name}.zip"
    stem = safe_name
    index = 2
    while candidate in used_names:
        candidate = f"{stem}_{index}.zip"
        index += 1
    used_names.add(candidate)
    return candidate


def sort_files(
    source_dir,
    destination_dir,
    catalog_path,
    archive_prefix,
    manifest_path=None,
):
    # Step 1: Prepare the snapshot lookup, zip destination, and manifest tracking
    destination_dir = destination_dir.resolve()
    snapshots_dir = source_dir / "snapshots"
    destination_dir.mkdir(parents=True, exist_ok=True)
    if any(path.is_dir() or path.suffix.lower() != ".zip" for path in destination_dir.iterdir()):
        raise FileExistsError(
            f"Destination must contain only zip files: {destination_dir}"
        )
    if manifest_path is None:
        manifest_path = destination_dir.parent / f"{destination_dir.name}-manifest.csv"
    manifest_path = manifest_path.resolve()
    try:
        manifest_is_inside_destination = (
            os.path.commonpath((str(destination_dir), str(manifest_path)))
            == str(destination_dir)
        )
    except ValueError:
        manifest_is_inside_destination = False
    if manifest_is_inside_destination:
        raise ValueError("Manifest must be outside the zip destination folder")

    manifest_rows = []
    groups = {}

    with catalog_path.open("r", encoding="utf-8-sig", newline="") as catalog_file:
        for row in csv.DictReader(catalog_file):

            # Step 2: Process only records whose status is downloaded
            if row.get("status", "").strip().casefold() != "downloaded":
                continue

            source_page = row.get("source_page", "").strip()
            archive_url = row.get("linked_archive_url", "").strip()
            manifest_row = {
                "source_page": source_page,
                "zip_folder": "",
                "linked_url": row.get("linked_url", ""),
                "linked_archive_url": archive_url,
                "source_file": "",
                "zip_file": "",
                "zip_entry": "",
                "status": "",
            }

            # Step 3: Decode the archive URL before looking up its local snapshot
            parsed_archive = parse_archive_url(archive_url)
            if not parsed_archive:
                manifest_row["status"] = "invalid archive URL"
                manifest_rows.append(manifest_row)
                continue

            timestamp, original_url = parsed_archive
            group_key, folder_name = lowest_subdirectory(original_url)
            archive_title = f"{archive_prefix} {folder_name.replace('_', ' ')}".strip()
            manifest_row["zip_folder"] = folder_name

            # check if a source file exists
            source_file = get_source_file(snapshots_dir, timestamp, original_url)
            source_basename = source_file.name if source_file else ""

            # archived files have an archive date prefix
            if source_file is not None:
                archived_file = source_file.with_name(
                    f"{source_file.stem}-archive-date-{timestamp}{source_file.suffix}"
                )
                if archived_file.is_file():
                    source_file = archived_file

            manifest_row["source_file"] = str(source_file) if source_file else ""

            if source_file is None:
                manifest_row["status"] = "invalid file path"
            elif not source_file.is_file():
                manifest_row["status"] = "missing"

            else:
                # Step 4: Add each file to the group named after its lowest subdirectory
                source_key = str(source_file.resolve())
                group = groups.setdefault(group_key, {
                    "archive_title": archive_title,
                    "files": [],
                    "files_by_source": {},
                    "manifest_rows": [],
                })
                file_record = group["files_by_source"].get(source_key)
                if file_record is None:
                    file_record = {
                        "source_file": source_file,
                        "timestamp": timestamp,
                        "basename": source_basename,
                        "manifest_rows": [],
                    }
                    group["files_by_source"][source_key] = file_record
                    group["files"].append(file_record)
                manifest_row["status"] = "queued"
                file_record["manifest_rows"].append(manifest_row)
                group["manifest_rows"].append(manifest_row)

            manifest_rows.append(manifest_row)

    # Step 5: Zip each subdirectory group and update its file records
    used_zip_names = set()
    for group in groups.values():
        zip_name = unique_zip_name(used_zip_names, group["archive_title"])
        filename_counts = {}
        for file_record in group["files"]:
            filename_counts[file_record["basename"]] = (
                filename_counts.get(file_record["basename"], 0) + 1
            )

        used_entries = set()
        for file_record in group["files"]:
            timestamp = (
                file_record["timestamp"]
                if filename_counts[file_record["basename"]] > 1
                else None
            )
            entry_name = unique_archive_entry(
                used_entries, file_record["basename"], timestamp
            )
            file_record["entry_name"] = entry_name
            for manifest_row in file_record["manifest_rows"]:
                manifest_row["zip_entry"] = entry_name

        zip_path = destination_dir / zip_name
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for file_record in group["files"]:
                archive.write(
                    file_record["source_file"],
                    arcname=file_record["entry_name"],
                )
        for manifest_row in group["manifest_rows"]:
            manifest_row["zip_file"] = zip_name
            manifest_row["status"] = "zipped"

    # Step 6: Write the results outside the zip-only destination folder
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with manifest_path.open("w", encoding="utf-8-sig", newline="") as manifest_file:
        writer = csv.DictWriter(manifest_file, fieldnames=MANIFEST_FIELDS)
        writer.writeheader()
        writer.writerows(manifest_rows)

    return manifest_path, manifest_rows


def main():
    # Step 1: Accept the scraper folder and user-chosen zip destination
    parser = argparse.ArgumentParser(
        description="Zip downloaded assets by lowest original-URL directory and write a CSV manifest."
    )
    parser.add_argument(
        "--source-dir",
        required=True,
        type=Path,
        help="Scraper output directory containing .csv and snapshots/",
    )
    parser.add_argument(
        "--destination",
        required=True,
        type=Path,
        help="User-chosen folder that will contain only the generated zip files",
    )
    parser.add_argument(
        "--prefix",
        required=True,
        help="User-specified name prefix for each zip file, such as ACS",
    )
    parser.add_argument(
        "--catalog",
        type=Path,
        help="Catalog CSV path (default: <source-dir>/nbs-pages.csv)",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        help="Manifest CSV path (default: next to the destination folder)",
    )
    args = parser.parse_args()

    # Step 2: Resolve paths and use the standard catalog name when none is supplied
    source_dir = args.source_dir.resolve()
    destination_dir = args.destination.resolve()
    archive_prefix = args.prefix.strip()

    # TODO: make this agnostic
    prefix_lower = str(archive_prefix).lower()
    catalog_path = (args.catalog or source_dir / f"{prefix_lower}-pages.csv").resolve()
    manifest_path = args.manifest.resolve() if args.manifest else None
    if not archive_prefix:
        parser.error("--prefix must not be empty")
    if not source_dir.is_dir():
        parser.error(f"source directory does not exist: {source_dir}")
    if not catalog_path.is_file():
        parser.error(f"catalog CSV does not exist: {catalog_path}")

    # Step 3: Sort the files and report the run summary
    manifest_path, rows = sort_files(
        source_dir, destination_dir, catalog_path, archive_prefix, manifest_path
    )
    zipped = sum(row["status"] == "zipped" for row in rows)
    missing = sum(row["status"] == "missing" for row in rows)
    print(
        f"Zipped {zipped} file record(s); {missing} missing. "
        f"Manifest: {manifest_path}"
    )


if __name__ == "__main__":
    main()