// A small Markdown renderer for note text: headings, paragraphs, lists
// (nested, numbered, and "- [ ]" task lists), tables, quotes, code, rules, links,
// **bold**, *italic*, ~~strike~~ and `code`. Everything is escaped first,
// so a note can't inject HTML. Task boxes carry the source line they came
// from (data-line), which MD.toggleTask flips.
"use strict";
const MD = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeHref = u => (/^(https?:\/\/|mailto:|file:\/\/|\/|~\/)/i.test(u) ? u : null);
  const linkHtml = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

  function inline(src) {
    const keep = [];   // code spans and links, put back after escaping
    const hold = html => `\u0000${keep.push(html) - 1}\u0000`;
    let s = src.replace(/`([^`]+)`/g, (m, c) => hold(`<code>${esc(c)}</code>`));
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
      const href = safeHref(u);
      return href ? hold(linkHtml(href, inline(t))) : m;
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>]*[^\s<>.,;:!?)'"])/g, (m, p, u) => p + hold(linkHtml(u, esc(u))));
    s = esc(s)
      .replace(/\*\*(?!\s)(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(?!\s)(.+?)__/g, "<strong>$1</strong>")
      .replace(/(^|[^*\w])\*(?![\s*])(.+?)\*(?!\w)/g, "$1<em>$2</em>")
      .replace(/(^|[^_\w])_(?![\s_])(.+?)_(?!\w)/g, "$1<em>$2</em>")
      .replace(/~~(?!\s)(.+?)~~/g, "<del>$1</del>");
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  }

  const indentOf = ws => ws.replace(/\t/g, "    ").length;

  // ---- tables ----
  // the cells of a "| a | b |" row; the outer pipes are optional, "\|" is a
  // pipe in the text
  const cells = l => l.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1").split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
  // the column alignments when lines[i] is a table's header (the "|---|:-:|"
  // row is under it, with as many columns), else null
  function tableAt(lines, i) {
    const rule = lines[i + 1];
    if (rule == null || !lines[i].includes("|") || !/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(rule)) return null;
    const cols = cells(rule);
    if (cols.length !== cells(lines[i]).length) return null;
    return cols.map(c => (/^:.*:$/.test(c) ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
  }
  const BLOCK = /^\s*(```|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/;   // starts something else, so ends a table
  const isRow = l => l != null && l.includes("|") && !BLOCK.test(l);
  function tableHtml(head, rows, aligns) {
    const row = (l, tag) => {
      const c = cells(l);
      return `<tr>${aligns.map((a, k) => `<${tag}${a ? ` style="text-align:${a}"` : ""}>${inline(c[k] || "")}</${tag}>`).join("")}</tr>`;
    };
    return `<div class="md-table"><table><thead>${row(head, "th")}</thead>${rows.length ? `<tbody>${rows.map(l => row(l, "td")).join("")}</tbody>` : ""}</table></div>`;
  }

  // script(info, code): the HTML for a code block with `info` after its ```,
  // or nothing to show it as code (scripts.js)
  function render(src, { tasks = false, offset = 0, script = null } = {}) {
    const lines = String(src || "").replace(/\r/g, "").split("\n");
    let out = "", para = [], prevBlank = true;
    const lists = [];   // open lists, innermost last: { type, indent }
    const flushPara = () => { if (para.length) { out += `<p>${para.map(l => inline(l.trim())).join("<br>")}</p>`; para = []; } };
    const closeLists = () => { while (lists.length) out += `</li></${lists.pop().type}>`; };
    const item = (type, indent, html, cls = "") => {
      flushPara();
      while (lists.length && lists.at(-1).indent > indent) out += `</li></${lists.pop().type}>`;
      const top = lists.at(-1);
      if (top && top.indent === indent && top.type === type) out += "</li>";
      else {
        if (top && top.indent === indent) out += `</li></${lists.pop().type}>`;
        out += `<${type}>`;
        lists.push({ type, indent });
      }
      out += `<li${cls ? ` class="${cls}"` : ""}>${html}`;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;
      if (/^\s*```/.test(line)) {
        flushPara(); closeLists();
        const buf = [];
        while (++i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i]);
        const info = line.replace(/^\s*```/, "").trim();
        out += (info && script?.(info, buf.join("\n"))) || `<pre><code>${esc(buf.join("\n"))}</code></pre>`;
        prevBlank = false;
        continue;
      }
      if (!line.trim()) { flushPara(); prevBlank = true; continue; }
      if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        flushPara(); closeLists();
        out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
      } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
        flushPara(); closeLists();
        out += "<hr>";
      } else if (/^\s{0,3}>/.test(line)) {
        flushPara(); closeLists();
        const start = i, buf = [];
        for (; i < lines.length && /^\s{0,3}>/.test(lines[i]); i++) buf.push(lines[i].replace(/^\s{0,3}>\s?/, ""));
        i--;
        out += `<blockquote>${render(buf.join("\n"), { tasks, offset: offset + start })}</blockquote>`;
      } else if ((m = line.match(/^(\s*)[-*+]\s+\[([ xX])\](?:\s+(.*))?$/))) {
        const box = `<input type="checkbox" class="md-task" data-line="${offset + i}"${m[2] === " " ? "" : " checked"}${tasks ? "" : " disabled"}>`;
        item("ul", indentOf(m[1]), `${box}<span>${inline(m[3] || "")}</span>`, `task${m[2] === " " ? "" : " checked"}`);
      } else if ((m = line.match(/^(\s*)[-*+]\s+(.*)$/))) {
        item("ul", indentOf(m[1]), inline(m[2]));
      } else if ((m = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/))) {
        item("ol", indentOf(m[1]), inline(m[3]));
      } else if ((m = tableAt(lines, i))) {
        flushPara();
        // indented under a list item it belongs to that item
        while (lists.length && indentOf(line.match(/^\s*/)[0]) <= lists.at(-1).indent) out += `</li></${lists.pop().type}>`;
        const rows = [];
        for (i++; isRow(lines[i + 1]); i++) rows.push(lines[i + 1]);
        out += tableHtml(line, rows, m);
      } else if (lists.length && !prevBlank) {
        out += `<br>${inline(line.trim())}`;   // a wrapped line of the item above
      } else {
        closeLists();
        para.push(line);
      }
      prevBlank = false;
    }
    flushPara(); closeLists();
    return out;
  }

  // flip the "[ ]" / "[x]" on one line of the source
  function toggleTask(src, line) {
    const lines = String(src || "").split("\n");
    if (lines[line] == null) return src;
    lines[line] = lines[line].replace(/^(\s*(?:>\s?)*\s*[-*+]\s+)\[([ xX])\]/, (m, p, c) => `${p}[${c === " " ? "x" : " "}]`);
    return lines.join("\n");
  }

  // ---- ticked subtasks leave the text ----
  // A ticked "- [x]" line (with the lines under it) is taken out of the text
  // and kept apart: { md, head, parent }. md is the lines, unindented; head
  // the heading it was under; parent the item it was nested in. A ticked
  // one with open boxes under it stays, as do quoted ones and code.
  const ITEM = /^(\s*)[-*+]\s+\[([ xX])\](?:\s+(.*))?$/;
  const indOf = l => (l.match(/^\s*/)[0]).replace(/\t/g, "    ").length;
  const blockEnd = (lines, i) => { const d = indOf(lines[i]); let e = i + 1; while (e < lines.length && lines[e].trim() && indOf(lines[e]) > d) e++; return e; };
  const itemText = l => (l.match(/^\s*[-*+]\s+(?:\[[ xX]\]\s*)?(.*)$/) || [, ""])[1].trim();
  function extractTicks(src) {
    const lines = String(src || "").split("\n"), ticks = [];
    let code = false, head = "";
    for (let i = 0; i < lines.length; ) {
      const l = lines[i];
      if (/^\s*```/.test(l)) { code = !code; i++; continue; }
      if (code) { i++; continue; }
      const h = l.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
      if (h) { head = h[1]; i++; continue; }
      const m = l.match(ITEM);
      if (!m || m[2] === " ") { i++; continue; }
      const e = blockEnd(lines, i), block = lines.slice(i, e);
      if (block.slice(1).some(x => /^\s*[-*+]\s+\[ \]/.test(x))) { i++; continue; }
      // the item it is nested in: the nearest line above with less indent
      let parent = "";
      const d = indOf(l);
      if (d > 0) for (let j = i - 1; j >= 0 && lines[j].trim(); j--) {
        if (indOf(lines[j]) < d) { parent = /^\s*[-*+]\s/.test(lines[j]) ? itemText(lines[j]) : ""; break; }
      }
      const cut = Math.min(...block.filter(x => x.trim()).map(indOf));
      ticks.push({ md: block.map(x => x.slice(Math.min(cut, indOf(x)))).join("\n"), head, parent });
      lines.splice(i, e - i);
    }
    return { body: lines.join("\n"), ticks };
  }
  // put a kept one back, unticked: as the last child of its parent item,
  // else at the end of the first list under its heading, else at the end
  // (ticked: as it was, still ticked)
  function restoreTick(src, t, ticked = false) {
    const lines = String(src || "").split("\n");
    const md = t.md.split("\n");
    if (!ticked) md[0] = md[0].replace(/^(\s*[-*+]\s+)\[[xX]\]/, "$1[ ]");
    const put = (at, ind) => { lines.splice(at, 0, ...md.map(x => " ".repeat(ind) + x)); return lines.join("\n"); };
    let code = false, inHead = !t.head;
    const isList = l => /^\s*[-*+]\s/.test(l);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) { code = !code; continue; }
      if (code) continue;
      if (t.parent && isList(l) && itemText(l) === t.parent) return put(blockEnd(lines, i), indOf(l) + 2);
    }
    code = false;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) { code = !code; continue; }
      if (code) continue;
      const h = l.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
      if (h) {
        if (inHead && t.head) return put(i, 0);          // its section had no list
        inHead = h[1] === t.head;
        if (inHead && t.head) {
          let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
          if (j >= lines.length || !isList(lines[j])) return put(i + 1, 0);
        }
        continue;
      }
      if (inHead && isList(l) && indOf(l) === 0) {
        let e = i; while (e < lines.length && lines[e].trim() && (indOf(lines[e]) > 0 || isList(lines[e]))) e++;
        return put(e, 0);
      }
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (lines.length && !isList(lines[lines.length - 1])) lines.push("");
    return put(lines.length, 0);
  }

  // the text with every box open again and the kept ones back in it, for the
  // next round of a repeating task. A nested one waits for its parent item
  function reopen(src, kept) {
    let code = false;
    const untick = s => s.split("\n").map(l => {
      if (/^\s*```/.test(l)) code = !code;
      return code ? l : l.replace(/^(\s*(?:>\s?)*\s*[-*+]\s+)\[[xX]\]/, "$1[ ]");
    }).join("\n");
    return putBack(untick(String(src || "")), kept.map(t => ({ ...t, md: untick(t.md) })));
  }
  // the text with the kept ones back in it, still ticked
  const withTicks = (src, kept) => putBack(String(src || ""), [...kept], true);
  function putBack(out, left, ticked = false) {
    while (left.length) {
      const items = new Set(out.split("\n").filter(l => /^\s*[-*+]\s/.test(l)).map(itemText));
      const i = left.findIndex(t => !t.parent || items.has(t.parent));
      out = restoreTick(out, left.splice(Math.max(i, 0), 1)[0], ticked);
    }
    return out;
  }

  // how many "- [ ]" boxes the text has and how many are ticked (code blocks
  // skipped, quoted and nested boxes counted, as render shows them)
  function taskCount(src) {
    let done = 0, total = 0, code = false;
    for (const line of String(src || "").split("\n")) {
      if (/^\s*```/.test(line)) { code = !code; continue; }
      if (code) continue;
      const m = line.match(/^\s*(?:>\s?)*\s*[-*+]\s+\[([ xX])\](?:\s|$)/);
      if (m) { total++; if (m[1] !== " ") done++; }
    }
    return { done, total };
  }

  // one line as plain text, for one-line previews
  const plain = line => String(line || "")
    .replace(/^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/, "")
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/(\*\*|__|~~|`)/g, "")
    .trim();

  return { render, toggleTask, taskCount, plain, inline, extractTicks, restoreTick, reopen, withTicks };
})();
