"""Build a deterministic Agent Studio import ZIP without running its payload."""

from __future__ import annotations

import argparse
import hashlib
import importlib
import io
import json
import os
import re
import stat
import sys
import tempfile
import unicodedata
import zipfile
import zlib
from pathlib import Path, PurePosixPath

_NATIVE_SKILL_PARSER = "app.services.factory_skill_package"
_NATIVE_AGENT_PARSER = "app.services.factory_studio_import"
_PARSER_SOURCE = Path("backend/app/services/factory_skill_package.py")
_AGENT_MANIFEST = "houmao-agent.json"
_FRONTEND_MANIFEST = "houmao-frontend.json"
_FRONTEND_ENTRY = "index.html"
_MAX_FRONTEND_BYTES = 2 * 1024 * 1024
_BLOCKED_NAMES = {
    ".aws",
    ".azure",
    ".docker",
    ".git",
    ".git-credentials",
    ".gnupg",
    ".kube",
    ".local-secrets",
    ".netrc",
    ".npmrc",
    ".pypirc",
    ".ssh",
    ".venv",
    "credentials.json",
    "id_ed25519",
    "id_rsa",
    "node_modules",
    "secrets.json",
}
_PRIVATE_SUFFIXES = {".key", ".pem", ".p12", ".pfx", ".keystore"}
_CREDENTIAL_MARKERS = re.compile(
    rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----"
    rb"|(?<![A-Za-z0-9_-])(?:sk-(?:proj-|ant-api03-|svcacct-)?[A-Za-z0-9_-]{24,}"
    rb"|gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}"
    rb"|xox[baprs]-[A-Za-z0-9-]{20,}|A[KS]IA[A-Z0-9]{16})(?![A-Za-z0-9_-])"
    rb"|https?://[^/\s:@]+:[^/\s@]+@"
)


class PackageError(ValueError):
    """A source or destination does not satisfy the import archive contract."""


def find_repository(explicit: Path | None) -> Path:
    configured = os.environ.get("HOUMAO_REPO")
    if explicit is not None or configured:
        checkout = (explicit if explicit is not None else Path(configured)).resolve()
        if (checkout / _PARSER_SOURCE).is_file():
            return checkout
    else:
        for parent in Path(__file__).resolve().parents:
            if (parent / _PARSER_SOURCE).is_file():
                return parent
    raise PackageError("Agri-Agent checkout not found. Use --repo or HOUMAO_REPO.")


def member_path(name: str, validate_native):
    validate_native(name)
    if any(
        character in '<>"|?*' or ord(character) < 32 or ord(character) == 127
        for character in name
    ):
        raise PackageError("An archive path contains a non-portable character.")
    for part in PurePosixPath(name).parts:
        folded = part.casefold()
        if (
            folded == ".env"
            or folded.startswith(".env.")
            or folded in _BLOCKED_NAMES
            or PurePosixPath(folded).suffix in _PRIVATE_SUFFIXES
        ):
            raise PackageError(
                "Remove credential or local environment files from the package source."
            )


def register_path(
    name: str, is_directory: bool, paths: dict[str, tuple[str, bool]]
) -> None:
    path = PurePosixPath(name)
    for part, directory in [
        (item, True) for item in path.parents if item != PurePosixPath(".")
    ] + [(path, is_directory)]:
        original = part.as_posix()
        identity = unicodedata.normalize("NFC", original).casefold()
        prior = paths.setdefault(identity, (original, directory))
        if prior != (original, directory):
            raise PackageError(
                "The archive contains paths that resolve to the same file or directory."
            )


def check_content(data: bytes) -> None:
    if _CREDENTIAL_MARKERS.search(data):
        raise PackageError(
            "An archive member appears to contain a credential or private key."
        )


def linked(info: os.stat_result) -> bool:
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0)
        & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
    )


def read_regular_file(path: Path, info: os.stat_result) -> bytes:
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise PackageError(
            "The package source must contain ordinary files without aliases."
        )
    descriptor = os.open(
        path, os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    )
    with os.fdopen(descriptor, "rb") as source:
        opened = os.fstat(source.fileno())
        if (
            not os.path.samestat(info, opened)
            or opened.st_nlink != 1
            or not stat.S_ISREG(opened.st_mode)
        ):
            raise PackageError("The package source changed while it was being read.")
        data = source.read(info.st_size + 1)
    if len(data) != info.st_size:
        raise PackageError("The package source changed while it was being read.")
    check_content(data)
    return data


