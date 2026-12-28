import { notFound } from 'next/navigation';
import { isWhiteboardSampleEnabled } from '@/lib/whiteboard-sample';
import WhiteboardSample from './WhiteboardSample';

export default function WhiteboardSamplePage() {
    if (!isWhiteboardSampleEnabled()) notFound();
    return <WhiteboardSample />;
}
