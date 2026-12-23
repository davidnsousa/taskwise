// Task and email templates, and the view that lists them.
//
// ws.templates = [{ id, title, body, tags, links, contacts }], saved from a
// task and offered in a new one while it has no text. The title names it:
// saving another with the same title replaces it.
// ws.mailTemplates = [{ id, title, subject, body, contacts }]: emails to start
// from. The title is only their name here; contacts are who they go to, if
// always the same people. {placeholders} in the subject and text are filled in
// when it's used (compose.js).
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
  const byTitle = l => l.slice().sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
  const list = byTitle(ws.templates), mails = byTitle(ws.mailTemplates);
  const att = (icon, text) => `<span class="tpl-att">${icon}${esc(text)}</span>`;
  const peopleOf = t => t.contacts.map(ctItem).filter(Boolean).map(it => att(it.kind === "list" ? ICON.users : ICON.user, ctLabel(it)));
  const card = t => {
    const links = t.links.map(bookmark).filter(Boolean).map(x => att(ICON.link, x.b.title || hostOf(x.b.url)));
    const people = peopleOf(t);
    return `<div class="tpl-card" data-tpl="${t.id}" tabindex="0" title="Click to open">
      <div class="title">${esc(t.title)}</div>
      ${t.body.trim() ? `<div class="body md">${MD.render(t.body)}</div>` : ""}
      ${t.tags.length || links.length || people.length ? `<div class="meta">${tagPills(t)}${links.join("")}${people.join("")}</div>` : ""}
      <div class="tpl-acts"><button class="primary" data-tact="use">${ICON.plusSm} New task</button><span class="spacer"></span>
        <button class="ghost icon" data-tact="delete" title="Delete template">${ICON.x}</button></div>
    </div>`;
  };
  const mailCard = t => {
    const people = peopleOf(t);
    return `<div class="tpl-card" data-mtpl="${t.id}" tabindex="0" title="Click to open">
      <div class="title">${esc(t.title)}</div>
      ${t.subject ? `<div class="tpl-subject"><span class="muted">Subject</span> ${phMarks(t.subject)}</div>` : ""}
      ${t.body.trim() ? `<div class="body tpl-mail">${phMarks(t.body)}</div>` : ""}
      ${people.length ? `<div class="meta">${people.join("")}</div>` : ""}
      <div class="tpl-acts"><button class="primary" data-tact="mail-use">${ICON.mail} New email</button><span class="spacer"></span>
        ${t.body.trim() ? `<button class="ghost icon" data-tact="mail-copy" title="Copy the text as it is here">${ICON.copy}</button>` : ""}
        <button class="ghost icon" data-tact="mail-delete" title="Delete template">${ICON.x}</button></div>
    </div>`;
  };
  const block = (icon, name, act, cards, none) => `<section class="tpl-block">
      <div class="ct-head">${icon}<h2>${name}</h2><span class="n">${cards.length}</span><span class="spacer"></span>
        <button class="ghost" data-tact="${act}">${ICON.plusSm} New ${name === "Tasks" ? "task" : "email"} template</button></div>
      ${cards.length ? `<div class="tpl-grid">${cards.join("")}</div>` : `<div class="tpl-empty">${none}</div>`}
    </section>`;
  keepScroll(main, () => {
    const blocks = [[list, block(ICON.check, "Tasks", "new", list.map(card), `<b>No task templates yet.</b><div class="muted">Make one here, or choose Save as template in any task's menu. It keeps the title, text, subtasks, tags, links and contacts.</div>`)],
      [mails, block(ICON.mail, "Emails", "mail-new", mails.map(mailCard), `<b>No email templates yet.</b><div class="muted">Write an email you send often once, then start new ones from it. It keeps the subject, the text and who it goes to.</div>`)]];
    main.innerHTML = `<div class="vwrap tplv">${fullFirst(blocks, b => b[0].length).map(b => b[1]).join("")}</div>`;
  });
}
$("#main").addEventListener("click", e => {
  if (ui.view !== "templates" || e.target.closest("a")) return;
  const t = ws.templates.find(x => x.id === e.target.closest("[data-tpl]")?.dataset.tpl);
  const m = ws.mailTemplates.find(x => x.id === e.target.closest("[data-mtpl]")?.dataset.mtpl);
  const btn = e.target.closest("[data-tact]");
  switch (btn?.dataset.tact || (t && "show") || (m && "mail-show")) {
    case "show": showTemplate(t); break;
    case "mail-show": showMailTemplate(m); break;
    case "mail-new": editMailTemplate(null); break;
    case "mail-use": emailApp() ? composeMail(m) : askEmailApp(); break;
    case "mail-edit": editMailTemplate(m); break;
    case "mail-copy": copyText(m.body).then(() => toast("Text copied.")); break;
    case "mail-delete": deleteTemplate(m, true); break;
    case "new": editTemplate(null); break;
    case "use": taskFromTemplate(t, btn); break;
    case "edit": editTemplate(t); break;
    case "delete": deleteTemplate(t, false); break;
  }
});