def unique_json_object(items: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate JSON keys.")
    return result


def read_frontend_files(source: Path) -> dict[str, bytes]:
    if linked(source.lstat()) or not source.is_dir():
        raise PackageError("The source must be an ordinary directory.")
    sizes = {_FRONTEND_MANIFEST: 4096, _FRONTEND_ENTRY: _MAX_FRONTEND_BYTES}
    if {path.name for path in source.iterdir()} != sizes.keys():
        raise PackageError("The frontend source must contain only houmao-frontend.json and index.html.")
    files = {}
    for name, limit in sizes.items():
        path = source / name
        info = path.lstat()
        if linked(info) or not 0 < info.st_size <= limit:
            raise PackageError(f"{name} is empty, linked, or larger than the format allows.")
        files[name] = read_regular_file(path, info)
    try:
        manifest = json.loads(
            files[_FRONTEND_MANIFEST].decode("utf-8-sig"),
            object_pairs_hook=unique_json_object,
        )
    except (ValueError, RecursionError):
        raise PackageError("houmao-frontend.json must be valid UTF-8 JSON with unique keys.") from None
    expected = {"schema_version": 1, "kind": "houmao-frontend", "entry": _FRONTEND_ENTRY}
    if isinstance(manifest, dict) and "response_mode" in manifest:
        raise PackageError("Set config.response_mode in houmao-agent.json, not houmao-frontend.json.")
    if manifest != expected or type(manifest["schema_version"]) is not int:
        raise PackageError("houmao-frontend.json must declare schema_version 1, kind houmao-frontend, and entry index.html.")
    try:
        html = files[_FRONTEND_ENTRY].decode("utf-8")
    except UnicodeError:
        raise PackageError("index.html must be UTF-8.") from None
    if not html.strip() or "\x00" in html:
        raise PackageError("index.html must contain non-empty HTML without NUL characters.")
    return files


def read_source_files(source: Path, native, *, agent: bool) -> dict[str, bytes]:
    if linked(source.lstat()) or not source.is_dir():
        raise PackageError("The source must be an ordinary directory.")
    files = {}
    paths = {}
    directories = [source]
    max_member = native.MAX_PACKAGE_BYTES if agent else native.MAX_FILE_BYTES
    expanded = 0
    while directories:
        directory = directories.pop()
        for path in sorted(directory.iterdir()):
            name = path.relative_to(source).as_posix()
            member_path(name, native.safe_skill_path)
            info = path.lstat()
            if linked(info):
                raise PackageError(
                    "Links and filesystem redirects are not valid package members."
                )
            is_directory = stat.S_ISDIR(info.st_mode)
            register_path(name, is_directory, paths)
            if is_directory:
                directories.append(path)
                continue
            if len(files) >= native.MAX_FILES:
                raise PackageError(
                    f"The archive supports at most {native.MAX_FILES} files."
                )
            expanded += info.st_size
            if info.st_size > max_member or expanded > native.MAX_EXPANDED_BYTES:
                raise PackageError(
                    "Package source exceeds the file or expanded size limit."
                )
            files[name] = read_regular_file(path, info)
    if not files:
        raise PackageError("The package source contains no files.")
    return files


def check_embedded_skill(content: bytes, native) -> None:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        entries = archive.infolist()
        if len(entries) > native.MAX_FILES:
            raise PackageError("An embedded skill archive contains too many members.")
        seen = set()
        paths = {}
        expanded = 0
        for entry in entries:
            name = (
                entry.orig_filename.removesuffix("/")
                if entry.is_dir()
                else entry.orig_filename
            )
            member_path(name, native.safe_skill_path)
            register_path(name, entry.is_dir(), paths)
            if name in seen:
                raise PackageError(
                    "An embedded skill archive contains duplicate members."
                )
            seen.add(name)
            mode = stat.S_IFMT(entry.external_attr >> 16)
            if (
                mode not in {0, stat.S_IFDIR if entry.is_dir() else stat.S_IFREG}
                or entry.flag_bits & 1
            ):
                raise PackageError(
                    "An embedded skill archive contains a special or encrypted member."
                )
            if entry.is_dir():
                continue
            expanded += entry.file_size
            if (
                entry.file_size > native.MAX_FILE_BYTES
                or expanded > native.MAX_EXPANDED_BYTES
                or entry.file_size > max(entry.compress_size, 1) * 200
            ):
                raise PackageError(
                    "An embedded skill archive exceeds the size or compression limits."
                )
            with archive.open(entry) as source:
                data = source.read(native.MAX_FILE_BYTES + 1)
            if len(data) != entry.file_size:
                raise PackageError(
                    "An embedded skill archive member has an invalid size."
                )
            check_content(data)


def make_archive(files: dict[str, bytes]) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        for name, data in sorted(files.items()):
            entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | 0o644) << 16
            # Keep repetitive payloads within the importer's compression-ratio guard.
            compressor = zlib.compressobj(9, zlib.DEFLATED, -15)
            compressed_size = len(compressor.compress(data) + compressor.flush())
            compression = (
                zipfile.ZIP_DEFLATED
                if compressed_size < len(data) <= max(compressed_size, 1) * 200
                else zipfile.ZIP_STORED
            )
            archive.writestr(entry, data, compress_type=compression, compresslevel=9)
    return output.getvalue()


