// Task templates, and the view that lists them.
//
// ws.templates = [{ id, title, body, tags, links, contacts }], saved from a
// task and offered in a new one while it has no text. The title names it:
// saving another with the same title replaces it.
const tplByTitle = title => ws.templates.find(t => t.title.toLowerCase() === title.trim().toLowerCase());
function saveTemplate(n) {
  const title = (n.title || "").trim();
  if (!title) { toast("Give the task a title first: the template is named after it."); return; }
  const snapshot = JSON.stringify(ws), old = tplByTitle(title);
  const t = { id: old?.id || uid(), title, body: freshBody(n), tags: (n.tags || []).filter(x => x !== "done" && x !== WAITING),
    links: [...(n.links || [])], contacts: [...(n.contacts || [])] };
  if (old) ws.templates[ws.templates.indexOf(old)] = t; else ws.templates.push(t);
  save();
  offerUndo(`${old ? "Updated the template" : "Saved the template"} “${esc(title)}”. New tasks offer it.`, snapshot);
}
// fill a new task from a template, keeping what it already has (a title typed,
// the tag or due of the place it was added from). Links, contacts and tags
// deleted since the template was saved are left out.
function applyTemplate(n, t) {
  const add = (has, more) => [...new Set([...(has || []), ...(more || [])])];
  n.title = n.title.trim() || t.title;
  n.body = t.body;
  n.tags = add(n.tags, t.tags.filter(x => ws.tags.some(y => y.name === x)));
  n.links = add(n.links, t.links.filter(id => bookmark(id)));
  const people = add(n.contacts, t.contacts.filter(id => ctItem(id)));
  if (people.length) n.contacts = people;
  if (n.repeat) keepRound(n);
}

// ---------- the Templates view ----------