function deleteTemplate(t, mail) {
  const snapshot = JSON.stringify(ws);
  if (mail) ws.mailTemplates = ws.mailTemplates.filter(x => x !== t);
  else ws.templates = ws.templates.filter(x => x !== t);
  save(); render();
  offerUndo(`Deleted the template “${esc(t.title)}”.`, snapshot);
}

// a template opened to read, with Edit for its editor (readModal in app.js)
const tplAtt = (icon, text) => `<span class="tpl-att">${icon}${esc(text)}</span>`;
const tplPeople = t => (t.contacts || []).map(ctItem).filter(Boolean).map(it => tplAtt(it.kind === "list" ? ICON.users : ICON.user, ctLabel(it)));
function showTemplate(t) {
  const links = (t.links || []).map(bookmark).filter(Boolean).map(x => tplAtt(ICON.link, x.b.title || hostOf(x.b.url)));
  const people = tplPeople(t);
  readModal(`<div class="ne-where">${ICON.copy} Task template</div>
    <div class="ne-view md"><h1 class="nv-title">${esc(t.title)}</h1>${t.body.trim() ? MD.render(t.body) : `<p class="muted">No text.</p>`}</div>
    ${t.tags.length || links.length || people.length ? `<div class="nv-meta tpl-meta">${tagPills(t)}${links.join("")}${people.join("")}</div>` : ""}`, {
    edit: () => editTemplate(t),
    ai: { kind: "template", id: t.id, label: t.title },
    acts: [
      { label: "Delete", cls: "danger", run: () => { closeModal(); deleteTemplate(t, false); } },
      { label: `${ICON.plusSm} New task`, title: "A new task from this template", run: b => { closeModal(); taskFromTemplate(t, $(`[data-tpl="${t.id}"] [data-tact="use"]`) || b); } },
    ],
  });
}
function showMailTemplate(t) {
  const people = tplPeople(t);
  readModal(`<div class="ne-where">${ICON.mail} Email template</div>
    <div class="ne-view"><h1 class="nv-title">${esc(t.title)}</h1>
      ${t.subject ? `<div class="tpl-subject"><span class="muted">Subject</span> ${phMarks(t.subject)}</div>` : ""}
      ${t.body.trim() ? `<div class="tpl-mail">${phMarks(t.body)}</div>` : `<p class="muted">No text.</p>`}</div>
    ${people.length ? `<div class="nv-meta tpl-meta"><span class="muted">Goes to</span>${people.join("")}</div>` : ""}`, {
    edit: () => editMailTemplate(t),
    ai: { kind: "mail", id: t.id, label: t.title },
    acts: [
      { label: "Delete", cls: "danger", run: () => { closeModal(); deleteTemplate(t, true); } },
      ...(t.body.trim() ? [{ label: `${ICON.copy} Copy text`, title: "Copy the text as it is here", run: () => copyText(t.body).then(() => toast("Text copied.")) }] : []),
      { label: `${ICON.mail} New email`, run: () => { closeModal(); emailApp() ? composeMail(t) : askEmailApp(); } },
    ],
  });
}

