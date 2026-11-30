import { NextResponse } from 'next/server';
import { isDesktopBuild, parseLoopbackOrigin } from '@/configs/desktopRuntime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const responseHeaders = { 'Cache-Control': 'no-store' };

export function GET(request: Request) {
    if (process.env.DOZU_RUNTIME_PROFILE !== 'desktop') {
        return new Response(null, { status: 404, headers: responseHeaders });
    }

    const ui = parseLoopbackOrigin(process.env.DOZU_DESKTOP_UI_ORIGIN);
    const api = parseLoopbackOrigin(process.env.DOZU_DESKTOP_API_ORIGIN);
    if (!isDesktopBuild || !ui || !api || ui.origin === api.origin) {
        return new Response(null, { status: 503, headers: responseHeaders });
    }

    if (request.headers.get('host') !== ui.host) {
        return new Response(null, { status: 404, headers: responseHeaders });
    }

    return NextResponse.json(
        { uiOrigin: ui.origin, apiOrigin: api.origin },
        { headers: responseHeaders },
    );
}
