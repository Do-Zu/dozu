import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const responseHeaders = { 'Cache-Control': 'no-store' };

function loopbackOrigin(value: string | undefined): URL | undefined {
    if (!value) return;

    const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value);
    if (!match || Number(match[1]) > 65535) return;

    const url = new URL(value);
    if (url.origin === value) return url;
}

export function GET(request: Request) {
    if (process.env.DOZU_RUNTIME_PROFILE !== 'desktop') {
        return new Response(null, { status: 404, headers: responseHeaders });
    }

    const ui = loopbackOrigin(process.env.DOZU_DESKTOP_UI_ORIGIN);
    const api = loopbackOrigin(process.env.DOZU_DESKTOP_API_ORIGIN);
    if (!ui || !api || ui.origin === api.origin) {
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
