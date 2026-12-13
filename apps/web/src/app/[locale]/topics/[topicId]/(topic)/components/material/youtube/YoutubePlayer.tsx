import { useEffect, useRef, useState } from 'react';
import { YoutubeEmbedPlayer, youtubeEmbedUrl } from '../../../media/core/youtube/YoutubeEmbedPlayer';

interface Props {
    videoId: string;
    onPlayerReady: (player: YoutubeEmbedPlayer) => void;
}

export default function YoutubePlayer({ videoId, onPlayerReady }: Props) {
    const frameRef = useRef<HTMLIFrameElement>(null);
    const [src, setSrc] = useState('');

    // the embed address names this page's origin, which only the browser knows
    useEffect(() => setSrc(youtubeEmbedUrl(videoId, window.location.origin)), [videoId]);

    useEffect(() => {
        if (!src) return;

        const player = new YoutubeEmbedPlayer(() => frameRef.current?.contentWindow ?? null);
        const onMessage = (event: MessageEvent) => player.handleMessage(event);
        window.addEventListener('message', onMessage);
        const stopAsking = player.listen();
        onPlayerReady(player);

        return () => {
            stopAsking();
            window.removeEventListener('message', onMessage);
        };
        // one controller per video; the callback is a new function on every render
    }, [src]);

    return (
        <div className="relative w-full aspect-video mb-4">
            {src && (
                <iframe
                    ref={frameRef}
                    src={src}
                    title="YouTube video player"
                    className="absolute inset-0 w-full h-full rounded-2xl"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                />
            )}
        </div>
    );
}
