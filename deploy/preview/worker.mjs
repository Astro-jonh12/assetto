// Private tests only. Require authentication even for direct requests to static files.
export default {
  async fetch(request, env) {
    const headers = {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    };
    if (!/^[!-~]{20,128}$/.test(env.PREVIEW_PASSWORD ?? "")) {
      return new Response("Preview locked", { status: 503, headers });
    }
    const expected = "Basic " + btoa("preview:" + env.PREVIEW_PASSWORD);
    const bytes = new TextEncoder();
    const supplied = bytes.encode(request.headers.get("Authorization") ?? "");
    if (supplied.length !== expected.length || !crypto.subtle.timingSafeEqual(supplied, bytes.encode(expected))) {
      return new Response("Authentication required", {
        status: 401, headers: { ...headers, "WWW-Authenticate": 'Basic realm="Private preview"' },
      });
    }
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers });
    if (/^\/(api|admin|__migrate)(\/|$)/.test(url.pathname)) return new Response(null, { status: 404, headers });
    // The static home page only knows about built-in circuits. /play loads the preview packages.
    if (url.pathname === "/" || url.pathname === "/index.html") {
      url.pathname = "/play";
      return new Response(null, { status: 302, headers: { ...headers, Location: url.href } });
    }
    const clean = new Request(request);
    clean.headers.delete("Authorization");
    clean.headers.delete("Cookie");
    const asset = await env.ASSETS.fetch(clean);
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'; connect-src 'self' blob: data:; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:");
    response.headers.set("Permissions-Policy", "accelerometer=(self), gyroscope=(self), magnetometer=(self)");
    if (/^\/play(?:\.html|\/)?$/.test(url.pathname)) {
      response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
      response.headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    }
    if (url.pathname.startsWith("/_next/static/")) {
      response.headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
    }
    return response;
  },
};
