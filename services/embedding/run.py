"""Loopback launcher; supervisor supplies paths, port and per-launch token."""
import os
from pathlib import Path
import string
import sys

sys.dont_write_bytecode = True

from src.app.core.path_security import (
    assert_no_parent_directory_components,
    assert_local_windows_data_volume,
    assert_safe_windows_path_components,
    is_link_or_reparse_point,
    resolve_desktop_upload_root,
    resolve_existing_directory_without_links,
)


def _ensure_owned_directory(root: Path, parent: Path, name: str) -> Path:
    directory = parent / name
    assert_safe_windows_path_components(directory)
    if is_link_or_reparse_point(directory):
        raise RuntimeError("Embedding runtime directories cannot be links or junctions")
    directory.mkdir(mode=0o700, exist_ok=True)
    if is_link_or_reparse_point(directory):
        raise RuntimeError("Embedding runtime directories cannot be links or junctions")
    resolved = directory.resolve(strict=True)
    if not resolved.is_dir() or not resolved.is_relative_to(root):
        raise RuntimeError("Embedding runtime directories must remain inside DOZU_DATA_DIR")
    return resolved


def _configure_desktop_runtime_paths() -> None:
    if os.environ.get("DOZU_EMBEDDING_PROFILE") != "desktop":
        return

    data_dir_value = os.environ.get("DOZU_DATA_DIR", "")
    data_root = Path(data_dir_value)
    assert_no_parent_directory_components(data_root, "Desktop embedding data root")
    if not data_dir_value or not data_root.is_absolute():
        raise RuntimeError("Desktop embedding requires an absolute DOZU_DATA_DIR")
    assert_local_windows_data_volume(data_root)
    data_root = resolve_existing_directory_without_links(data_root, "Desktop embedding data root")

    instance_id = os.environ.get("DOZU_INSTANCE_ID", str(os.getpid()))
    allowed_id_chars = string.ascii_letters + string.digits + "-_"
    if not instance_id or len(instance_id) > 64 or any(char not in allowed_id_chars for char in instance_id):
        raise RuntimeError("DOZU_INSTANCE_ID must contain only ASCII letters, digits, hyphens, or underscores")

    temp_root = _ensure_owned_directory(data_root, data_root, "tmp")
    cache_root = _ensure_owned_directory(data_root, data_root, "cache")
    requested_file_root = resolve_desktop_upload_root(
        data_root, os.environ.get("DOZU_EMBEDDING_FILE_ROOT") or None
    )
    file_root_relative = requested_file_root.relative_to(data_root).parts
    if not file_root_relative:
        raise RuntimeError("Express upload root must be a subdirectory of DOZU_DATA_DIR")

    file_root = data_root
    for segment in file_root_relative:
        file_root = _ensure_owned_directory(data_root, file_root, segment)

    temp_dir = _ensure_owned_directory(data_root, temp_root, f"embedding-{instance_id}")
    cache_dir = _ensure_owned_directory(data_root, cache_root, "embedding")
    huggingface_dir = _ensure_owned_directory(data_root, cache_dir, "huggingface")
    huggingface_hub_dir = _ensure_owned_directory(data_root, huggingface_dir, "hub")
    transformers_dir = _ensure_owned_directory(data_root, huggingface_dir, "transformers")
    sentence_transformers_dir = _ensure_owned_directory(data_root, huggingface_dir, "sentence-transformers")
    torch_dir = _ensure_owned_directory(data_root, cache_dir, "torch")

    os.environ["DOZU_INSTANCE_ID"] = instance_id
    os.environ["DOZU_EMBEDDING_FILE_ROOT"] = str(file_root)
    os.environ["TMP"] = str(temp_dir)
    os.environ["TEMP"] = str(temp_dir)
    os.environ["TMPDIR"] = str(temp_dir)
    os.environ["XDG_CACHE_HOME"] = str(cache_dir)
    os.environ["HF_HOME"] = str(huggingface_dir)
    os.environ["HF_HUB_CACHE"] = str(huggingface_hub_dir)
    os.environ["TRANSFORMERS_CACHE"] = str(transformers_dir)
    os.environ["SENTENCE_TRANSFORMERS_HOME"] = str(sentence_transformers_dir)
    os.environ["TORCH_HOME"] = str(torch_dir)
    sys.dont_write_bytecode = True


def main():
    runtime_profile = os.environ.get("DOZU_RUNTIME_PROFILE", "desktop")
    if runtime_profile != "desktop":
        raise RuntimeError("services/embedding/run.py is the desktop launcher; DOZU_RUNTIME_PROFILE must be desktop")
    os.environ["DOZU_RUNTIME_PROFILE"] = "desktop"

    if os.environ.get("DOZU_EMBEDDING_PROFILE", "desktop") != "desktop":
        raise RuntimeError("services/embedding/run.py is the desktop launcher; use the website deployment entrypoint")
    os.environ["DOZU_EMBEDDING_PROFILE"] = "desktop"
    _configure_desktop_runtime_paths()
    from src.app.core.config import settings
    settings.validate()
    import uvicorn
    from src.app.main import app
    port = int(os.getenv("DOZU_EMBEDDING_PORT", "8686"))
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port,
        proxy_headers=False, access_log=False, timeout_graceful_shutdown=10))
    app.state.shutdown_callback = lambda: setattr(server, "should_exit", True)
    server.run()
    if not server.started:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
