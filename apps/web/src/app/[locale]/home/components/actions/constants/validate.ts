const MAX_FILE_SIZE_MB = 10; // 10MB for documents
const MAX_TEXT_LENGTH = 5000; // 5000 tokens (approximate)
// The app only reads PDF text (see docs/adr/0005-files-are-read-as-text.md).
const ALLOWED_FILE_TYPES = ['.pdf'];
const MAX_CONTENT_SIZE_KB = 256;

const validateFileSize = (file: File, maxSizeFile = MAX_FILE_SIZE_MB): boolean => {
    const fileSizeMB = file.size / (1024 * 1024);
    return fileSizeMB <= maxSizeFile;
};

const getFileExtension = (file: File): string => {
    return file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
};

const validateFileType = (file: File): boolean => {
    const fileExtension = getFileExtension(file);
    return ALLOWED_FILE_TYPES.includes(fileExtension);
};

const validateTextLength = (text: string): boolean => {
    // Simple approximation: 1 token ≈ 4 characters
    return text.length <= MAX_TEXT_LENGTH * 4;
};

export {
    ALLOWED_FILE_TYPES,
    MAX_FILE_SIZE_MB,
    MAX_TEXT_LENGTH,
    MAX_CONTENT_SIZE_KB,
    validateFileSize,
    validateFileType,
    validateTextLength,
    getFileExtension,
};
