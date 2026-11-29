"""Path checks shared by the desktop embedding launcher and service config."""
import ctypes
import os
import re
import stat
from pathlib import Path


def _is_reparse_point(path: Path, metadata: os.stat_result) -> bool:
    is_junction = getattr(path, "is_junction", None)
    reparse_attribute = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    file_attributes = getattr(metadata, "st_file_attributes", 0)
    return (stat.S_ISLNK(metadata.st_mode)
            or bool(is_junction and is_junction())
            or bool(file_attributes & reparse_attribute))


def is_link_or_reparse_point(path: Path) -> bool:
    try:
        metadata = path.lstat()
    except FileNotFoundError:
        return False
    return _is_reparse_point(path, metadata)


def assert_no_parent_directory_components(path: Path, name: str) -> None:
    """Reject raw traversal components before callers normalize an input path."""
    if ".." in path.parts:
        raise RuntimeError(f"{name} cannot contain parent-directory components")


def assert_safe_windows_path_components(path: Path) -> None:
    """Reject Windows path aliases and names that do not denote ordinary files."""
    if os.name != "nt":
        return

    raw_path = str(path).replace("/", "\\")
    if raw_path.startswith(("\\\\?\\", "\\\\.\\", "\\??\\")):
        raise RuntimeError("Desktop data paths cannot use Windows device namespaces")
    if ".." in raw_path.split("\\"):
        raise RuntimeError("Desktop data paths cannot contain parent-directory components")

    normalized_path = os.path.abspath(path).replace("/", "\\")
    path_parts = Path(normalized_path).parts[1:]
    reserved_device_name = re.compile(
        r"^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$",
        flags=re.IGNORECASE,
    )
    forbidden_name_characters = set('<>:"|?*')

    for part in path_parts:
        if part.endswith((".", " ")):
            raise RuntimeError("Desktop data path components cannot end with a period or space")
        if any(character in forbidden_name_characters or ord(character) <= 0x1F for character in part):
            raise RuntimeError("Desktop data path components contain a reserved Windows character")

        base_name = part.split(".", maxsplit=1)[0].rstrip(" .")
        if reserved_device_name.fullmatch(base_name):
            raise RuntimeError("Desktop data paths cannot use reserved Windows device names")


def assert_local_windows_data_volume(path: Path) -> None:
    """Require desktop-owned data on a local fixed Windows drive."""
    if os.name != "nt":
        return

    assert_no_parent_directory_components(path, "Desktop data root")
    normalized_path = str(path).replace("/", "\\")
    if normalized_path.startswith(("\\\\", "\\??\\")):
        raise RuntimeError("Desktop data roots cannot use a network or device path")

    assert_safe_windows_path_components(path)
    absolute_path = Path(os.path.abspath(path))
    drive_root = absolute_path.anchor
    if not re.fullmatch(r"[a-z]:\\", drive_root, flags=re.IGNORECASE):
        raise RuntimeError("Desktop data roots must resolve to a local Windows drive")
    assert_safe_windows_path_components(absolute_path)

    try:
        kernel32 = ctypes.WinDLL("kernel32.dll", use_last_error=True)
        get_drive_type = kernel32.GetDriveTypeW
        get_drive_type.argtypes = [ctypes.c_wchar_p]
        get_drive_type.restype = ctypes.c_uint
        drive_type = get_drive_type(drive_root)
    except (AttributeError, OSError) as error:
        raise RuntimeError("Unable to verify the Windows desktop data volume") from error

    # GetDriveTypeW returns DRIVE_REMOTE for mapped shares. Fail closed for
    # unknown, invalid, removable, and every non-fixed volume type as well.
    if drive_type != 3:
        raise RuntimeError("Desktop data roots must be on a local fixed Windows volume")


