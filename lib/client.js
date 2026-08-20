window.__ModuleLoader__.load({
  id: "dsh-file-links",
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
    var createElement = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;

    /* ---------- path helpers ---------- */
    function basename(p) {
      var at = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
      return at === -1 ? p : p.slice(at + 1);
    }
    function extension(name) {
      var at = name.lastIndexOf(".");
      return at <= 0 ? "" : name.slice(at + 1).toLowerCase();
    }
    function isAbsolute(p) {
      return p.startsWith("/") || /^[A-Za-z]:[/\\]/.test(p);
    }

    var KNOWN_EXT = "\\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|markdown|css|html|yml|yaml|py|sh|xlsx|xls|csv|docx|pdf|png|jpe?g|gif|svg|webp|univer|txt|log|lock|ini|toml|mdx|vue|svelte)$";
    function isPath(candidate) {
      if (typeof candidate !== "string") return false;
      var value = candidate.trim();
      if (value.length < 2 || value.length > 1024) return false;
      if (/^(https?:\/\/|www\.)/.test(value)) return false;
      if (/[*?[\]{}]|\.\.\./.test(value)) return false;
      return new RegExp(KNOWN_EXT).test(value);
    }

    /* ---------- extraction ---------- */
    function extractFromArguments(argsRaw) {
      var out = [];
      var seen = {};
      var add = function (value) {
        if (isPath(value) && !seen[value]) { seen[value] = true; out.push(value); }
      };
      var walk = function (node) {
        if (node === null || node === undefined) return;
        if (typeof node === "string") { add(node); return; }
        if (Array.isArray(node)) { for (var i = 0; i < node.length; i++) walk(node[i]); return; }
        if (typeof node === "object") { var keys = Object.keys(node); for (var j = 0; j < keys.length; j++) walk(node[keys[j]]); }
      };
      try { walk(JSON.parse(argsRaw)); } catch (_) { /* unparsable args stay inert */ }
      return out;
    }

    function extractFromBlocks(content) {
      var out = [];
      var seen = {};
      var add = function (value) {
        if (isPath(value) && !seen[value]) { seen[value] = true; out.push(value); }
      };
      for (var i = 0; i < (content || []).length; i++) {
        var block = content[i];
        if (!block || typeof block !== "object") continue;
        if ((block.type === "text" || block.type === "code") && typeof block.text === "string") {
          var tokens = block.text.match(/`([^`]+)`/g) || [];
          for (var j = 0; j < tokens.length; j++) add(tokens[j].slice(1, -1).trim());
        }
      }
      return out;
    }

    /* ---------- turn-scoped definition ---------- */
    function fileLinksDefinition() {
      return {
        kind: "file-links",
        match: function (event) {
          if (event.type === "turn/start") return { id: String(event.data.turn), role: "start" };
          if (event.type === "tool/call" || event.type === "tool/result" || event.type === "assistant/message") {
            return { id: String(event.data.turn), role: "update" };
          }
          return null;
        },
        start: function (_context, match) {
          if (match.event.type !== "turn/start") throw new Error("file-links start requires turn/start");
          return { turn: match.event.data.turn, paths: [] };
        },
        update: function (context, match) {
          var paths = context.state.paths.slice();
          var seen = {};
          for (var i = 0; i < paths.length; i++) seen[paths[i]] = true;
          var add = function (value) {
            if (isPath(value) && !seen[value]) { seen[value] = true; paths.push(value); }
          };
          var event = match.event;
          if (event.type === "tool/result") {
            var view = match.view && match.view.for === "call" ? match.view.view : null;
            if (view !== null && (view.card === "diff" || (view.card === "generic" && view.kind === "edit"))) {
              var locs = view.locations || [];
              for (var k = 0; k < locs.length; k++) add(locs[k].path);
            }
          } else if (event.type === "tool/call") {
            var fromArgs = extractFromArguments(event.data.arguments);
            for (var a = 0; a < fromArgs.length; a++) add(fromArgs[a]);
          } else if (event.type === "assistant/message") {
            var fromBlocks = extractFromBlocks(event.data.message.content);
            for (var b = 0; b < fromBlocks.length; b++) add(fromBlocks[b]);
          }
          return paths.length === context.state.paths.length ? context.state : { turn: context.state.turn, paths: paths };
        },
        buildLocationData: function (context, scope) {
          if (scope !== "turn" || context.state === undefined) return null;
          return { kind: "turn", turn: context.state.turn, key: "file-links", value: { paths: context.state.paths } };
        }
      };
    }

    /* ---------- icons ---------- */
    function iconMeta(ext) {
      switch (ext) {
        case "ts": case "tsx": case "mts": case "cts": return { label: "TS", color: "#3178c6" };
        case "js": case "jsx": case "mjs": case "cjs": return { label: "JS", color: "#eab308" };
        case "json": return { label: "{ }", color: "#d97706" };
        case "md": case "markdown": case "mdx": return { label: "M\u2193", color: "#64748b" };
        case "xlsx": case "xls": case "csv": case "univer": return { label: "\u8868", color: "#16a34a" };
        case "docx": case "doc": case "pdf": return { label: "\u6587", color: "#dc2626" };
        case "png": case "jpg": case "jpeg": case "gif": case "svg": case "webp": return { label: "\u56fe", color: "#9333ea" };
        case "yml": case "yaml": case "ini": case "toml": case "lock": return { label: "CF", color: "#0891b2" };
        case "html": return { label: "<>", color: "#ea580c" };
        case "css": return { label: "#", color: "#2563eb" };
        case "py": return { label: "PY", color: "#2563eb" };
        case "sh": return { label: ">_", color: "#374151" };
        case "txt": case "log": return { label: "TX", color: "#64748b" };
        default: return { label: "\u2261", color: "#9ca3af" };
      }
    }

    function parentSegment(p) {
      var at = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
      if (at <= 0) return "";
      var before = p.slice(0, at);
      var at2 = Math.max(before.lastIndexOf("/"), before.lastIndexOf("\\"));
      return at2 === -1 ? before : before.slice(at2 + 1);
    }

    var SHOWN_LIMIT = 8;

    function FileChip(props) {
      var name = basename(props.path);
      var meta = iconMeta(extension(name));
      var label = props.disambiguate ? parentSegment(props.path) + "/" + name : name;
      return createElement(
        "button",
        {
          type: "button",
          className: "file-links-chip",
          title: props.path,
          onClick: function () { props.openFile(props.path); }
        },
        createElement("span", { className: "file-links-chip-icon", style: { background: meta.color } }, meta.label),
        createElement("span", { className: "file-links-chip-name" }, label)
      );
    }

    function FileLinks(props) {
      var cwd = props.useSessions(function (snapshot) {
        var row = snapshot.byId[props.sessionId];
        return row ? row.cwd : undefined;
      });
      var pending = useState(null);
      var setVerified = pending[1];
      useEffect(function () {
        var cancelled = false;
        if (!cwd) { setVerified(null); return; }
        var resolved = props.matched.map(function (p) {
          if (isAbsolute(p)) return p;
          return cwd.replace(/[\\/]+$/, "") + "/" + p.replace(/^[\\/]+/, "");
        });
        fetch("/file-links/verify?paths=" + encodeURIComponent(JSON.stringify(resolved)), { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (body) {
            if (cancelled) return;
            var existing = body && Array.isArray(body.existing) ? body.existing : null;
            setVerified(existing);
          })
          .catch(function () { if (!cancelled) setVerified(null); });
        return function () { cancelled = true; };
      }, [props.matched.join("\n"), cwd]);

      var paths = pending[0] === null ? props.matched : pending[0];
      if (!paths || paths.length === 0) return null;

      var byBasename = {};
      for (var i = 0; i < paths.length; i++) {
        var key = basename(paths[i]);
        byBasename[key] = (byBasename[key] || 0) + 1;
      }
      var shown = paths.slice(0, SHOWN_LIMIT);
      var hidden = paths.length - shown.length;

      var chips = [];
      for (var s = 0; s < shown.length; s++) {
        var path = shown[s];
        chips.push(createElement(FileChip, {
          key: path,
          path: path,
          openFile: props.openFile,
          disambiguate: byBasename[basename(path)] > 1
        }));
      }
      if (hidden > 0) {
        chips.push(createElement("span", { className: "file-links-more", title: paths.slice(SHOWN_LIMIT).join("\n") }, "+" + hidden));
      }

      return createElement(
        "div",
        { className: "file-links" },
        createElement("span", { className: "file-links-label" }, "\u6587\u4ef6\u5f15\u7528"),
        createElement("span", { className: "file-links-row" }, chips)
      );
    }

    /* ---------- styles (theme-variable aware) ---------- */
    var stylesInjected = false;
    function ensureStyles() {
      if (stylesInjected) return;
      stylesInjected = true;
      var css = [
        ".file-links{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin:6px 0 2px;line-height:1}",
        ".file-links-label{font-size:11px;color:var(--dsw-alias-label-caption,#999);white-space:nowrap}",
        ".file-links-row{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}",
        ".file-links-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px 3px 5px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:999px;background:var(--dsw-alias-bg-layer-1,#ffffff);color:var(--dsw-alias-label-primary,#1f2328);cursor:pointer;font-size:12px;line-height:1.4}",
        ".file-links-chip:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));border-color:var(--dsw-alias-border-l2,rgba(0,0,0,.12))}",
        ".file-links-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#2d6cdf);outline-offset:1px}",
        ".file-links-chip-icon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;border-radius:5px;color:#fff;font-size:9px;font-weight:700}",
        ".file-links-chip-name{white-space:nowrap;max-width:300px;overflow:hidden;text-overflow:ellipsis}",
        ".file-links-more{font-size:11px;color:var(--dsw-alias-label-caption,#999);background:var(--dsw-alias-bg-layer-1,#fff);border:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:999px;padding:3px 8px}"
      ].join("\n");
      var tag = document.createElement("style");
      tag.setAttribute("data-plugin", "dsh-file-links");
      tag.textContent = css;
      document.head.appendChild(tag);
    }

    /* ---------- plugin entry ---------- */
    var inject = ["slots", "conversationEvents"];

    function apply(ctx) {
      ensureStyles();
      var disposers = [];
      try {
        disposers.push(ctx.conversationEvents.register(fileLinksDefinition()));
      } catch (_) { /* conversationEvents absent — plugin stays inert */ }
      ctx.slots.inject("conversation.chat.turnTail", function () {
        disposers.push(ctx.slots.register(
          {
            name: "conversation.chat.turnTail",
            select: function (owner) {
              var data = owner.turn.data.get("file-links");
              var paths = data === undefined ? [] : data.paths;
              return paths.length === 0 ? null : paths;
            }
          },
          FileLinks
        ));
      });
      return function () {
        for (var i = 0; i < disposers.length; i++) {
          if (typeof disposers[i] === "function") disposers[i]();
        }
      };
    }

    module.exports = { inject: inject, apply: apply };
    return module.exports;
  }
});
