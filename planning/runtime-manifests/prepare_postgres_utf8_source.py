"""Prepare pinned PostgreSQL source for a Windows MSVC UTF-8 manifest build."""

import argparse
import hashlib
import json
from pathlib import Path
import tarfile


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MANIFEST = HERE / "postgresql-utf8.manifest"
TARGETS = ("initdb", "postgres", "pg_ctl")


def sha256(file: Path) -> str:
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def replace_once(source: Path, old: str, new: str) -> dict:
    before = source.read_text(encoding="utf-8")
    if before.count(old) != 1:
        raise ValueError(f"Expected exactly one build definition anchor in {source.name}")
    original_digest = sha256(source)
    with source.open("w", encoding="utf-8", newline="\n") as stream:
        stream.write(before.replace(old, new, 1))
    return {"beforeSha256": original_digest, "afterSha256": sha256(source)}


def prepare(archive: Path, output: Path) -> None:
    inventory = json.loads((ROOT / "resources/manifests/artifact-candidates.json").read_text(encoding="utf-8"))
    source = next(item for item in inventory["artifacts"] if item["id"] == "postgresql-source")
    if source["version"] != "17.12" or sha256(archive) != source["sha256"]:
        raise ValueError("Archive does not match the pinned PostgreSQL 17.12 source")

    output = output.resolve()
    if output == ROOT or not output.is_relative_to(ROOT):
        raise ValueError("Prepare source in a fresh output directory under the repository")
    output.mkdir(parents=True, exist_ok=False)
    with tarfile.open(archive, "r:bz2") as tar:
        tar.extractall(output, filter="data")
    tree = output / f"postgresql-{source['version']}"
    manifest_path = tree / "src/port/dozu-utf8.manifest"
    with manifest_path.open("xb") as stream:
        stream.write(MANIFEST.read_bytes())

    changes = {}
    changes["meson.build"] = replace_once(
        tree / "meson.build",
        "default_bin_args = default_target_args + {",
        """dozu_utf8_link_args = []
dozu_utf8_link_depends = []
if host_system == 'windows' and cc.get_id() == 'msvc'
  dozu_utf8_link_args = [
    '/MANIFEST:EMBED',
    '/MANIFESTINPUT:' + (meson.project_source_root() / 'src/port/dozu-utf8.manifest'),
  ]
  dozu_utf8_link_depends = files('src/port/dozu-utf8.manifest')
endif

default_bin_args = default_target_args + {""",
    )
    changes["src/backend/meson.build"] = replace_once(
        tree / "src/backend/meson.build",
        "  link_args: backend_link_args,\n  link_with: backend_link_with,\n  link_depends: backend_link_depends,",
        "  link_args: backend_link_args + dozu_utf8_link_args,\n"
        "  link_with: backend_link_with,\n"
        "  link_depends: backend_link_depends + dozu_utf8_link_depends,",
    )
    for target in ("initdb", "pg_ctl"):
        relative = f"src/bin/{target}/meson.build"
        anchor = f"  {target}_sources,\n"
        changes[relative] = replace_once(
            tree / relative,
            anchor,
            anchor + "  link_args: dozu_utf8_link_args,\n  link_depends: dozu_utf8_link_depends,\n",
        )

    record = {
        "schemaVersion": 1,
        "status": "source-prepared-build-unverified",
        "sourceArchive": source["filename"],
        "sourceSha256": source["sha256"],
        "windowsMsvcTargets": list(TARGETS),
        "manifestSha256": sha256(manifest_path),
        "changedBuildFiles": changes,
    }
    with (output / "preparation.json").open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(record, stream, indent=2)
        stream.write("\n")
    print("Prepared PostgreSQL 17.12 source and UTF-8 manifest verification record.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    prepare(args.archive, args.output)


if __name__ == "__main__":
    main()
