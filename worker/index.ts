export default {
  async fetch(request: Request, env: { ASSETS: Fetcher; API_ORIGIN: string }) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    const target = new URL(url.pathname + url.search, env.API_ORIGIN);
    const headers = new Headers(request.headers);

    // Backend so sánh Origin.host với Host header. Chỉ rewrite khi Origin là chính site này,
    // để request cross-site vẫn bị backend từ chối (giữ CSRF protection).
    const origin = headers.get("Origin");
    if (origin) {
      try {
        if (new URL(origin).host.toLowerCase() === url.host.toLowerCase()) {
          headers.set("Origin", target.origin);
        }
      } catch {}
    }
    headers.set("X-Forwarded-Host", url.host);
    headers.set("X-Forwarded-Proto", "https");

    const init: RequestInit = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;

    const resp = await fetch(target, init);
    const out = new Headers(resp.headers);
    const cookies = resp.headers.getSetCookie?.() ?? [];
    if (cookies.length) {
      out.delete("set-cookie");
      for (const c of cookies) out.append("set-cookie", c.replace(/;\s*Domain=[^;]+/i, ""));
    }
    return new Response(resp.body, { status: resp.status, headers: out });
  },
};
