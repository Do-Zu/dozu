const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const shell = (body: string) =>
    'data:text/html;charset=utf-8,' +
    encodeURIComponent(`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Dozu</title>
<style>body{font:15px system-ui,sans-serif;margin:0;display:grid;place-items:center;height:100vh;background:#f8fafc;color:#0f172a}
main{max-width:520px;padding:32px}h1{font-size:20px;margin:0 0 8px}p{line-height:1.5;color:#334155}
pre{background:#e2e8f0;padding:10px;border-radius:6px;white-space:pre-wrap;word-break:break-word;font-size:12px}
button{font:inherit;padding:8px 16px;margin-right:8px;border-radius:6px;border:1px solid #94a3b8;background:#fff;cursor:pointer}
button.primary{background:#4f46e5;color:#fff;border-color:#4f46e5}</style>${body}`);

export const startingPage = () => shell(`<main><h1>Starting Dozu…</h1><p>Starting the local service.</p></main>`);

/** Shown when the Local Service could not start or kept crashing. */
export function errorPage(detail: string, logHint: string): string {
    return shell(`<main id="start-error"><h1>Dozu could not start its local service</h1>
<p>Your data was not changed. You can try again, or quit and open Dozu later.</p>
<pre>${esc(detail)}</pre><p>Details are in <code>${esc(logHint)}</code>.</p>
<button class="primary" onclick="dozu.retry()">Try again</button><button onclick="dozu.quit()">Quit</button></main>`);
}