def resolve_existing_directory_without_links(path: Path, name: str) -> Path:
    """Resolve an existing directory after rejecting links in every component."""
    assert_no_parent_directory_components(path, name)
    if not path.is_absolute():
        raise RuntimeError(f"{name} must be an absolute directory")

    assert_safe_windows_path_components(path)
    absolute_path = Path(os.path.abspath(path))
    assert_safe_windows_path_components(absolute_path)
    if not absolute_path.anchor:
        raise RuntimeError(f"{name} must have a filesystem root")

    current_path = Path(absolute_path.anchor)
    components = (current_path, *(current_path / part for part in absolute_path.parts[1:]))
    for component in components:
        try:
            metadata = component.lstat()
        except OSError as error:
            raise RuntimeError(f"{name} must exist and be accessible") from error
        if _is_reparse_point(component, metadata):
            raise RuntimeError(f"{name} cannot contain a symlink, junction, or reparse point")
        if not stat.S_ISDIR(metadata.st_mode):
            raise RuntimeError(f"{name} path components must be directories")

    resolved_path = absolute_path.resolve(strict=True)
    if not resolved_path.is_dir():
        raise RuntimeError(f"{name} must be a directory")
    return resolved_path


def resolve_existing_file_without_links(root: Path, path: Path, name: str) -> Path:
    """Resolve an existing file beneath a link-free root before opening it."""
    assert_no_parent_directory_components(path, name)
    if not path.is_absolute():
        raise RuntimeError(f"{name} path must be absolute")

    canonical_root = resolve_existing_directory_without_links(root, f"{name} root")
    assert_safe_windows_path_components(path)
    absolute_path = Path(os.path.abspath(path))
    assert_safe_windows_path_components(absolute_path)
    try:
        relative_path = absolute_path.relative_to(canonical_root)
    except ValueError as error:
        raise RuntimeError(f"{name} path is outside its authorized root") from error
    if not relative_path.parts:
        raise RuntimeError(f"{name} path must identify a file beneath its root")

    current_path = canonical_root
    for index, part in enumerate(relative_path.parts):
        current_path = current_path / part
        try:
            metadata = current_path.lstat()
        except OSError as error:
            raise RuntimeError(f"{name} is unavailable") from error

        if _is_reparse_point(current_path, metadata):
            raise RuntimeError(f"{name} cannot contain a symlink, junction, or reparse point")
        is_file = index == len(relative_path.parts) - 1
        if is_file and not stat.S_ISREG(metadata.st_mode):
            raise RuntimeError(f"{name} must identify a regular file")
        if not is_file and not stat.S_ISDIR(metadata.st_mode):
            raise RuntimeError(f"{name} parent components must be directories")

    resolved_path = absolute_path.resolve(strict=True)
    if not resolved_path.is_file() or not resolved_path.is_relative_to(canonical_root):
        raise RuntimeError(f"{name} path is outside its authorized root")
    return resolved_path


def resolve_desktop_upload_root(data_root: Path, embedding_root: str | None = None) -> Path:
    """Resolve Express UPLOAD_DIR and reject an independent FastAPI PDF root."""
    upload_setting = os.environ.get("UPLOAD_DIR")
    upload_root = Path(upload_setting) if upload_setting else data_root / "files" / "uploads"
    assert_no_parent_directory_components(upload_root, "Express upload root")
    if not upload_root.is_absolute():
        upload_root = data_root / upload_root
    assert_safe_windows_path_components(upload_root)
    upload_root = Path(os.path.abspath(upload_root))

    try:
        relative_parts = upload_root.relative_to(data_root).parts
    except ValueError as error:
        raise RuntimeError("Express upload root must remain inside DOZU_DATA_DIR") from error
    if not relative_parts:
        raise RuntimeError("Express upload root must be a subdirectory of DOZU_DATA_DIR")

    if embedding_root:
        selected_root = Path(embedding_root)
        assert_no_parent_directory_components(selected_root, "Desktop embedding file root")
        if not selected_root.is_absolute():
            raise RuntimeError("Desktop embedding file root must be absolute")
        assert_safe_windows_path_components(selected_root)
        selected_root = Path(os.path.abspath(selected_root))
    else:
        selected_root = upload_root

    if os.path.normcase(os.fspath(selected_root)) != os.path.normcase(os.fspath(upload_root)):
        raise RuntimeError("Desktop embedding file root must exactly match the Express upload root from UPLOAD_DIR")

    return upload_root
