// dsh-file-links host entry.
//
// Serves one existence-verification endpoint under /file-links. The client
// bundle resolves relative paths against the session cwd (same source the chat
// view's own opener uses) and asks this endpoint to keep only real regular
// files, so a click can never target a missing path and trigger the native
// opener's error dialog.

export const name = "dsh-file-links";

export const inject = ["webServer"];

const ROUTE_PREFIX = "/file-links";

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
  });
  res.end(data);
}

export function apply(ctx) {
  // fs is an optional service: read it lazily so a deployment without a
  // filesystem provider still mounts the plugin (the endpoint then reports
  // an empty existing set and the client degrades to showing all chips).
  const fs = ctx.get("fs");

  const handler = async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://file-links.local");
      const raw = url.searchParams.get("paths") ?? "";
      let paths = [];
      try {
        paths = JSON.parse(raw);
      } catch {
        /* fall through to bad-paths */
      }
      if (!Array.isArray(paths)) {
        sendJson(res, 400, { ok: false, error: "bad-paths" });
        return;
      }

      const existing = [];
      if (fs !== undefined) {
        for (const p of paths) {
          if (typeof p !== "string") continue;
          if (!(p.startsWith("/") || /^[A-Za-z]:[/\\]/.test(p))) continue;
          try {
            const target = await fs.resolve(p);
            const info = await fs.stat(target);
            if (info !== undefined && info.type === "file") {
              existing.push(fs.processPath(target));
            }
          } catch {
            /* unreadable path stays dropped */
          }
        }
      }
      sendJson(res, 200, { ok: true, existing });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  };

  // Route takes precedence over the SPA fallback; disposer returned for unload.
  return ctx.webServer.register({ kind: "prefix", path: ROUTE_PREFIX, handler });
}
