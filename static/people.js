// Reading contacts from pasted or selected text: the contacts' paste box
// (contacts.js) and the text taskwise --add brings (add.js).
"use strict";

// Reads rows copied from a spreadsheet (tabs), a CSV (commas or semicolons,
// quotes respected), "|" tables, one address per line, or an email's To line
// ("Ada <ada@x.com>; alan@y.org"). A header row with name / email columns
// (also first + last name, in English or Portuguese) says which column is
// which; without one, each row's email is found and the name taken from the
// cells beside it. Returns { rows: [{ name, email }], skipped, sep }.
const EMAIL_RE = /[^\s<>"'();,:|]+@[^\s<>"'();,:|]+\.[^\s<>"'();,:|]{2,}/;
function splitCells(line, d) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"' && !cur.trim()) { q = true; cur = ""; }
    else if (ch === d) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}
// "Ada Lovelace <ada@x.com>" / "ada@x.com (Ada)" / "ada@x.com"
function nameAndEmail(s) {
  const m = s.match(EMAIL_RE); if (!m) return null;
  const email = m[0].replace(/^mailto:/i, "");
  const name = s.replace(m[0], "").replace(/[<>()"]/g, " ").replace(/\s+/g, " ").trim();
  return { name, email };
}
const looksLikeName = s => s.length <= 60 && /^[\p{L}][\p{L}\p{M}'’ .-]*$/u.test(s);
function parseContacts(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n").map(s => s.trimEnd()).filter(s => s.trim());
  if (!lines.length) return { rows: [], skipped: 0, sep: "" };
  // the column separator: tabs win (a spreadsheet); otherwise the one found
  // the same number of times on most lines
  let sep = "";
  if (lines.some(s => s.includes("\t"))) sep = "\t";
  else for (const d of [";", ",", "|"]) {
    const counts = lines.map(s => splitCells(s, d).length - 1);
    const n = counts.filter(c => c > 0).length;
    if (n && n >= Math.ceil(lines.length / 2) && (lines.length === 1 || new Set(counts.filter(c => c > 0)).size === 1)) { sep = d; break; }
  }
  const SEP_NAMES = { "\t": "tabs", ";": "semicolons", ",": "commas", "|": "vertical bars", "": "one per line" };
  // one line of several addresses (an email's To line): every piece is a contact
  if (lines.length === 1 && (lines[0].match(new RegExp(EMAIL_RE.source, "g")) || []).length > 1) {
    const d = sep && sep !== "\t" ? sep : /;/.test(lines[0]) ? ";" : ",";
    const parts = splitCells(lines[0], d).filter(Boolean);
    const rows = parts.map(nameAndEmail).filter(Boolean);
    return { rows: dedupe(rows), skipped: parts.length - rows.length, sep: SEP_NAMES[d] + ", one line" };
  }
  const table = lines.map(s => sep ? splitCells(s, sep) : [s.trim()]);
  // a header row: the first row has no email but rows under it do (or it
  // names an email column). Its name, email and note columns are used; every
  // other named column is kept as an extra field on the contact.
  let cols = null;
  const head = table[0];
  const headLike = !head.some(c => EMAIL_RE.test(c)) && head.some(c => c.trim())
    && (head.some(c => /e-?mail|correio/i.test(c)) || (sep && table.slice(1).some(r => r.some(c => EMAIL_RE.test(c)))));
  if (headLike && table.length > 1) {
    const find = (re, not = []) => head.findIndex((c, i) => !not.includes(i) && re.test(c.trim()));
    let email = find(/e-?mail|correio/i);
    if (email < 0) {
      // no column called email: the one holding the most addresses
      const hits = head.map((_, i) => table.slice(1).filter(r => EMAIL_RE.test(r[i] || "")).length);
      email = hits.indexOf(Math.max(...hits));
    }
    const last = find(/last|surname|family|apelido|sobrenome/i, [email]);
    const first = find(/first|given|primeiro/i, [email, last]);
    let name = find(/name|nome/i, [email, last, first]);
    // no name column at all: the first other column of short name-like text
    if (name < 0 && first < 0) name = head.findIndex((_, i) => i !== email && i !== last
      && table.slice(1).some(r => r[i] && looksLikeName(r[i])));
    const note = find(/^(notes?|notas?|obs|observa|comment|coment)/i, [email, last, first, name]);
    const used = [email, last, first, name, note];
    const extra = head.map((h, i) => ({ i, label: h.replace(/\s+/g, " ").trim() })).filter(x => x.label && !used.includes(x.i));
    cols = { email, name: first >= 0 ? first : name, last, note, extra };
    table.shift();
  }
  const rows = []; let skipped = 0;
  for (const cells of table) {
    let r = null;
    if (cols) {
      const em = (cells[cols.email] || "").match(EMAIL_RE)?.[0] || cells.map(c => c.match(EMAIL_RE)?.[0]).find(Boolean);
      if (em) {
        r = { email: em, name: [cols.name >= 0 ? cells[cols.name] : "", cols.last >= 0 ? cells[cols.last] : ""].filter(Boolean).join(" ").trim() };
        if (cols.note >= 0 && cells[cols.note]) r.note = cells[cols.note].trim();
        const f = {};
        for (const x of cols.extra) if ((cells[x.i] || "").trim()) f[x.label] = cells[x.i].trim();
        if (Object.keys(f).length) r.fields = f;
      }
    } else {
      const ei = cells.findIndex(c => EMAIL_RE.test(c));
      if (ei >= 0) {
        r = nameAndEmail(cells[ei]);
        if (!r.name) {
          // the name: the first name-like cell, or the first two when they are
          // single words (first and last name in their own columns)
          const names = cells.filter((c, i) => i !== ei && c && looksLikeName(c));
          r.name = names.length >= 2 && !/\s/.test(names[0]) && !/\s/.test(names[1]) ? `${names[0]} ${names[1]}` : names[0] || "";
        }
      }
    }
    if (r) rows.push({ ...r, name: r.name.replace(/\s+/g, " ").trim(), email: r.email.trim() }); else skipped++;
  }
  // what the header said each column is, for the preview
  const columns = cols ? head.map((h, i) => ({ label: h.trim() || `column ${i + 1}`,
    use: i === cols.email ? "email" : i === cols.name || i === cols.last ? "name" : i === cols.note ? "note" : cols.extra.some(x => x.i === i) ? "field" : "" })) : null;
  return { rows: dedupe(rows), skipped, sep: SEP_NAMES[sep] + (cols ? ", with a header row" : ""), columns };
}
// the same address twice: keep the first, with a name if either had one.
// "Lovelace, Ada" (address books) reads "Ada Lovelace"
function dedupe(rows) {
  const by = new Map();
  for (const r of rows) {
    const m = r.name.match(/^([^,]+),\s*([^,]+)$/);
    if (m) r.name = `${m[2].trim()} ${m[1].trim()}`;
    const k = r.email.toLowerCase(), had = by.get(k);
    if (!had) by.set(k, { ...r });
    else {
      if (!had.name && r.name) had.name = r.name;
      if (!had.note && r.note) had.note = r.note;
      if (r.fields) had.fields = { ...r.fields, ...(had.fields || {}) };
    }
  }
  return [...by.values()];
}