def save_archive(destination: Path, content: bytes) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as temporary:
        temp_path = Path(temporary.name)
    try:
        temp_path.write_bytes(content)
        temp_path.replace(destination)
    finally:
        temp_path.unlink(missing_ok=True)


def validate_studio_archive(kind: str, filename: str, content: bytes) -> int:
    agent_parser = importlib.import_module(_NATIVE_AGENT_PARSER)
    try:
        if kind == "frontend":
            agent_parser.parse_studio_frontend_package(filename, content)
            return 0
        result = agent_parser.parse_studio_import(filename, content)
        if "response_mode" not in (result.agent_fields or ()):
            raise PackageError(
                'Set config.response_mode in houmao-agent.json to "fast" '
                'for direct answers or "auto" for mixed or complex tasks.'
            )
        return len(result.config.skills)
    except agent_parser.FactoryStudioImportError as exc:
        raise PackageError(str(exc)) from None


def package(
    kind: str, source: Path, destination: Path, repository: Path | None = None
) -> tuple[int, str]:
    source, destination = source.absolute(), destination.absolute()
    if destination.suffix.casefold() != ".zip":
        raise PackageError("The destination must end with .zip.")
    if destination.resolve().is_relative_to(source.resolve()):
        raise PackageError(
            "Choose a ZIP destination outside the package source directory."
        )

    if kind == "frontend":
        content = make_archive(read_frontend_files(source))
        if repository is not None:
            sys.path.insert(0, str(repository / "backend"))
            validate_studio_archive(kind, destination.name, content)
        save_archive(destination, content)
        return 0, hashlib.sha256(content).hexdigest()

    if repository is None:
        raise PackageError("Agent and skill packages require an Agri-Agent checkout.")
    sys.path.insert(0, str(repository / "backend"))
    native = importlib.import_module(_NATIVE_SKILL_PARSER)
    files = read_source_files(source, native, agent=kind == "agent")
    if kind == "agent":
        if _AGENT_MANIFEST not in files:
            raise PackageError(
                f"An agent archive requires {_AGENT_MANIFEST} at its root."
            )
        for name, data in files.items():
            if name.startswith("skills/") and name.casefold().endswith(".zip"):
                check_embedded_skill(data, native)
    elif kind == "skill" and any(name.casefold() == _AGENT_MANIFEST for name in files):
        raise PackageError(f"Use agent mode for a source containing {_AGENT_MANIFEST}.")
    content = make_archive(files)
    if len(content) > native.MAX_PACKAGE_BYTES:
        raise PackageError("The output exceeds the 20 MiB upload limit.")
    if kind == "skill":
        try:
            result = native.import_skill_package(destination.name, content)
            if workbenches := result.get("workbenches"):
                native.merge_skill_workbenches({}, workbenches)
        except native.FactorySkillPackageError as exc:
            raise PackageError(str(exc)) from None
        skill_count = len(result["skills"])
    else:
        skill_count = validate_studio_archive(kind, destination.name, content)
    save_archive(destination, content)
    return skill_count, hashlib.sha256(content).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=("skill", "agent", "frontend"))
    parser.add_argument(
        "source", type=Path, help="The ready-to-package source directory"
    )
    parser.add_argument(
        "destination", type=Path, help="The output ZIP file outside that directory"
    )
    parser.add_argument(
        "--repo", type=Path, help="Agri-Agent checkout used for static validation"
    )
    arguments = parser.parse_args()
    try:
        use_backend = arguments.kind != "frontend" or arguments.repo is not None
        repository = find_repository(arguments.repo) if use_backend else None
        count, digest = package(
            arguments.kind,
            arguments.source,
            arguments.destination,
            repository,
        )
    except PackageError as exc:
        parser.exit(1, f"Packaging failed: {exc}\n")
    except ModuleNotFoundError as exc:
        parser.exit(
            1,
            f"Packaging failed: backend validator unavailable ({exc.name}). "
            "Use a checkout with the Studio import feature and its backend Python environment.\n",
        )
    except (
        OSError,
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
        zipfile.BadZipFile,
        RuntimeError,
    ) as exc:
        parser.exit(
            1,
            f"Packaging failed: {type(exc).__name__}. Check the source and package contract.\n",
        )
    if arguments.kind == "frontend":
        validator = "Studio import parser" if repository is not None else "local package format"
        print(f"Frontend ZIP validated ({validator}). SHA-256: {digest}")
    else:
        print(f"{arguments.kind} ZIP validated with {count} skill(s). SHA-256: {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
