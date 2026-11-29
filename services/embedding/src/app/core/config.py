"""Explicit installed resources; no developer cache or startup downloads."""
import os
from pathlib import Path
from .path_security import (
    assert_no_parent_directory_components,
    assert_local_windows_data_volume,
    is_link_or_reparse_point,
    resolve_desktop_upload_root,
    resolve_existing_directory_without_links,
)


class Settings:
    PROFILE = os.getenv("DOZU_EMBEDDING_PROFILE", "website")
    MODEL_PATH = Path(os.getenv("DOZU_EMBEDDING_MODEL_PATH", str(
        Path(__file__).resolve().parents[3] / "resources" / "model")))
    BACKEND = os.getenv("DOZU_EMBEDDING_BACKEND", "torch")
    SERVICE_TOKEN = os.getenv("DOZU_EMBEDDING_TOKEN", "")
    FILE_ROOT = os.getenv("DOZU_EMBEDDING_FILE_ROOT", "")
    FILE_ORIGIN = os.getenv("DOZU_EMBEDDING_FILE_ORIGIN", "")
    FILE_TOKEN = os.getenv("DOZU_EMBEDDING_FILE_TOKEN", "")
    THREADS = int(os.getenv("DOZU_EMBEDDING_THREADS", "2"))
    MAX_FILE_BYTES = 32 * 1024 * 1024
    API_TITLE = "Dozu Embedding Service"
    API_VERSION = "1.0.0"

    def validate(self):
        if self.PROFILE not in {"website", "desktop"}:
            raise RuntimeError("Unknown embedding profile")
        if self.BACKEND not in {"torch", "onnx-int8"}:
            raise RuntimeError("Unknown embedding backend")
        if not 1 <= self.THREADS <= 8:
            raise RuntimeError("Embedding threads must be between 1 and 8")
        if self.PROFILE == "desktop":
            if len(self.SERVICE_TOKEN) < 32:
                raise RuntimeError("Desktop embedding requires a per-launch service token of at least 32 characters")

            data_dir_value = os.getenv("DOZU_DATA_DIR", "")
            data_root = Path(data_dir_value)
            assert_no_parent_directory_components(data_root, "Desktop embedding data root")
            if not data_dir_value or not data_root.is_absolute():
                raise RuntimeError("Desktop embedding requires an absolute DOZU_DATA_DIR")
            assert_local_windows_data_volume(data_root)
            data_root = resolve_existing_directory_without_links(data_root, "Desktop embedding data root")

            file_root = resolve_desktop_upload_root(data_root, self.FILE_ROOT or None)
            relative_parts = file_root.relative_to(data_root).parts
            if not relative_parts:
                raise RuntimeError("Express upload root must be a subdirectory of DOZU_DATA_DIR")
            candidate = data_root
            for part in relative_parts:
                candidate = candidate / part
                if is_link_or_reparse_point(candidate):
                    raise RuntimeError("Desktop embedding file root cannot contain links or junctions")
            file_root = file_root.resolve(strict=True)
            if not file_root.is_dir():
                raise RuntimeError("Desktop embedding file root must be an existing directory")
            if not file_root.is_relative_to(data_root):
                raise RuntimeError("Desktop embedding file root must remain inside DOZU_DATA_DIR")
            self.FILE_ROOT = str(file_root)


settings = Settings()
