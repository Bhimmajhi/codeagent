/* skills.js — skills for Code Agent (v11).
   A skill is a folder under skills/ with SKILL.md (YAML frontmatter + instructions); skills/index.json lists them.
   For every request the site:
   - sends a short catalog of all skills (name + summary) to the AI;
   - attaches the full instructions of the skills that match the user's words (or that the user picked with
     /skill <name> <request>), inside a size budget, so the AI can follow them.
   Nothing here runs code. The AI only reads the instructions. */
(function (g) {
  "use strict";
  var BASE = "skills/";
  var BUDGET = 40000;   // characters of skill text per request
  var MIN_ROOM = 3000;  // a skill is not attached when less room than this is left
  var MAX_AUTO = 2;     // skills attached by matching the user's words
  var MAX_REFS = 1;     // extra files per skill, and only when the request names them
  var NONE = { names: [], missing: [], catalog: "", block: "" };
  var STOP = new Set(("a an the and or of to for with my me i you your we our it this that these those is are be do does " +
    "can could please how what which in on at by from as into about than then so but if not no ok let make want need").split(" "));
  var index = null, loading = null, cache = new Map();

  // ---------- words ----------
  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function stem(w) { return w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w; }
  function toks(s) {
    var out = [], w = norm(s).split(" ");
    for (var i = 0; i < w.length; i++) if (w[i].length > 1 && !STOP.has(w[i])) out.push(stem(w[i]));
    return out;
  }
  function phrase(s) { var t = toks(s); return t.length ? " " + t.join(" ") + " " : ""; }
  function tokset(s) { return new Set(toks(s)); }
  // how many distinct words of the request appear in s
  function score(s, qset) {
    var have = tokset(s), n = 0;
    qset.forEach(function (w) { if (have.has(w)) n++; });
    return n;
  }

  // ---------- loading (fetched once, then cached in memory; the skill files are bundled inside the app) ----------
  function load() {
    if (index) return Promise.resolve(index);
    if (!loading) {
      loading = fetch(BASE + "index.json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("index.json " + r.status); return r.json(); })
        .then(function (j) {
          (j.skills || []).forEach(function (s) {
            s.dir = s.dir || s.name;   // folder under skills/
            s.trig = (s.triggers || []).map(phrase).filter(Boolean);
            s.nameKey = phrase(s.name);
          });
          index = j;
          return j;
        })
        .catch(function () { loading = null; return null; });
    }
    return loading;
  }
  function text(url) {
    if (!cache.has(url)) {
      var p = fetch(url, { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error(url + " " + r.status);
        return r.text();
      });
      cache.set(url, p);
      p.catch(function () { cache.delete(url); });
    }
    return cache.get(url);
  }
  function body(src) {
    var s = String(src), m = s.match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/);
    return (m ? s.slice(m[0].length) : s).trim() + "\n";
  }
  function byName(idx, n) {
    n = String(n || "").trim().toLowerCase();
    for (var i = 0; i < idx.skills.length; i++) if (idx.skills[i].name === n) return idx.skills[i];
    return null;
  }

  // ---------- size control ----------
  // Shortens a long file to `limit` characters. The opening part stays; then the sections that match the
  // request (most matches first); then the rest in order. The AI is told which sections were left out.
  function trim(src, qset, limit) {
    if (src.length <= limit) return src;
    var parts = src.split(/\n(?=## )/);
    if (parts.length === 1) {
      var cut = src.lastIndexOf("\n", limit - 80);
      return src.slice(0, cut > 0 ? cut : limit - 80) + "\n[... rest of this file left out to fit the context budget ...]\n";
    }
    var room = limit - 1200;                                // keep space for the note at the end
    var intro = parts[0].length > room / 2 ? parts[0].slice(0, Math.floor(room / 2)) + "\n[...]" : parts[0];
    var used = intro.length, rest = parts.slice(1), take = new Set();
    var rank = rest.map(function (p, i) {
      return { i: i, sc: score(p.split("\n")[0], qset) * 3 + score(p, qset) };
    });
    rank.sort(function (a, b) { return b.sc - a.sc || a.i - b.i; }).forEach(function (x) {
      var n = rest[x.i].length + 2;
      if (used + n <= room) { take.add(x.i); used += n; }
    });
    var out = [intro.trimEnd()], left = [];
    rest.forEach(function (p, i) {
      if (take.has(i)) out.push(p.trimEnd());
      else left.push(p.split("\n")[0].replace(/^#+\s*/, "").trim());
    });
    var s = out.join("\n\n");
    if (left.length) s += "\n\n[Sections left out of this copy to fit the context budget: " + left.slice(0, 40).join("; ") + ".]";
    return s + "\n";
  }
  // a file name counts as a match only through words that are not the skill's own name (e.g. "claude" in claude-api)
  function refScore(path, qset, nameToks) {
    var n = 0;
    tokset(path.replace(/\.[a-z]+$/i, "")).forEach(function (w) {
      if (nameToks.indexOf(w) < 0 && qset.has(w)) n++;
    });
    return n;
  }
  // Returns {text, used}, {missing:true} when the file cannot be read, or null when there is no room.
  async function render(s, qset, room) {
    if (room < MIN_ROOM) return null;
    var nameToks = toks(s.name.replace(/-/g, " "));
    var refs = (s.files || []).filter(function (f) { return f !== "SKILL.md"; })
      .map(function (f) { return { f: f, sc: refScore(f, qset, nameToks) }; })
      .filter(function (x) { return x.sc > 0; })
      .sort(function (a, b) { return b.sc - a.sc; })
      .slice(0, MAX_REFS);
    var main;
    try { main = body(await text(BASE + s.dir + "/SKILL.md")); } catch (e) { return { missing: true }; }
    var foot = "</skill>\n", head = '<skill name="' + s.name + '" file="SKILL.md">\n';
    // keep room for a matched reference file before the main text takes the rest
    var reserve = refs.length ? Math.min(Math.floor(room * 0.4), 20000) : 0;
    var out = head + trim(main, qset, room - reserve - head.length - foot.length) + foot;
    for (var i = 0; i < refs.length; i++) {
      var room2 = room - out.length - 200;
      if (room2 < MIN_ROOM) break;
      var rt;
      try { rt = body(await text(BASE + s.dir + "/" + refs[i].f)); } catch (e) { continue; }
      var h2 = '<skill name="' + s.name + '" file="' + refs[i].f + '">\n';
      out += h2 + trim(rt, qset, room2 - h2.length - foot.length) + foot;
    }
    return { text: out, used: out.length };
  }

  function catalog(idx) {
    return "Code Agent skills (name and summary; the full instructions of the matching ones are attached below when available):\n" +
      idx.skills.map(function (s) {
        return "- " + s.name + ": " + s.summary + (s.auto === false ? " (use: /skill " + s.name + " <request>)" : "");
      }).join("\n") + "\n" +
      "If the user needs a listed skill whose instructions are not attached, tell them to send /skill <name> followed by their request.\n" +
      "This chat has no shell, no script or package runner, no tests, no web access and no tool for creating binary files such as .docx, .pptx, .xlsx, .pdf or .png. " +
      "Where a skill asks for a tool, a script or a binary file, write the complete source code or text content instead, say that the user has to run or convert it locally, " +
      "and never say that you ran or tested anything. Text files can go into the project with file: blocks.";
  }

  // ---------- public ----------
  // Picks the skills for one request. `forced` holds names the user chose with /skill.
  // Never throws: on any problem it returns NONE, so the chat still works without skills.
  async function select(query, forced) {
    try {
      var idx = await load();
      if (!idx || !idx.skills || !idx.skills.length) return NONE;
      var q = " " + toks(query).join(" ") + " ", qset = tokset(query), picks = [];
      (forced || []).forEach(function (n) {
        var s = byName(idx, n);
        if (s && picks.indexOf(s) < 0) picks.push(s);
      });
      idx.skills.map(function (s, i) {
        var n = 0;
        if (s.nameKey && q.indexOf(s.nameKey) >= 0) n += 2;
        s.trig.forEach(function (t) { if (q.indexOf(t) >= 0) n++; });
        return { s: s, n: n, i: i };
      }).filter(function (x) {
        return x.s.auto !== false && x.n > 0 && picks.indexOf(x.s) < 0;
      }).sort(function (a, b) {
        return b.n - a.n || a.i - b.i;
      }).slice(0, MAX_AUTO).forEach(function (x) { picks.push(x.s); });

      var left = BUDGET, parts = [], names = [], missing = [], skipped = [];
      for (var i = 0; i < picks.length; i++) {
        // each skill gets an equal share of what is left, so a second forced skill is not crowded out
        var r = await render(picks[i], qset, Math.floor(left / (picks.length - i)));
        if (!r) { skipped.push(picks[i].name); continue; }
        if (r.missing) { missing.push(picks[i].name); continue; }
        parts.push(r.text); names.push(picks[i].name); left -= r.used;
      }
      var block = "";
      if (parts.length) {
        block = "Skill instructions for this request. Follow them where they apply; the limits of this chat stated above still win.\n" + parts.join("\n");
      }
      if (skipped.length) {
        block += (block ? "\n" : "") + "Not attached (size budget): " + skipped.join(", ") + ". Tell the user they can send /skill <name> with a narrower request.";
      }
      return { names: names, missing: missing, catalog: catalog(idx), block: block };
    } catch (e) {
      return NONE;
    }
  }
  function list() { return load().then(function (idx) { return idx ? idx.skills : []; }); }
  function find(name) { return load().then(function (idx) { return idx ? byName(idx, name) : null; }); }

  g.SK = { select: select, list: list, find: find, NONE: NONE, BUDGET: BUDGET };
  if (typeof module !== "undefined" && module.exports) module.exports = g.SK;
})(typeof window !== "undefined" ? window : globalThis);