// a card opens to be read, from the keyboard too
$("#main").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches(".tpl-card")) { e.preventDefault(); e.target.click(); }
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

// add (t = null) or edit an email template
function editMailTemplate(t) {
  // contacts added here are new to the address book too: cancelling puts all back
  const snapshot = JSON.stringify(ws);
  const x = t ? JSON.parse(JSON.stringify(t)) : { id: uid(), title: "", subject: "", body: "", contacts: [] };
  const o = modal(`<h3>${t ? "Edit email template" : "New email template"}</h3>
    <label class="f">Template name<input type="text" id="mName" placeholder="what to call it here"></label>
    <label class="f">Subject${phHtml("mSubject", { line: true })}</label>
    <label class="f">Text${phHtml("mBody", { hint: "Hello {first name}, …" })}</label>
    <div class="muted">In the subject and text, <code>{name}</code>, <code>{first name}</code>, <code>{email}</code> or a contact's field, like <code>{company}</code>, is filled in from the contact it goes to. Anything else in braces, like <code>{invoice number}</code>, is for you to fill in when you use the template.</div>
    <div class="section-f"><span class="lbl">Goes to <span class="hint">(optional)</span></span><div class="tpl-atts ne-meta"><span id="mAtt" class="tpl-chips"></span>
      <button class="ne-add" id="mPeople">${ICON.plusSm} contact</button></div></div>
    <div class="ne-panel" id="mPanel" hidden>${contactPanelHtml()}</div>
    <div id="mErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="mCancel">Cancel</button><button class="primary" id="mOk">${t ? "Save" : "Add template"}</button></div>`, "wide");
  const name = $("#mName", o), panel = $("#mPanel", o);
  name.value = x.title;
  phField($("#mSubject", o)).set(x.subject); phField($("#mBody", o)).set(x.body);
  (t ? $("#mBody", o) : name).focus();
  const paintAtts = () => {
    $("#mAtt", o).innerHTML = x.contacts.map(id => {
      const it = ctItem(id);
      return it ? `<span class="tpl-att">${it.kind === "list" ? ICON.users : ICON.user}${esc(ctLabel(it))}<button class="ghost icon" data-off="${id}" title="Take it off">${ICON.x}</button></span>` : "";
    }).join("");
  };
  const drawContacts = contactPanel(x, o, () => {}, paintAtts);
  $("#mAtt", o).onclick = e => {
    const id = e.target.closest("[data-off]")?.dataset.off; if (!id) return;
    x.contacts = x.contacts.filter(y => y !== id);
    drawContacts();
  };
  $("#mPeople", o).onclick = e => {
    panel.hidden = !panel.hidden;
    e.currentTarget.classList.toggle("on", !panel.hidden);
    if (!panel.hidden) $("input:not([style*='none'])", panel)?.focus();
  };
  o._close = () => { closeModal(); ws = JSON.parse(snapshot); render(); };
  $("#mCancel", o).onclick = () => o._close();
  $("#mOk", o).onclick = () => {
    const subject = $("#mSubject", o).value.trim(), body = $("#mBody", o).value.trimEnd();
    const title = name.value.trim() || subject;   // the subject will do as a name
    const same = ws.mailTemplates.find(y => y.id !== x.id && y.title.toLowerCase() === title.toLowerCase());
    const err = !title ? "Give it a name or a subject." : same ? `There is already an email template called “${title}”.` : "";
    if (err) { $("#mErr", o).textContent = err; name.focus(); return; }
    Object.assign(x, { title, subject, body });
    if (t) ws.mailTemplates = ws.mailTemplates.map(y => (y.id === x.id ? x : y)); else ws.mailTemplates.push(x);
    closeModal(); save(); render();
  };
}
