import Axios from '@/api/axios';
import { isDesktopBuild } from '@/configs/desktopRuntime';

export interface IStudyFileReference {
    fileUrl?: string;
    expiresIn?: number;
    fileId?: string;
    mimeType?: string;
}

export function isLocalFileId(value: unknown): value is string {
    return typeof value === 'string' && value.length === 36
        && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

export async function getStudyFileBlob(reference: IStudyFileReference, headers: Record<string, string>): Promise<Blob> {
    if (isDesktopBuild) {
        const { fileId, mimeType } = reference;
        if (!isLocalFileId(fileId)) {
            throw new Error('Invalid local study file reference');
        }

        const { data } = await Axios.get<Blob>(`/upload/${fileId}/download`, {
            responseType: 'blob',
            headers,
        });
        const previewMime = mimeType === 'application/pdf' || (mimeType && /^(audio|video)\/[\w.+-]+$/i.test(mimeType))
            ? mimeType
            : 'application/octet-stream';
        return data.slice(0, data.size, previewMime);
    }

    if (!reference.fileUrl) throw new Error('No file URL provided');
    const response = await fetch(reference.fileUrl, { method: 'GET', headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    return response.blob();
}
