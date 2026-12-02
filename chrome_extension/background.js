// AutoHeal CI/CD — Extension Background Service Worker (Manifest V3)
// Bypasses Chrome Mixed Content & CORS restrictions when on https://github.com

const DEFAULT_SERVER_URL = "http://16.178.48.246:8000";
const LEGACY_IPS = ["3.7.74.195", "3.109.199.144", "13.201.175.184", "52.66.218.48"];

function resolveUrl(url) {
    if (!url || LEGACY_IPS.some(ip => url.includes(ip))) {
        return DEFAULT_SERVER_URL;
    }
    return url.replace(/\/+$/, "");
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "FETCH_TELEMETRY") {
        const url = resolveUrl(request.url);

        Promise.allSettled([
            fetch(`${url}/api/pipelines/latest-webhook`).then(r => r.ok ? r.json() : null),
            fetch(`${url}/api/pipelines/runs?limit=10`).then(r => r.ok ? r.json() : [])
        ]).then(([webhookRes, runsRes]) => {
            const latestWebhook = webhookRes.status === "fulfilled" ? webhookRes.value : null;
            const runs = runsRes.status === "fulfilled" ? runsRes.value : [];
            sendResponse({ success: true, latestWebhook, runs });
        }).catch(err => {
            sendResponse({ success: false, error: err.toString() });
        });

        return true; // Keep message channel open for async response
    }

    if (request.action === "APPLY_HEAL") {
        const url = resolveUrl(request.url);
        fetch(`${url}/api/pipelines/heal-and-push`, { method: "POST" })
            .then(async (r) => {
                if (!r.ok) {
                    const fallback = await fetch(`${url}/api/simulate-push`, { method: "POST" });
                    if (!fallback.ok) {
                        const errText = await fallback.text();
                        throw new Error(`HTTP ${fallback.status}: ${errText}`);
                    }
                    return fallback.json();
                }
                return r.json();
            })
            .then(data => sendResponse({ success: Boolean(data && data.success !== false), data }))
            .catch(err => sendResponse({ success: false, error: err.toString() }));

        return true;
    }
});
