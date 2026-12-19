import hashlib, argparse, filecmp
import pymupdf
from pathlib import Path

def get_file_hash(filename, filename2):
    sha256_file1 = hashlib.sha256()
    sha256_file2 = hashlib.sha256()
    
    with open(filename, "rb") as file:
        for chunk in iter(lambda: file.read(8192), b""):
            sha256_file1.update(chunk)
    file.close()

    with open(filename2, "rb") as file:
            for chunk in iter(lambda: file.read(8192), b""):
                sha256_file2.update(chunk)
    file.close()

    result = filecmp.cmp(filename, filename2, shallow=False)

    print(f"result from filecmp: {result}")        
    return (sha256_file1.hexdigest() == sha256_file2.hexdigest())

def extract_text(filename, filename2):
    filename_1 = ""
    filename_2 = ""
    with pymupdf.open(filename) as document:
        filename_1 = "\n".join(str(page.get_text("text")) for page in document)


    with pymupdf.open(filename2) as document:
            filename_2 = "\n".join(str(page.get_text("text")) for page in document)

    return (filename_1 == filename_2)
    
def render_pdf(filename, filename2):
    pages_file1 = []
    pages_file2 = []

    with pymupdf.open(filename) as document:
        for page in document:
            pixmap = page.get_pixmap()
            pages_file1.append(pixmap.tobytes("png"))

    with pymupdf.open(filename2) as document:
            for page in document:
                pixmap = page.get_pixmap()
                pages_file2.append(pixmap.tobytes("png"))

    return (pages_file1 == pages_file2)

def main():
    parser = argparse.ArgumentParser(
        description="Check 2 files to see if their hashes match."
    )
    parser.add_argument(
        "--file1",
        required=True,
        type=Path,
        help="File path 1",
    )
    parser.add_argument(
        "--file2",
        required=True,
        type=Path,
        help="File path 2",
    )

    args = parser.parse_args()

    file_1 = args.file1.resolve()
    file_2 = args.file2.resolve()

    print(get_file_hash(file_1, file_2))
    print(extract_text(file_1, file_2))
    print(render_pdf(file_1, file_2))
    

if __name__ == "__main__":
    main()