function renderTemplates(main) {
  const list = ws.templates.slice().sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
  const att = (icon, text) => `<span class="tpl-att">${icon}${esc(text)}</span>`;
  const card = t => {
    const links = t.links.map(bookmark).filter(Boolean).map(x => att(ICON.link, x.b.title || hostOf(x.b.url)));
    const people = t.contacts.map(ctItem).filter(Boolean).map(it => att(it.kind === "list" ? ICON.users : ICON.user, ctLabel(it)));
    return `<div class="tpl-card" data-tpl="${t.id}" title="Click to edit">
      <div class="title">${esc(t.title)}</div>
      ${t.body.trim() ? `<div class="body md">${MD.render(t.body)}</div>` : ""}
      ${t.tags.length || links.length || people.length ? `<div class="meta">${tagPills(t)}${links.join("")}${people.join("")}</div>` : ""}
      <div class="tpl-acts"><button class="primary" data-tact="use">${ICON.plusSm} New task</button>
        <button data-tact="edit">${ICON.edit} Edit</button><span class="spacer"></span>
        <button class="ghost icon" data-tact="delete" title="Delete template">${ICON.x}</button></div>
    </div>`;
  };
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap">
      ${vbar(`<span class="focus-sum"><b>${list.length}</b> template${list.length === 1 ? "" : "s"}</span>
        <button class="ghost vbar-add" data-tact="new">${ICON.plusSm} New template</button>`)}
      ${list.length ? `<div class="tpl-grid">${list.map(card).join("")}</div>`
        : `<div class="tpl-empty"><b>No templates yet.</b><div class="muted">Make one here, or choose Save as template in any task's menu. It keeps the title, text, subtasks, tags, links and contacts.</div></div>`}
    </div>`;
  });
}
$("#main").addEventListener("click", e => {
  if (ui.view !== "templates" || e.target.closest("a")) return;
  const t = ws.templates.find(x => x.id === e.target.closest("[data-tpl]")?.dataset.tpl);
  const btn = e.target.closest("[data-tact]");
  switch (btn?.dataset.tact || (t && "edit")) {
    case "new": editTemplate(null); break;
    case "use": taskFromTemplate(t, btn); break;
    case "edit": editTemplate(t); break;
    case "delete": {
      const snapshot = JSON.stringify(ws);
      ws.templates = ws.templates.filter(x => x !== t);
      save(); render();
      offerUndo(`Deleted the template “${esc(t.title)}”.`, snapshot);
      break;
    }
  }
});

// a new task from a template; asks which board when there are several
function taskFromTemplate(t, anchor) {
  const boards = ws.boards.filter(b => !asleep(b));
  const make = b => {
    const x = { title: "", body: "", tags: [], links: [] };
    applyTemplate(x, t);
    newNote(b, null, x);
  };
  if (!boards.length) { toast("Make a board on the Board view first."); return; }
  if (boards.length === 1) { make(boards[0]); return; }
  popMenu(anchor, `<div class="menu-label">New task on</div>${boards.map(b =>
    `<button data-board="${b.id}"><span class="gdot" style="background:${b.color}"></span>${esc(b.name)}</button>`).join("")}`,
    d => { const b = boardById(d.board); if (b) make(b); });
}

// add (t = null) or edit a template: its text as in a task, title first
function editTemplate(t) {
  // links and contacts added here are new to the board too: cancelling puts all back
  const snapshot = JSON.stringify(ws);
  const x = t ? JSON.parse(JSON.stringify(t)) : { id: uid(), title: "", body: "", tags: [], links: [], contacts: [] };
  const o = modal(`<h3>${t ? "Edit template" : "New template"}</h3>
    <div class="md-bar" id="tBar">${MD_BAR.map(k => k ? `<button type="button" data-md="${k.k}" title="${k.t}">${k.i}</button>` : `<span class="sep"></span>`).join("")}</div>
    <textarea class="ne-src tpl-src" id="tSrc" placeholder="# Title" spellcheck="true"></textarea>
    <div class="section-f"><span class="lbl">Tags</span><div class="tag-pick" id="tTags"></div></div>
    <div class="section-f"><span class="lbl">Links, files and contacts</span><div class="tpl-atts ne-meta"><span id="tAtt"></span>
      <button class="ne-add" data-open="links">${ICON.plusSm} link or file</button><button class="ne-add" data-open="contacts">${ICON.plusSm} contact</button></div></div>
    <div class="ne-panel" data-panel="links" hidden>${linkPanelHtml()}
      <label class="tpl-home">New links and files are kept in the Links of <select id="tBoard">${boardOptions(newTaskBoard()?.id)}</select></label>
    </div>
    <div class="ne-panel" data-panel="contacts" hidden>${contactPanelHtml()}</div>
    <div id="tErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="tCancel">Cancel</button><button class="primary" id="tOk">${t ? "Save" : "Add template"}</button></div>`, "wide");
  const src = $("#tSrc", o);
  src.value = noteSource(x);
  src.focus(); src.setSelectionRange(src.value.length, src.value.length);
  $("#tBar", o).addEventListener("mousedown", e => e.preventDefault());
  $("#tBar", o).addEventListener("click", e => { const k = e.target.closest("[data-md]")?.dataset.md; if (k) { src.focus(); mdFormat(src, k); } });
  const paintTags = () => {
    $("#tTags", o).innerHTML = ws.tags.filter(g => g.name !== "done" && g.name !== WAITING)
      .map(g => `<button class="pill ${x.tags.includes(g.name) ? "on" : ""}" data-tag="${esc(g.name)}" style="--tc:${g.color}">${esc(g.name)}${x.tags.includes(g.name) ? tagX() : ""}</button>`).join("");
  };
  const paintAtts = () => {
    const chip = (key, id, icon, text) => `<span class="tpl-att">${icon}${esc(text)}<button class="ghost icon" data-off="${key}" data-id="${id}" title="Take it off">${ICON.x}</button></span>`;
    const html = x.links.map(id => { const l = bookmark(id); return l ? chip("links", id, ICON.link, l.b.title || hostOf(l.b.url)) : ""; }).join("")
      + x.contacts.map(id => { const it = ctItem(id); return it ? chip("contacts", id, it.kind === "list" ? ICON.users : ICON.user, ctLabel(it)) : ""; }).join("");
    $("#tAtt", o).innerHTML = html;
  };
  paintTags(); paintAtts();
  $("#tTags", o).onclick = e => {
    const g = e.target.closest("[data-tag]")?.dataset.tag; if (!g) return;
    x.tags = x.tags.includes(g) ? x.tags.filter(y => y !== g) : [...x.tags, g];
    paintTags();
  };
  $("#tAtt", o).onclick = e => {
    const b = e.target.closest("[data-off]"); if (!b) return;
    x[b.dataset.off] = x[b.dataset.off].filter(id => id !== b.dataset.id);
    paintAtts(); drawLinks(); drawContacts();
  };
  // the panels a task has, one open at a time. No board once this is closed
  // (a file dialog can still be open then)
  const drawLinks = linkPanel(x, o, paintAtts, () => (o.isConnected ? boardById($("#tBoard", o).value) : null));
  const drawContacts = contactPanel(x, o, () => {}, paintAtts);
  $("#tBoard", o).onchange = drawLinks;
  const showPanel = name => {
    $$(".ne-panel", o).forEach(p => { p.hidden = p.dataset.panel !== name || !p.hidden; });
    $$("[data-open]", o).forEach(b => b.classList.toggle("on", !$(`.ne-panel[data-panel="${b.dataset.open}"]`, o).hidden));
    $(".ne-panel:not([hidden]) input:not([style*='none'])", o)?.focus();
  };
  $$("[data-open]", o).forEach(b => { b.onclick = () => showPanel(b.dataset.open); });
  o._close = () => { closeModal(); ws = JSON.parse(snapshot); render(); };
  $("#tCancel", o).onclick = () => o._close();
  $("#tOk", o).onclick = () => {
    const { title, body } = parseSource(src.value);
    const same = title && tplByTitle(title);
    const err = !title ? "Give it a title on the first line." : same && same.id !== x.id ? `There is already a template called “${title}”.` : "";
    if (err) { $("#tErr", o).textContent = err; src.focus(); return; }
    Object.assign(x, { title, body: MD.reopen(body, []) });
    if (t) ws.templates = ws.templates.map(y => (y.id === x.id ? x : y)); else ws.templates.push(x);
    closeModal(); save(); render();
  };
}
