// Text with {placeholders}: fields that mark them, and the window that writes
// an email from a template.

const PLACEHOLDER = /\{(?=[^{}\n]*[^{}\s])([^{}\n]{1,60})\}/g;
const phKey = s => s.trim().replace(/\s+/g, " ").toLowerCase();
// text as HTML, its placeholders marked
const phMarks = s => esc(s).replace(PLACEHOLDER, m => `<mark class="ph">${m}</mark>`);

// ---------- a text field that marks its placeholders ----------
// A textarea can't style part of its text, so a copy of the text sits right
// behind it, with a <mark> per placeholder. The two must wrap alike: app.css
// gives them the same font, padding and border.
const phHtml = (id, { line = false, hint = "" } = {}) => `<div class="ph-f ${line ? "line" : ""}"><div class="ph-back" aria-hidden="true"></div><textarea class="ph-ta" id="${id}" rows="1" spellcheck="true" placeholder="${esc(hint)}"></textarea></div>`;
// toks: the placeholders in the text, in order: { s, e, key, label, filled,
// manual }. A filled one keeps its place while the text around it or its own
// is edited.
//
// With boxes, clicking a placeholder empties it, to type in its place: its
// text becomes blanks as wide as it was, all selected, so the first key
// replaces them (open). While it's written in it is live, and base is what it
// said before. Leaving it settles it: the placeholder comes back if nothing
// was typed, else settled(key, base, text) is called.
// known(tok): texts to offer for it. next(): go to the next one, in another
// field. changed(): the text or the placeholders did.
const BLANK = " ";   // as wide as a digit, and no line breaks at it
function phField(ta, { boxes = false, known = () => [], settled = () => {}, next = () => {}, changed = () => {} } = {}) {
  const back = ta.previousElementSibling, line = ta.parentNode.classList.contains("line");
  let text = "", toks = [];
  const seen = new Map();   // text -> its toks, so undo and redo bring them back
  const focused = () => document.activeElement === ta;
  // the unfilled ones are found again on every edit, between the others
  const withRaw = kept => {
    const out = []; let at = 0;
    for (const t of [...kept, null]) {
      for (const m of text.slice(at, t ? t.s : text.length).matchAll(PLACEHOLDER))
        out.push({ s: at + m.index, e: at + m.index + m[0].length, key: phKey(m[1]), label: m[0] });
      if (t) { out.push(t); at = t.e; }
    }
    return out;
  };
  const paint = () => {
    let at = 0, html = "";
    toks.forEach((t, i) => {
      html += `${esc(text.slice(at, t.s))}<mark class="ph ${t.filled ? "filled" : ""} ${t.open ? "open" : ""}" data-i="${i}">${esc(text.slice(t.s, t.e))}</mark>`;
      at = t.e;
    });
    back.innerHTML = html + esc(text.slice(at)) + "​";   // so an empty last line has its height
    ta.classList.toggle("boxed", toks.some(t => t.open));
    changed();
  };
  const mark = i => $(`mark[data-i="${i}"]`, back);

  // change placeholders: fn(tok, its text) gives what changes ({ text, … }),
  // or undefined to leave it. The selection stays on the same text, or goes
  // where sel(toks) says. While the field has the focus, Ctrl+Z undoes it
  const rewrite = (fn, sel) => {
    const was = [ta.selectionStart, ta.selectionEnd], now = [...was];
    let v = "", at = 0, hit = false;
    const after = toks.map(t => {
      v += text.slice(at, t.s); at = t.e;
      const cur = text.slice(t.s, t.e), got = fn(t, cur), put = got?.text ?? cur;
      const { text: _, ...x } = { ...t, ...got, s: v.length, e: v.length + put.length };
      v += put;
      was.forEach((c, i) => {
        if (c >= t.e) now[i] = c + x.e - t.e;
        else if (c > t.s) now[i] = Math.min(x.s + c - t.s, x.e);
      });
      if (got) hit = true;
      return x;
    });
    if (!hit) return;
    v += text.slice(at);
    seen.set(text, toks); seen.set(v, after);
    const [a, b] = sel ? sel(after) : now;
    if (v !== text) {
      if (focused()) {
        // only from the first change to the last, so undo selects just that
        const i = toks.findIndex((t, n) => text.slice(t.s, t.e) !== v.slice(after[n].s, after[n].e));
        const j = toks.findLastIndex((t, n) => text.slice(t.s, t.e) !== v.slice(after[n].s, after[n].e));
        mdReplace(ta, toks[i].s, toks[j].e, v.slice(after[i].s, after[j].e), a, b);
      } else ta.value = v;
    }
    text = v; toks = after;
    paint();
  };
  const plain = { open: false, live: false, boxed: false, base: undefined };
  const settle = () => {
    const t = toks.find(x => x.open || x.live); if (!t) return;
    const v = t.live ? text.slice(t.s, t.e).trim() : "";
    closeMenu();
    rewrite(x => (x !== t ? undefined : v ? plain : { ...plain, text: t.label, filled: false, manual: false }));
    if (v) settled(t.key, t.base, v);
  };
  // texts to pick for a placeholder, under it; typing goes on meanwhile
  const offer = i => {
    const cur = toks[i].filled ? text.slice(toks[i].s, toks[i].e) : "", list = known(toks[i]).filter(v => v !== cur);
    if (!list.length) return;
    popMenu(mark(i), `<div class="due-chips ph-known">${list.map(v => `<button data-v="${esc(v)}">${esc(v)}</button>`).join("")}</div>`, d => {
      const t = toks[i]; if (!t || !d.v) return;
      rewrite((x, c) => (x !== t ? undefined : { ...plain, text: d.v, filled: true, manual: true, live: true, base: t.base ?? c }), n => [n[i].e, n[i].e]);
      settle();
    });
    $(".menu").onmousedown = e => e.preventDefault();   // the field keeps the focus
  };
  const open = (i, base) => {
    settle();
    ta.focus({ preventScroll: true });
    rewrite((x, c) => (x !== toks[i] ? undefined : { ...plain, text: BLANK.repeat(Math.max(4, x.label.length - 1)), open: true, boxed: true, filled: false, manual: false, base: base ?? c }),
      n => [n[i].s, n[i].e]);
    mark(i).scrollIntoView({ block: "nearest" });
    offer(i);
  };
  const raw = from => toks.findIndex((t, i) => i >= from && !t.filled && !t.open);

  ta.addEventListener("input", () => {
    if (line && ta.value.includes("\n")) {
      const at = ta.selectionStart;
      ta.value = ta.value.replace(/\n/g, " ");
      ta.setSelectionRange(at, at);
    }
    const v = ta.value;
    if (seen.has(v)) { text = v; toks = seen.get(v); paint(); return; }
    // what changed: between the start and the end both texts share
    const min = Math.min(text.length, v.length);
    let a = 0, b = 0;
    while (a < min && text[a] === v[a]) a++;
    while (b < min - a && text[text.length - 1 - b] === v[v.length - 1 - b]) b++;
    const end = text.length - b, by = v.length - text.length, put = v.slice(a, v.length - b);
    const kept = [];
    let took = false, emptied = null;
    for (const t of toks) {
      if (!t.filled && !t.open) continue;
      const grow = () => {
        took = true;
        const x = { ...t, e: t.e + by, open: false, filled: true, manual: true, live: true, base: t.base ?? text.slice(t.s, t.e) };
        if (x.e > x.s) kept.push(x);
        // all of it deleted: a box to type in again; deleting the box too
        // takes the placeholder out
        else if (boxes && !t.open) { kept.push(x); emptied = x; }
      };
      // what's typed right against it is part of it while it's being written,
      // else only letters are
      const joins = re => a === end && !took && (t.live || re.test(put));
      if (t.e <= a) { if (t.e === a && joins(/^[\p{L}\p{N}]/u)) grow(); else kept.push(t); }
      else if (t.s >= end) { if (t.s === end && joins(/[\p{L}\p{N}]$/u)) grow(); else kept.push({ ...t, s: t.s + by, e: t.e + by }); }
      else if (t.s <= a && t.e >= end) grow();
    }
    text = v; toks = withRaw(kept);
    closeMenu();
    paint();
    // once this key is done with
    if (emptied) setTimeout(() => { const i = toks.indexOf(emptied); if (i >= 0 && focused()) { toks[i] = { ...emptied, live: false }; open(i, emptied.base); } });
  });
  ta.addEventListener("keydown", e => {
    const i = toks.findIndex(t => t.open || (t.live && t.boxed));
    if (i >= 0 && !e.isComposing) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); settle(); return; }
      // done with this one: on to the next
      if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
        const empty = toks[i].open, n = raw(i + 1);
        // the last one left empty: out of the text, not round again
        if (empty && n < 0) { settle(); if (e.key === "Enter") e.preventDefault(); return; }
        e.preventDefault(); settle();
        if (n >= 0) open(n); else next();
        return;
      }
    }
    if (line && e.key === "Enter") e.preventDefault();
  });
  if (boxes) {
    const markAt = e => $$("mark", back).find(m => [...m.getClientRects()].some(r =>
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
    // which one is found when the button goes down: settling another can move it
    let down = -1;
    ta.addEventListener("mousedown", e => { const m = markAt(e); down = m ? +m.dataset.i : -1; });
    // a click on selected text drops the selection only after this
    ta.addEventListener("click", () => setTimeout(() => {
      const t = toks[down]; if (!t || t.open || !focused() || ta.selectionStart !== ta.selectionEnd) return;
      if (t.filled) offer(down); else open(down);
    }));
    ta.addEventListener("mousemove", e => { const m = markAt(e); ta.style.cursor = m && !m.classList.contains("filled") ? "pointer" : ""; });
    ta.addEventListener("blur", settle);
    // the caret left it
    const moved = () => {
      if (!ta.isConnected) { document.removeEventListener("selectionchange", moved); return; }
      const t = focused() && toks.find(x => x.open || x.live); if (!t || t.s === t.e) return;
      const a = ta.selectionStart, b = ta.selectionEnd;
      if (t.open ? a !== t.s || b !== t.e : a < t.s || b > t.e) settle();
    };
    document.addEventListener("selectionchange", moved);
  }
  return {
    get toks() { return toks; },
    set(v) { ta.value = text = v; seen.clear(); toks = withRaw([]); paint(); },
    // fn(tok): a text to fill it with, null for the placeholder itself,
    // undefined to leave it
    fill(fn) {
      rewrite(t => {
        const v = fn(t);
        return v === undefined ? undefined : v === null ? { text: t.label, filled: false, manual: false } : { text: v, filled: true, manual: false };
      });
    },
    // the same placeholder was written elsewhere: those still to fill in, and
    // those that said the same before, follow
    follow(key, base, v) {
      rewrite((t, cur) => (t.key === key && !t.open && !t.live && cur !== v && (!t.filled || cur === base) ? { text: v, filled: true, manual: true } : undefined));
    },
    // go to the first one to fill in (with this key); says if there is one
    openNext(key) {
      const i = key === undefined ? raw(0) : toks.findIndex(t => t.key === key && !t.filled && !t.open);
      if (i >= 0) open(i);
      return i >= 0;
    },
  };
}

// ---------- writing an email from a template ----------

// what a contact can fill in, by placeholder
function contactDetails(c) {
  const d = new Map();
  const know = (k, v) => { v = String(v ?? "").trim(); if (v) d.set(phKey(k), v); };
  know("first name", (c.name || "").trim().split(/\s+/)[0]);
  for (const [k, v] of Object.entries(c.fields || {})) know(k, v);
  know("name", c.name); know("email", c.email);
  return d;
}
const MAIL_KINDS = [["to", "To"], ["cc", "CC"], ["bcc", "BCC"]];

// pick a template for an email to these contacts and lists (ids). From an open
// task (ov, its panel) that closes first, and opens again afterwards
function templateMailMenu(ids, anchor, n, ov) {
  if (!emailApp()) { askEmailApp(); return; }
  const list = ws.mailTemplates.slice().sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
  popMenu(anchor, `<div class="menu-label">New email from template</div>${list.map(t => `<button data-t="${t.id}">${ICON.mail} ${esc(t.title)}</button>`).join("")}`, d => {
    const t = ws.mailTemplates.find(x => x.id === d.t); if (!t) return;
    const open = ov?.isConnected;
    if (open) ov._close?.();
    composeMail(t, { to: ids, after: open && n ? () => openHolder(holder(n.id)) : null });
  });
}

// Everything here is for this one email: the template stays as it is.
// to: who it goes to, in place of the template's own; after: once it's closed
function composeMail(t, { to = t.contacts, after = null } = {}) {
  const who = { to: to.filter(id => ctItem(id)), cc: [], bcc: [] };
  const o = modal(`<h3>New email from “${esc(t.title)}”</h3>
    <div class="mc-who">${MAIL_KINDS.map(([k, name]) => `<div class="mc-row tpl-atts ne-meta" data-kind="${k}"><span class="lbl">${name}</span><span class="tpl-chips"></span>
      <button class="ne-add" data-add="${k}" title="Choose contacts and lists for ${name}">${ICON.plusSm} contact or list</button></div>`).join("")}
      <div class="ne-panel" id="mcPanel" hidden>${contactPanelHtml()}</div></div>
    <label class="f">Subject${phHtml("mcSubject", { line: true })}</label>
    <label class="f">Text${phHtml("mcBody")}</label>
    <div class="mc-left" id="mcLeft"></div>
    <div class="foot"><button id="mcCopy">${ICON.copy} Copy text</button><div class="spacer"></div><button id="mcCancel">Cancel</button><button class="primary" id="mcOk">${ICON.mail} Open email</button></div>`, "wide");
  const close = () => { closeModal(); after?.(); };
  o._close = close;
  o._keep = true;   // a click beside it doesn't throw the email away
  const panel = $("#mcPanel", o), subject = $("#mcSubject", o), body = $("#mcBody", o);
  const peopleIn = ids => [...new Set(ids.map(ctItem).filter(Boolean).flatMap(it => (it.kind === "list" ? listMembers(it.x) : [it.x])))];

  // the placeholders: click one and type in its place
  let fields = [];
  const opts = {
    boxes: true,
    known: tok => {
      const all = peopleIn([...who.to, ...who.cc, ...who.bcc]).map(c => contactDetails(c).get(tok.key));
      return [...new Set(all)].filter(Boolean).slice(0, 8);
    },
    settled: (key, base, v) => fields.forEach(f => f.follow(key, base, v)),
    next: () => fields.some(f => f.openNext()),
    changed: () => left(),
  };
  const left = () => {
    const todo = new Map(fields.flatMap(f => f.toks).filter(x => !x.filled).map(x => [x.key, x.label]));
    $("#mcLeft", o).innerHTML = todo.size
      ? `<span class="muted">Still to fill in:</span> ${[...todo].map(([k, l]) => `<button class="ph" data-left="${esc(k)}">${esc(l)}</button>`).join("")}`
      : fields.some(f => f.toks.length) ? `<span class="muted">All filled in. The marked words can still be changed.</span>` : "";
  };
  fields = [phField(subject, opts), phField(body, opts)];
  fields[0].set(t.subject); fields[1].set(t.body);
  // the field keeps the focus, or leaving it would redraw these under the click
  $("#mcLeft", o).onmousedown = e => e.preventDefault();
  $("#mcLeft", o).onclick = e => {
    const k = e.target.closest("[data-left]")?.dataset.left; if (!k) return;
    fields.some(f => f.openNext(k));
  };

  // who it goes to. One person fills in {name} and the like, and changing
  // them changes it, except where something was chosen by hand
  let kind = "to";
  const people = {
    get contacts() { return who[kind]; },
    set contacts(v) { who[kind] = v; },
  };
  const drawWho = () => {
    for (const [k] of MAIL_KINDS) {
      $(`[data-kind="${k}"] .tpl-chips`, o).innerHTML = who[k].map(id => {
        const it = ctItem(id);
        return it ? `<span class="tpl-att mc-chip" role="button" tabindex="0" data-who="${id}" title="${esc(ctEmails(it).join(", "))} · click to move to To, CC or BCC">${it.kind === "list" ? ICON.users : ICON.user}${esc(ctLabel(it))}<button class="ghost icon" data-off="${id}" title="Take it off">${ICON.x}</button></span>` : "";
      }).join("");
    }
    const main = peopleIn(who.to.length ? who.to : [...who.cc, ...who.bcc]);
    const d = main.length === 1 ? contactDetails(main[0]) : new Map();
    for (const f of fields) f.fill(x => (x.manual ? undefined : d.get(x.key) ?? (x.filled ? null : undefined)));
  };
  const redraw = contactPanel(people, o, save, drawWho);   // save: it can add a new contact
  const moveMenu = chip => {
    const id = chip.dataset.who, from = chip.closest("[data-kind]").dataset.kind;
    popMenu(chip, `<div class="menu-label">${esc(ctLabel(ctItem(id)))}</div>
      ${MAIL_KINDS.filter(([k]) => k !== from).map(([k, name]) => `<button data-to="${k}">${ICON.mail} Move to ${name}</button>`).join("")}
      <hr><button data-to="" class="danger">${ICON.x} Take off</button>`, d => {
      who[from] = who[from].filter(x => x !== id);
      if (d.to && !who[d.to].includes(id)) who[d.to] = [...who[d.to], id];
      redraw();
    });
  };
  $(".mc-who", o).addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-who]")) { e.preventDefault(); moveMenu(e.target); $(".menu button").focus(); }
  });
  $(".mc-who", o).addEventListener("click", e => {
    const add = e.target.closest("[data-add]")?.dataset.add, off = e.target.closest("[data-off]");
    if (off) {
      const k = off.closest("[data-kind]").dataset.kind;
      who[k] = who[k].filter(id => id !== off.dataset.off);
      redraw();
    } else if (add) {
      panel.hidden = !panel.hidden && kind === add;
      kind = add;
      $(`[data-kind="${kind}"]`, o).after(panel);
      $$("[data-add]", o).forEach(b => b.classList.toggle("on", !panel.hidden && b.dataset.add === kind));
      redraw();
      if (!panel.hidden) $("input:not([style*='none'])", panel)?.focus();
    } else {
      const chip = e.target.closest("[data-who]");
      if (chip) moveMenu(chip);
    }
  });

  $("#mcCopy", o).onclick = () => copyText(body.value).then(() => toast("Text copied."));
  $("#mcCancel", o).onclick = close;
  $("#mcOk", o).onclick = () => {
    // nobody twice: To comes before CC, and CC before BCC
    const had = new Set(), rcpt = {};
    for (const [k] of MAIL_KINDS) {
      rcpt[k] = taskEmails({ contacts: who[k] }).filter(m => !had.has(m.toLowerCase()) && had.add(m.toLowerCase()));
    }
    if (openMail(rcpt, subject.value.trim(), body.value)) close();
  };
  body.focus({ preventScroll: true }); body.setSelectionRange(0, 0);
}
