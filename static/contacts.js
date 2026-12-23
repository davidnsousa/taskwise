// contacts: one address book shared by every board. ws.contacts holds people
// ({ id, name, email, note }), ws.contactLists named groups of them
// ({ id, name, members: [contactId] }; a contact can be in several lists).
// A task's n.contacts holds ids of contacts and of lists.
//
// Loaded before app.js: only declarations and event listeners here, so the
// globals they use (ws, settings, ICON, popMenu, modal, …) exist by the time
// anything runs.
"use strict";

const contactById = id => ws.contacts.find(c => c.id === id);
const contactListById = id => ws.contactLists.find(l => l.id === id);
// a contact or a list, by id
function ctItem(id) {
  const c = contactById(id); if (c) return { kind: "contact", x: c };
  const l = contactListById(id); return l ? { kind: "list", x: l } : null;
}
const listMembers = l => (l.members || []).map(contactById).filter(Boolean);
const ctName = c => c.name || c.email || "(no name)";
// each list has its own colour: the one picked for it, else one from its id
function listColor(l) {
  if (!l) return "var(--people)";
  if (l.color) return l.color;
  let h = 0; for (const ch of String(l.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
// a new list gets a colour no other list has yet, while there are some left
const freeListColor = () => PALETTE.find(c => !ws.contactLists.some(l => listColor(l) === c)) || PALETTE[ws.contactLists.length % PALETTE.length];
const listIcon = l => `<span class="lc-ic" style="color:${listColor(l)}">${ICON.users}</span>`;
const ctLabel = it => it.kind === "list" ? it.x.name || "(unnamed list)" : ctName(it.x);
const ctEmails = it => (it.kind === "list" ? listMembers(it.x).map(c => c.email) : [it.x.email]).filter(Boolean);
const tasksWithContact = id => ws.notes.filter(n => (n.contacts || []).includes(id));
// every address a task's contacts and lists add up to, once each
const taskEmails = n => [...new Set((n.contacts || []).map(ctItem).filter(Boolean).flatMap(ctEmails))];
const validEmail = s => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s);
// searchable text for a task's contacts
// the extra fields' names used across contacts (for suggestions), and a
// contact's fields as "Name: value" text
const fieldNames = () => [...new Set(ws.contacts.flatMap(c => Object.keys(c.fields || {})))].sort((a, b) => a.localeCompare(b));
const fieldText = c => Object.entries(c.fields || {}).map(([k, v]) => `${k}: ${v}`).join(" · ");
const contactText = n => (n.contacts || []).map(ctItem).filter(Boolean).map(it => `${ctLabel(it)} ${ctEmails(it).join(" ")}`).join(" ");

// ---------- sending email ----------
// Settings › Email picks the app (nothing until you pick one). Each app has
// a link for To, CC and BCC, which you can edit there; your edits are kept in
// settings.emailLinks[app][kind]. In a link:
//   {addresses}  the addresses, comma separated
//   {subject}    the subject (the task's title)
//   {mailto}     a whole mailto: address with them in the right field,
//                encoded to sit inside another link
//   {body}       the text, when an email template has one. A link without it
//                (or {mailto}) gets the text added at its end, as body=
const OUTLOOK = "https://outlook.cloud.microsoft/mail/deeplink/compose";
const GMAIL = "https://mail.google.com/mail/?view=cm&fs=1";
const EMAIL_APPS = [
  { id: "", name: "Not set" },
  { id: "outlook", name: "Outlook (web)", links: {
    // the compose deeplink only reads "to"; CC and BCC ride in a mailto: address
    to: `${OUTLOOK}?to={addresses}&subject={subject}`,
    cc: `${OUTLOOK}?mailtouri={mailto}`,
    bcc: `${OUTLOOK}?mailtouri={mailto}` } },
  { id: "gmail", name: "Gmail (web)", links: {
    to: `${GMAIL}&to={addresses}&su={subject}`,
    cc: `${GMAIL}&cc={addresses}&su={subject}`,
    bcc: `${GMAIL}&bcc={addresses}&su={subject}` } },
  { id: "mailto", name: "Default mail app", links: {
    to: "mailto:{addresses}?subject={subject}",
    cc: "mailto:?cc={addresses}&subject={subject}",
    bcc: "mailto:?bcc={addresses}&subject={subject}" } },
];
const emailApp = () => EMAIL_APPS.find(a => a.id && a.id === settings.emailApp) || null;
const emailLink = (app, kind) => settings.emailLinks?.[app.id]?.[kind] || app.links[kind];
// rcpt: { to, cc, bcc }, each a list of addresses
function composeUrl(rcpt, subject = "", body = "") {
  const app = emailApp(); if (!app) return null;
  // keep @ and , readable; everything else encoded
  const enc = s => encodeURIComponent(s).replace(/%40/g, "@").replace(/%2C/g, ",");
  const list = k => (rcpt[k] || []).map(enc).join(",");
  const text = encodeURIComponent(body.replace(/\r?\n/g, "\r\n"));
  const copies = ["cc", "bcc"].filter(list);
  const mailto = `mailto:${list("to")}?${copies.map(k => `${k}=${list(k)}&`).join("")}subject=${enc(subject)}${text && `&body=${text}`}`;
  // one kind has its own link. Several go in a link that takes a whole
  // mailto:, if the app has one, else the copies are added to the To link
  const only = !copies.length ? "to" : copies.length === 1 && !list("to") ? copies[0] : null;
  const whole = only ? null : ["to", ...copies].map(k => emailLink(app, k)).find(l => l.includes("{mailto}"));
  let link = whole || emailLink(app, only || "to");
  const add = s => { link += (link.includes("?") ? "&" : "?") + s; };
  if (!only && !whole) copies.forEach(k => add(`${k}={${k}}`));
  if (text && !/\{(body|mailto)\}/.test(link)) add("body={body}");
  const vals = { addresses: list(only || "to"), cc: list("cc"), bcc: list("bcc"), subject: enc(subject), body: text, mailto: encodeURIComponent(mailto) };
  return link.replace(/\{(addresses|cc|bcc|subject|mailto|body)\}/g, (m, k) => vals[k]);
}
function askEmailApp() {
  const t = toast(`Choose how to send email in Settings first. <button>Settings</button>`, 8000);
  $("button", t).onclick = () => { t.classList.remove("show"); openSettings(); };
}
// mail apps refuse very long links: past this the text is copied instead
const MAX_COMPOSE_URL = 6000;
// open a new message in the app picked in Settings; false if there is none
function openMail(rcpt, subject = "", body = "") {
  let url = composeUrl(rcpt, subject, body);
  if (!url) { askEmailApp(); return false; }
  const tooLong = !!body && url.length > MAX_COMPOSE_URL;
  if (tooLong) url = composeUrl(rcpt, subject);
  if (/^mailto:/i.test(url)) location.href = url;
  else window.open(url, "_blank", "noopener,noreferrer");
  if (tooLong) { copyText(body).then(() => toast("The text is too long to fill in by itself, so it was copied: paste it into the email.", 8000)); return true; }
  // a web app may leave CC or BCC empty: have the addresses ready to paste.
  // Not with both: BCC addresses could end up pasted in CC
  const copies = ["cc", "bcc"].filter(k => rcpt[k]?.length);
  if (copies.length && !/^mailto:/i.test(url)) {
    if (copies.length === 2) { toast("Check that CC and BCC are filled in: some web apps leave them empty.", 8000); return true; }
    const emails = rcpt[copies[0]];
    copyText(emails.join(", ")).then(() => toast(`Also copied ${emails.length === 1 ? "the address" : `the ${emails.length} addresses`} — paste ${emails.length === 1 ? "it" : "them"} into ${copies[0].toUpperCase()} if the field is empty.`, 8000));
  }
  return true;
}
// as: "to", "cc" or "bcc"
function emailTo(emails, as = "to", subject = "") {
  if (!emails.length) { toast("No email address there yet."); return; }
  openMail({ [as]: emails }, subject);
}

// ---------- chips on tasks ----------
function contactChipList(n) {
  return (n.contacts || []).map(id => {
    const it = ctItem(id); if (!it) return "";
    const emails = ctEmails(it);
    const title = it.kind === "list" ? `list: ${emails.length} address${emails.length === 1 ? "" : "es"}` : it.x.email || "no email";
    return `<span class="ct-wrap ${it.kind}" draggable="true" data-ct="${id}" data-ct-note="${n.id}" title="${esc(title)} · drag onto another ${kindOf(n)} to add it there too"${it.kind === "list" ? ` style="--people:${listColor(it.x)}"` : ""}>${it.kind === "list" ? ICON.users : ICON.user}`
      + `<span class="ct-n">${esc(ctLabel(it))}</span></span>`;
  }).filter(Boolean);
}
const contactChips = n => contactChipList(n).join("");

// ---------- the contact / list menu ----------
// From a task (n) it can take the contact off the task and uses the task's
// title as the subject; elsewhere it deletes the contact itself (undoable).
// details: a card on top with who it is (a left-click on a chip on a task)
function contactCard(it) {
  if (it.kind === "list") {
    const m = listMembers(it.x), MAX = 8;
    return `<div class="ct-card" style="--lc:${listColor(it.x)}">
      <div class="ct-card-head"><span class="av list">${ICON.users}</span><span class="who"><b>${esc(ctLabel(it))}</b>
        <span class="u">${m.length} contact${m.length === 1 ? "" : "s"}</span></span></div>
      ${m.length ? `<div class="ct-card-mem">${m.slice(0, MAX).map(c => `<span>${esc(ctName(c))}</span>`).join("")}
        ${m.length > MAX ? `<span class="u">and ${m.length - MAX} more</span>` : ""}</div>` : `<div class="u ct-card-none">No members yet.</div>`}
    </div>`;
  }
  const c = it.x;
  const items = [...(c.email ? [["Email", c.email]] : []), ...(c.note ? [["Note", c.note]] : []), ...Object.entries(c.fields || {})];
  const inLists = ws.contactLists.filter(l => (l.members || []).includes(c.id));
  // a web address opens in a new tab; every value has a copy button
  const val = v => {
    const s = String(v).trim();
    const url = /^https?:\/\/\S+$/i.test(s) ? s : /^(www\.)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s) && !s.includes("@") ? `https://${s}` : "";
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(s)}</a>` : esc(s);
  };
  return `<div class="ct-card">
    <div class="ct-card-head"><span class="av">${esc(initials(c.name || c.email))}</span><span class="who"><b>${esc(ctName(c))}</b></span></div>
    ${items.length ? `<div class="ct-details">${items.map(([k, v]) => `<span class="ct-dk">${esc(k)}</span><span class="ct-dv">${val(v)}</span>`
      + `<button class="ct-copy" data-copy="${esc(v)}" data-copy-what="${esc(k)}" title="Copy ${esc(k.toLowerCase())}">${ICON.copy}</button>`).join("")}</div>` : ""}
    ${inLists.length ? `<div class="ct-lists">${inLists.map(l => `<span class="ct-lchip" style="--lc:${listColor(l)}">${ICON.users}${esc(l.name)}</span>`).join("")}</div>` : ""}
  </div>`;
}
function contactMenu(id, anchor, n, { details = false } = {}) {
  const it = ctItem(id); if (!it) return;
  const emails = ctEmails(it), subject = n?.title || "";
  const ov = anchor.closest?.(".overlay");
  const info = it.kind === "list" ? `${listMembers(it.x).length} contact${listMembers(it.x).length === 1 ? "" : "s"}` : it.x.email || "no email";
  popMenu(anchor, `
    ${details ? contactCard(it) : `<div class="menu-label">${esc(ctLabel(it))} · ${esc(info)}</div>`}
    <button data-m="to">${ICON.mail} New email</button>
    <button data-m="cc">${ICON.mail} New email, as CC</button>
    <button data-m="bcc">${ICON.mail} New email, as BCC</button>
    ${emails.length && ws.mailTemplates.length ? `<button data-m="template">${ICON.copy} New email from template…</button>` : ""}
    ${details && it.kind === "contact" ? "" : `<button data-m="copy">${ICON.copy} Copy address${emails.length === 1 ? "" : "es"}</button>`}
    <hr>${aiMenuItem()}${n ? "" : profileMenuItem()}<button data-m="edit">${ICON.edit} Edit…</button>
    ${!n && it.kind === "contact" && ws.contacts.length > 1 ? `<button data-m="merge">${ICON.user} Merge with another contact…</button>` : ""}
    ${n ? `<button data-m="remove" class="danger">${ICON.x} Remove from ${kindOf(n)}</button>`
        : `<button data-m="delete" class="danger">${ICON.x} Delete ${it.kind}</button>`}`, d => {
    if (d.copy != null) { copyText(d.copy).then(() => toast(`${d.copyWhat || "Text"} copied.`)); return; }
    switch (d.m) {
      case "to": case "cc": case "bcc": emailTo(emails, d.m, subject); break;
      case "template": templateMailMenu([id], anchor, n, ov); break;
      case "copy":
        if (!emails.length) { toast("No email address there yet."); break; }
        copyText(emails.join(", ")).then(() => toast(emails.length === 1 ? "Address copied." : `${emails.length} addresses copied.`));
        break;
      case "edit": (it.kind === "list" ? editContactList : editContact)(id, { after: () => ov?._refresh?.() }); break;
      case "ai": ov?._close?.(); askAI(it.kind, id, ctLabel(it)); break;
      case "remove": {
        const snapshot = JSON.stringify(ws);
        n.contacts = (n.contacts || []).filter(x => x !== id); n.updated = nowSec();
        save(); render(); ov?._refresh?.();
        offerUndo(`Removed “${esc(ctLabel(it))}” from “${esc(n.title || kindOf(n))}”.`, snapshot);
        break;
      }
      case "delete": deleteContact(id); break;
      case "merge": mergeContactPick(id); break;
      case "profile": toProfile(it.kind, id, ctLabel(it)); break;
    }
  });
}
function deleteContact(id) {
  const it = ctItem(id); if (!it) return;
  const snapshot = JSON.stringify(ws);
  if (it.kind === "contact") {
    ws.contacts = ws.contacts.filter(c => c !== it.x);
    for (const l of ws.contactLists) l.members = (l.members || []).filter(m => m !== id);
  } else ws.contactLists = ws.contactLists.filter(l => l !== it.x);
  for (const n of holders()) if (n.contacts?.includes(id)) n.contacts = n.contacts.filter(x => x !== id);
  save(); render();
  offerUndo(`Deleted ${it.kind} “${esc(ctLabel(it))}”.`, snapshot);
}

// ---------- merging two contacts into one ----------
// The kept contact takes the other's place everywhere: on tasks, notes,
// templates and email templates, and in its lists. Each email, note and
// field value can be kept or dropped, so both phones can stay; one name.

// first: which contact to merge with (ones that look like the same person first)
function mergeContactPick(id) {
  const a = contactById(id); if (!a) return;
  const words = c => new Set(`${c.name || ""} ${(c.email || "").replace(/@.*/, "")}`.toLowerCase().split(/[\s._-]+/).filter(w => w.length > 1));
  const aw = words(a), alike = c => [...words(c)].filter(w => aw.has(w)).length;
  const others = ws.contacts.filter(c => c !== a)
    .map(c => ({ c, k: alike(c) })).sort((x, y) => y.k - x.k || ctName(x.c).localeCompare(ctName(y.c)));
  const o = modal(`<h3>Merge “${esc(ctName(a))}” with…</h3>
    <div class="mem-head"><span class="mem-search">${ICON_SEARCH}<input type="text" id="mgQ" placeholder="Search contacts"></span>
      <span class="hint">Pick the other contact. Next you choose what to keep.</span></div>
    <div class="mem-grid" id="mgList">${others.map(({ c, k }) => memCard(`data-mg="${c.id}"`, false, ctName(c), c.email || "", "", k ? "looks like the same person" : "")).join("")}</div>
    <div class="foot"><div class="spacer"></div><button id="mgCancel">Cancel</button><button class="primary" id="mgNext" disabled>Next</button></div>`, "wide");
  let pick = null;
  $("#mgList", o).addEventListener("change", e => {
    const b = e.target.closest("[data-mg]"); if (!b) return;
    $$("[data-mg]", o).forEach(x => { if (x !== b) x.checked = false; });
    pick = b.checked ? b.dataset.mg : null;
    $("#mgNext", o).disabled = !pick;
  });
  $("#mgList", o).addEventListener("dblclick", e => { const b = e.target.closest(".mem")?.querySelector("[data-mg]"); if (b) mergeContactChoose(id, b.dataset.mg); });
  $("#mgQ", o).addEventListener("input", e => {
    const q = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    $$(".mem", o).forEach(m => { m.hidden = !q.every(w => m.dataset.q.includes(w)); });
  });
  $("#mgQ", o).focus();
  $("#mgCancel", o).onclick = closeModal;
  $("#mgNext", o).onclick = () => pick && mergeContactChoose(id, pick);
}

// then: what to keep
function mergeContactChoose(aId, bId) {
  const a = contactById(aId), b = contactById(bId); if (!a || !b) return;
  // each row: a key, its label and the values the two have (once each)
  const vals = (...xs) => [...new Set(xs.map(v => (v || "").trim()).filter(Boolean))];
  const keys = [...new Set([...Object.keys(a.fields || {}), ...Object.keys(b.fields || {})])];
  const rows = [["email", "Email", vals(a.email, b.email)], ["note", "Note", vals(a.note, b.note)],
    ...keys.map(k => ["f:" + k, k, vals(a.fields?.[k], b.fields?.[k])])].filter(r => r[2].length);
  const names = vals(a.name, b.name);
  // a value: a tick box to keep it (or the name's one choice); all ticked to start
  const box = (key, v, i, type = "checkbox") => `<label class="mg-v"><input type="${type}" name="mg-${esc(key)}" value="${i}" checked><span>${esc(v)}</span></label>`;
  const line = (label, html, many) => `<span class="mg-k">${esc(label)}</span>${many ? html : html.replace('class="mg-v"', 'class="mg-v" style="grid-column: span 2"')}`;
  const lists = ws.contactLists.filter(l => (l.members || []).some(m => m === aId || m === bId));
  const on = holders().filter(n => (n.contacts || []).some(x => x === aId || x === bId)).length;
  const o = modal(`<h3>Merge two contacts</h3>
    <div class="hint">Tick everything to keep: two phones, addresses or emails can all stay. One contact is left, and it takes the other’s place on its tasks and notes, in templates and in lists.</div>
    <div class="mg-grid">
      ${names.length ? line("Name", names.map((v, i) => box("name", v, i, "radio").replace(" checked", i ? "" : " checked")).join(""), names.length > 1) : ""}
      ${rows.map(([key, label, vs]) => line(label, vs.map((v, i) => box(key, v, i)).join(""), vs.length > 1)
        + (key === "email" && vs.length > 1 ? `<span></span><div class="mg-main" style="grid-column: span 2">Main email:
            ${vs.map((v, i) => `<label><input type="radio" name="mg-main" value="${i}" ${i ? "" : "checked"}> ${esc(v)}</label>`).join("")}
            <span class="hint">the others are kept as Email 2…</span></div>` : "")).join("")}
      ${lists.length ? `<span class="mg-k">Lists</span><span class="mg-v kept" style="grid-column: span 2">${lists.map(l => esc(l.name)).join(", ")}</span>` : ""}</div>
    ${on ? `<div class="hint">Between them they're on ${on} task${on === 1 ? "" : "s"} or note${on === 1 ? "" : "s"}.</div>` : ""}
    <div id="mgErr" class="due-preview bad"></div>
    <div class="foot"><button id="mgBack" class="ghost">Back</button><div class="spacer"></div><button id="mgCancel">Cancel</button><button class="primary" id="mgOk">Merge</button></div>`, "wide");
  const kept = key => [...o.querySelectorAll(`input[name="mg-${CSS.escape(key)}"]:checked`)].map(x => +x.value);
  // the main email can only be one that is kept
  const syncMain = () => {
    const k = kept("email"), mains = [...o.querySelectorAll('input[name="mg-main"]')];
    mains.forEach(r => { r.disabled = !k.includes(+r.value); r.parentElement.classList.toggle("off", r.disabled); });
    if (mains.length && !mains.some(r => r.checked && !r.disabled)) { const f = mains.find(r => !r.disabled); if (f) f.checked = true; }
    const m = o.querySelector(".mg-main"); if (m) m.hidden = k.length < 2;
  };
  o.addEventListener("change", syncMain);
  syncMain();
  $("#mgBack", o).onclick = () => mergeContactPick(aId);
  $("#mgCancel", o).onclick = closeModal;
  $("#mgOk", o).onclick = () => {
    const emails = rows.find(r => r[0] === "email")?.[2] || [];
    const keptEmails = kept("email").map(i => emails[i]);
    if (!keptEmails.length) { $("#mgErr", o).textContent = "Keep at least one email: a contact needs one."; return; }
    const mainI = +(o.querySelector('input[name="mg-main"]:checked')?.value ?? kept("email")[0]);
    const main = keptEmails.includes(emails[mainI]) ? emails[mainI] : keptEmails[0];
    const picked = { name: names[+(o.querySelector('input[name="mg-name"]:checked')?.value ?? 0)] || "", email: main, note: "", fields: [] };
    for (const [key, label, vs] of rows) {
      const ks = kept(key).map(i => vs[i]);
      if (key === "note") picked.note = ks.join("; ");
      else if (key === "email") ks.filter(v => v !== main).forEach(v => picked.fields.push(["Email", v]));
      else ks.forEach(v => picked.fields.push([label, v]));
    }
    mergeContacts(aId, bId, picked);
    closeModal();
  };
}

// picked: { name, email, note, fields: [[name, value]] }. A name that comes
// more than once gets a number: Phone, Phone 2…
function mergeContacts(aId, bId, picked) {
  const a = contactById(aId), b = contactById(bId); if (!a || !b) return;
  const snapshot = JSON.stringify(ws), was = ctName(b);
  a.name = picked.name; a.email = picked.email;
  if (picked.note) a.note = picked.note; else delete a.note;
  const fields = {};
  for (const [k, v] of picked.fields) {
    let key = k, i = 1;
    while (key in fields || (k === "Email" && i === 1)) key = `${k} ${++i}`;   // the main email is Email 1
    fields[key] = v;
  }
  if (Object.keys(fields).length) a.fields = fields; else delete a.fields;
  // b's place, everywhere a contact id can be, goes to a (once)
  const swap = ids => [...new Set(ids.map(x => (x === bId ? aId : x)))];
  for (const x of [...holders(), ...ws.templates, ...ws.mailTemplates]) if (x.contacts?.includes(bId)) x.contacts = swap(x.contacts);
  for (const l of ws.contactLists) if (l.members?.includes(bId)) l.members = swap(l.members);
  ws.contacts = ws.contacts.filter(c => c !== b);
  ctOpen.delete(bId);
  save(); render();
  offerUndo(`Merged “${esc(was)}” into “${esc(ctName(a))}”.`, snapshot);
}

// the ⋯ or a click on a chip, the ⋯ on a Contacts view row, or a right-click
// on any of them. Caught before the card and task panel handlers.
function contactMenuFrom(el, at, opts) {
  const host = el.closest("[data-ct]"); if (!host) return false;
  const n = host.dataset.ctNote ? holder(host.dataset.ctNote) : null;
  contactMenu(host.dataset.ct, at || host.querySelector(".ct-more") || host, n, opts);
  return true;
}
// a click or right-click on a chip on a task opens its details with every
// option under them; a Contacts view row has its ⋯ and right-click menu
document.addEventListener("click", e => {
  const el = e.target.closest?.(".ct-wrap, .ct-row .ct-more");
  if (!el) return;
  e.preventDefault(); e.stopPropagation();
  contactMenuFrom(el, el, { details: el.classList.contains("ct-wrap") });
}, true);
document.addEventListener("contextmenu", e => {
  const el = e.target.closest?.(".ct-wrap, .ct-row");
  if (!el) return;
  const chip = el.classList.contains("ct-wrap");
  const at = chip ? el : { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }), closest: s => el.closest(s) };
  if (contactMenuFrom(el, at, { details: chip })) { e.preventDefault(); e.stopPropagation(); }
}, true);

// ---------- editing ----------
// after(c): called with the saved contact (used to attach a new one to a task)
function editContact(id, { after, name = "", email = "" } = {}) {
  const c = id ? contactById(id) : null;
  const lists = ws.contactLists;
  const o = modal(`<h3>${c ? "Edit contact" : "New contact"}</h3>
    <div class="ct-form">
      <label class="f">Name<input type="text" id="cName"></label>
      <label class="f">Email<input type="text" id="cEmail" placeholder="name@example.com"></label>
      <label class="f wide"><span>Note <span class="opt">· optional</span></span><input type="text" id="cNote" placeholder="role, company, phone…"></label>
    </div>
    <div class="section-f"><span class="lbl">Fields <span class="opt">· phone, company, school… (pasted spreadsheet columns land here)</span></span>
      <div class="cf-list" id="cFields"></div>
      <datalist id="cFieldNames">${fieldNames().map(k => `<option value="${esc(k)}">`).join("")}</datalist>
      <div><button class="ghost cf-add" id="cAddField">${ICON.plusSm} field</button></div></div>
    ${c ? "" : pasteHtml("cb", "Or add several at once")}
    ${lists.length ? `<div class="section-f"><span class="lbl">Lists${c ? "" : ` <span class="opt">· for everyone you add</span>`}</span><div class="tog-chips">${lists.map(l =>
      `<label class="tog"><input type="checkbox" data-l="${l.id}" ${c && (l.members || []).includes(c.id) ? "checked" : ""}><span style="--lc:${listColor(l)}">${ICON.users}${esc(l.name)}</span></label>`).join("")}</div></div>` : ""}
    <div id="cErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="cCancel">Cancel</button><button class="primary" id="cOk">${c ? "Save" : "Add contact"}</button></div>`, "wide");
  $("#cName", o).value = c?.name ?? name;
  $("#cEmail", o).value = c?.email ?? email;
  $("#cNote", o).value = c?.note || "";
  // extra fields: a name and a value per row
  const fieldRow = (k = "", v = "") => {
    const d = document.createElement("div");
    d.className = "cf-row";
    d.innerHTML = `<input type="text" class="cf-k" list="cFieldNames" placeholder="field"><input type="text" class="cf-v" placeholder="value">`
      + `<button class="ghost icon cf-x" title="Remove this field">${ICON.x}</button>`;
    $(".cf-k", d).value = k; $(".cf-v", d).value = v;
    $("#cFields", o).appendChild(d);
    return d;
  };
  for (const [k, v] of Object.entries(c?.fields || {})) fieldRow(k, v);
  $("#cAddField", o).onclick = () => $(".cf-k", fieldRow()).focus();
  $("#cFields", o).addEventListener("click", e => { const x = e.target.closest(".cf-x"); if (x) x.closest(".cf-row").remove(); });
  $(c || !name ? "#cName" : "#cEmail", o).focus();
  // a new contact can also take pasted rows: the button says how many
  const countOk = () => {
    const k = pastedRows().length + ($("#cEmail", o).value.trim() ? 1 : 0);
    $("#cOk", o).textContent = k > 1 ? `Add ${k} contacts` : "Add contact";
  };
  const pastedRows = c ? () => [] : pasteBox(o, "cb", countOk);
  if (!c) $("#cEmail", o).addEventListener("input", countOk);
  const okMany = () => {
    const rows = pastedRows();
    if (!rows.length) return false;
    // the single form too, when it was filled in
    const em = $("#cEmail", o).value.trim();
    if (em && !validEmail(em)) { $("#cErr", o).textContent = "The email above doesn't look like an address — clear it to add only the pasted ones."; return true; }
    if (em) rows.unshift({ name: $("#cName", o).value.trim(), email: em, note: $("#cNote", o).value.trim() || undefined });
    const fresh = rows.filter(r => !byEmail(r.email)).length;
    const added = rows.map(upsertPasted);
    for (const b of $$("[data-l]", o)) {
      const l = contactListById(b.dataset.l); if (!l || !b.checked) continue;
      l.members ||= [];
      for (const x of added) if (!l.members.includes(x.id)) l.members.push(x.id);
    }
    save(); closeModal(); render();
    toast(`Added ${added.length} contact${added.length === 1 ? "" : "s"}${fresh < added.length ? ` (${added.length - fresh} ${added.length - fresh === 1 ? "was" : "were"} already in your contacts)` : ""}.`);
    for (const x of added) after?.(x);
    return true;
  };
  const ok = () => {
    if (!c && okMany()) return;
    const nm = $("#cName", o).value.trim(), em = $("#cEmail", o).value.trim(), nt = $("#cNote", o).value.trim();
    if (!validEmail(em)) { $("#cErr", o).textContent = em ? "That doesn't look like an email address." : "An email address is needed."; return; }
    const dup = ws.contacts.find(x => x !== c && x.email.toLowerCase() === em.toLowerCase());
    if (dup) { $("#cErr", o).textContent = `Already a contact: ${ctName(dup)}.`; return; }
    const x = c || { id: uid() };
    Object.assign(x, { name: nm, email: em });
    if (nt) x.note = nt; else delete x.note;
    const fields = {};
    for (const r of $$(".cf-row", o)) {
      const k = $(".cf-k", r).value.trim(), v = $(".cf-v", r).value.trim();
      if (k && v) fields[k] = v;
    }
    if (Object.keys(fields).length) x.fields = fields; else delete x.fields;
    if (!c) ws.contacts.push(x);
    $$("[data-l]", o).forEach(b => {
      const l = contactListById(b.dataset.l); if (!l) return;
      l.members ||= [];
      if (b.checked && !l.members.includes(x.id)) l.members.push(x.id);
      if (!b.checked) l.members = l.members.filter(m => m !== x.id);
    });
    save(); closeModal(); render();
    after?.(x);
  };
  $("#cOk", o).onclick = ok;
  $("#cCancel", o).onclick = closeModal;
  o.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input[type=text]:not(.cf-k):not(.cf-v)")) ok(); });
}
// a selectable person card: initials that turn into a tick when chosen
const initials = s => (s || "?").replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "?";
const ICON_SEARCH = '<svg class="ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const memCard = (attr, checked, name, email, extra = "", tip = "") =>
  `<label class="mem" data-q="${esc((name + " " + email).toLowerCase())}"${tip ? ` title="${esc(tip)}"` : ""}><input type="checkbox" ${attr} ${checked ? "checked" : ""}>`
  + `<span class="av">${esc(initials(name && name !== "(no name)" ? name : email))}</span><span class="av-check">${ICON.check}</span>`
  + `<span class="mem-t"><span class="mem-n">${esc(name)}</span><span class="mem-e">${esc(email)}</span></span>${extra}</label>`;

// ---------- the paste box (New contact and the list editor) ----------
const byEmail = em => ws.contacts.find(c => c.email.toLowerCase() === em.toLowerCase());
const pasteHtml = (id, label) => `<div class="section-f"><span class="lbl">${label}</span>
      <textarea id="${id}Paste" class="paste-zone" rows="2" spellcheck="false" placeholder="Paste rows copied from a spreadsheet, a CSV or an email’s To line"></textarea>
      <div class="hint">Tabs, commas or semicolons are detected. With a header row, the name and email columns are found and the other columns become fields.</div>
      <div class="imp" id="${id}Imp" hidden></div></div>`;
// wires a paste box; returns a function giving the ticked pasted rows
function pasteBox(o, id, onChange) {
  let pasted = [];
  const ta = $(`#${id}Paste`, o), box = $(`#${id}Imp`, o);
  const USE = { email: "email", name: "name", note: "note", field: "new field", "": "not used" };
  const renderImport = () => {
    const p = parseContacts(ta.value);
    pasted = p.rows;
    box.hidden = !ta.value.trim();
    const fresh = pasted.filter(r => !byEmail(r.email)).length;
    const skip = p.skipped ? ` · ${p.skipped} row${p.skipped === 1 ? "" : "s"} without an email skipped` : "";
    box.innerHTML = `<div class="imp-sum">${pasted.length
        ? `<b>${pasted.length}</b> contact${pasted.length === 1 ? "" : "s"} found (${fresh} new, ${pasted.length - fresh} already in your contacts) · separated by ${p.sep}${skip}`
        : `No email addresses found${skip}.`}</div>`
      + (p.columns && pasted.length ? `<div class="imp-cols">${p.columns.map(c =>
          `<span class="imp-col ${c.use || "none"}" title="${esc(c.use === "field" ? `kept on each contact as “${c.label}”` : USE[c.use])}"><b>${esc(c.label)}</b>${USE[c.use]}</span>`).join("")}</div>` : "")
      + (pasted.length ? `<div class="mem-grid imp-rows">${pasted.map((r, i) => {
        const had = byEmail(r.email);
        const tip = Object.entries({ ...(r.note ? { Note: r.note } : {}), ...(r.fields || {}) }).map(([k, v]) => `${k}: ${v}`).join("\n");
        return memCard(`data-imp="${i}"`, true, r.name || had?.name || "(no name)", r.email,
          `<span class="imp-tag ${had ? "" : "new"}">${had ? "existing" : "new"}</span>`, tip);
      }).join("")}</div>` : "");
  };
  ta.addEventListener("input", () => { renderImport(); onChange?.(); });
  box.addEventListener("change", () => onChange?.());
  return () => $$("[data-imp]", box).filter(b => b.checked).map(b => pasted[+b.dataset.imp]).filter(Boolean);
}
// a pasted row as a contact: the same address reuses the contact (filling
// in a name, note and fields it lacks); otherwise a new one
function upsertPasted(r) {
  let c = byEmail(r.email);
  if (!c) { c = { id: uid(), name: r.name, email: r.email }; ws.contacts.push(c); }
  else if (!c.name && r.name) c.name = r.name;
  if (r.note && !c.note) c.note = r.note;
  for (const [k, v] of Object.entries(r.fields || {})) {
    c.fields ||= {};
    if (!c.fields[k]) c.fields[k] = v;
  }
  return c;
}

function editContactList(id, { after } = {}) {
  const l = id ? contactListById(id) : null;
  // the list's members first, then everyone else, each by name
  const isIn = c => (l?.members || []).includes(c.id) ? 0 : 1;
  const sorted = [...ws.contacts].sort((a, b) => isIn(a) - isIn(b) || ctName(a).localeCompare(ctName(b)));
  const o = modal(`<h3>${l ? "Edit list" : "New list"}</h3>
    <label class="f">Name<input type="text" id="clName"></label>
    <div class="section-f"><span class="lbl">Colour</span>${colorRow("")}</div>
    <div class="section-f">
      <div class="mem-head"><span class="lbl">Members</span><span class="mem-count" id="clCount"></span><span class="spacer"></span>
        ${sorted.length ? `<span class="mem-search">${ICON_SEARCH}<input type="search" id="clFilter" placeholder="Search contacts"></span>
        <button class="ghost" id="clAll">Select all</button><button class="ghost" id="clNone">Clear</button>` : ""}</div>
      ${sorted.length ? `<div class="mem-grid" id="clMembers">${sorted.map(c =>
        memCard(`data-c="${c.id}"`, l && (l.members || []).includes(c.id), ctName(c), c.email)).join("")}</div>`
        : `<div class="mem-empty">No contacts yet — paste them below.</div>`}
    </div>
    ${pasteHtml("cl", "Add from a spreadsheet")}
    <div id="clErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="clCancel">Cancel</button><button class="primary" id="clOk">${l ? "Save" : "Add list"}</button></div>`, "wide");
  $("#clName", o).value = l?.name || "";
  // the colour: the list's own, or a free one for a new list
  let color = l ? listColor(l) : freeListColor();
  const markColor = () => $$(".colors button", o).forEach(b => b.classList.toggle("on", b.dataset.color === color));
  markColor();
  $(".colors", o).addEventListener("click", e => { const b = e.target.closest("[data-color]"); if (b) { color = b.dataset.color; markColor(); } });
  $("#clName", o).focus();
  const count = () => {
    const all = $$("[data-c]", o), on = all.filter(b => b.checked).length;
    const el = $("#clCount", o); if (el) el.textContent = all.length ? `${on} of ${all.length} selected` : "";
  };
  count();
  $("#clMembers", o)?.addEventListener("change", count);
  $("#clFilter", o)?.addEventListener("input", e => {
    const q = e.target.value.toLowerCase();
    $$("#clMembers .mem", o).forEach(r => { r.hidden = !r.dataset.q.includes(q); });
  });
  // select all / clear: the cards the search shows
  const setShown = on => { $$("#clMembers .mem:not([hidden]) [data-c]", o).forEach(b => { b.checked = on; }); count(); };
  $("#clAll", o)?.addEventListener("click", () => setShown(true));
  $("#clNone", o)?.addEventListener("click", () => setShown(false));
  // pasted contacts: previewed as they will be added, each can be unticked
  const pastedRows = pasteBox(o, "cl");
  const ok = () => {
    const nm = $("#clName", o).value.trim();
    if (!nm) { $("#clErr", o).textContent = "Give the list a name."; return; }
    const x = l || { id: uid() };
    x.name = nm;
    x.color = color;
    x.members = $$("[data-c]", o).filter(b => b.checked).map(b => b.dataset.c);
    // the ticked pasted contacts join the list (existing ones reused)
    for (const r of pastedRows()) {
      const c = upsertPasted(r);
      if (!x.members.includes(c.id)) x.members.push(c.id);
    }
    if (!l) ws.contactLists.push(x);
    save(); closeModal(); render();
    after?.(x);
  };
  $("#clOk", o).onclick = ok;
  $("#clCancel", o).onclick = closeModal;
  $("#clName", o).addEventListener("keydown", e => { if (e.key === "Enter") ok(); });
}

// ---------- the Contacts view ----------
const ctOpen = new Set();   // contacts whose details are shown (until reload)
// the Contacts bar: a search, and a list to show ("" all, "none" no list)
const ctFilter = { q: "", list: "" };
function renderCtFilters(shown, total) {
  const sel = $("#ctListFilter");
  if (ctFilter.list && ctFilter.list !== "none" && !contactListById(ctFilter.list)) ctFilter.list = "";
  sel.innerHTML = `<option value="">All contacts</option><option value="none">Not in any list</option>`
    + [...ws.contactLists].sort((a, b) => a.name.localeCompare(b.name)).map(l => `<option value="${l.id}">In ${esc(l.name)}</option>`).join("");
  sel.value = ctFilter.list;
  if ($("#ctSearch").value !== ctFilter.q) $("#ctSearch").value = ctFilter.q;
  $("#ctSide").checked = !!vopt("ctSide", false);
  $("#ctClear").hidden = !ctFilter.q && !ctFilter.list;
  $("#ctCount").textContent = shown === total ? `${total} contact${total === 1 ? "" : "s"}` : `${shown} of ${total} contacts`;
}
document.getElementById("ctSearch").addEventListener("input", e => { ctFilter.q = e.target.value; renderMain(); });
document.getElementById("ctListFilter").addEventListener("change", e => { ctFilter.list = e.target.value; renderMain(); });
document.getElementById("ctSide").addEventListener("change", e => { setVopt("ctSide", e.target.checked); renderMain(); });
document.getElementById("ctClear").addEventListener("click", () => { ctFilter.q = ""; ctFilter.list = ""; renderMain(); });
function renderContacts(main) {
  const words = ctFilter.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = s => words.every(w => s.toLowerCase().includes(w));
  // markers for the tasks and notes a contact or list is on: a contact's own,
  // then those it reaches through a list (lighter); click one to open it
  const marks = (id, kind) => {
    const on = id => [...tasksWithContact(id).filter(n => !asleep(boardOf(n))), ...infosWithContact(id)];
    const own = on(id);
    const via = kind === "contact" ? ws.contactLists.filter(l => (l.members || []).includes(id))
      .flatMap(l => on(l.id).filter(n => !own.includes(n)).map(n => ({ n, l }))) : [];
    const seen = new Set(), items = [...own.map(n => ({ n })), ...via].filter(x => !seen.has(x.n.id) && seen.add(x.n.id));
    if (!items.length) return "";
    const MAX = 3, more = items.length - MAX;
    return `<span class="ct-marks">${items.slice(0, MAX).map(({ n, l }) => {
      const b = boardOf(n);
      return `<button class="ct-mark ${l ? "via" : ""} ${isDone(n) ? "done" : ""}" data-goto-task="${n.id}"
        title="${esc(`${isInfo(n) ? `Note${b ? ` · ${b.name}` : ""}` : b?.name || ""} › ${n.title || "(untitled)"}${l ? ` · through the list ${l.name}` : ""}${isDone(n) ? " · done" : ""}`)}">`
        + `${isInfo(n) ? ICON.note : `<span class="dot" style="background:${b?.color || "var(--faint)"}"></span>`}<span class="mt">${esc(n.title || "(untitled)")}</span></button>`;
    }).join("")}${more > 0 ? `<span class="ct-mark-more" title="${esc(items.slice(MAX).map(x => x.n.title || "(untitled)").join(", "))}">+${more}</span>` : ""}</span>`;
  };
  // det: a contact's note and fields, folded under a Details button
  const row = (id, kind, title, sub, det = null, right = "") => `<div class="ct-row ${det?.open ? "open" : ""}" data-ct="${id}" data-kind="${kind}" ${kind === "contact" ? `draggable="true"` : ""}
      title="${kind === "contact" ? "click to edit · drag onto a list to add it there" : "click to edit · drop contacts here to add them"}">
      <span class="ct-ic"${kind === "list" ? ` style="--lc:${listColor(contactListById(id))}"` : ""}>${kind === "list" ? ICON.users : ICON.user}</span>
      <span class="ct-main"><span class="ct-t">${esc(title)}</span><span class="ct-sub">${sub}</span></span>
      ${right}${marks(id, kind)}${det ? `<button class="ghost ct-det-btn" data-ct-det="${id}" title="${det.open ? "Hide details" : "Show details"}" draggable="false">Details<span class="arrow">${ICON.chevron}</span></button>`
        : kind === "contact" ? `<button class="ghost ct-det-btn ph" tabindex="-1" aria-hidden="true">Details<span class="arrow">${ICON.chevron}</span></button>` : ""}
      <button class="ghost icon ct-more" title="Contact menu" draggable="false">${ICON.more}</button></div>`
    + (det?.open ? `<div class="ct-details" data-ct-of="${id}">${det.items.map(([k, v]) =>
      `<span class="ct-dk">${esc(k)}</span><span class="ct-dv">${esc(v)}</span>`).join("")}</div>` : "");
  const lists = fullFirst([...ws.contactLists].sort((a, b) => a.name.localeCompare(b.name)), l => listMembers(l).length)
    .filter(l => hit(`${l.name} ${listMembers(l).map(c => ctName(c) + " " + c.email).join(" ")}`));
  const people = [...ws.contacts].sort((a, b) => ctName(a).localeCompare(ctName(b)))
    .filter(c => hit(`${c.name} ${c.email} ${c.note || ""} ${Object.entries(c.fields || {}).flat().join(" ")}`))
    .filter(c => !ctFilter.list || (ctFilter.list === "none"
      ? !ws.contactLists.some(l => (l.members || []).includes(c.id))
      : (contactListById(ctFilter.list)?.members || []).includes(c.id)));
  const listRows = lists.map(l => {
    const m = listMembers(l);
    return row(l.id, "list", l.name, m.length ? esc(m.map(ctName).join(", ")) : `<i>no members yet</i>`);
  }).join("");
  const peopleRows = people.map(c => {
    // the lists it is in, as chips after the email
    const inLists = ws.contactLists.filter(l => (l.members || []).includes(c.id));
    // the row shows the email and lists; the note and fields are details,
    // open when asked for, or when a search word is found in them
    const items = [...(c.note ? [["Note", c.note]] : []), ...Object.entries(c.fields || {})];
    const det = items.length ? { items, open: ctOpen.has(c.id) || (words.length > 0 && words.some(w => items.some(([k, v]) => `${k} ${v}`.toLowerCase().includes(w)))) } : null;
    return row(c.id, "contact", ctName(c), esc(c.email), det,
      inLists.length ? `<span class="ct-lists">${inLists.map(l => `<span class="ct-lchip" style="--lc:${listColor(l)}" title="in the list ${esc(l.name)}">${ICON.users}${esc(l.name)}</span>`).join("")}</span>` : "");
  }).join("");
  const none = words.length || ctFilter.list ? "No match." : null;
  // Lists above Contacts, or side by side (a view option); each with a +
  // in its header like a board's sections
  const side = vopt("ctSide", false);
  renderCtFilters(people.length, ws.contacts.length);
  const blocks = [[ws.contactLists, `
      <section class="ct-block"><div class="ct-head">${ICON.users}<h2>Lists</h2><span class="n">${ws.contactLists.length}</span><span class="spacer"></span>
        <button class="ghost icon" data-ctv="new-list" title="New list">${ICON.plus}</button></div>
        ${listRows || `<div class="lane-empty">${none || "No lists yet. A list emails several people at once."}</div>`}</section>`], [ws.contacts, `
      <section class="ct-block"><div class="ct-head">${ICON.user}<h2>Contacts</h2><span class="n">${ws.contacts.length}</span><span class="spacer"></span>
        <button class="ghost icon" data-ctv="new-contact" title="New contact">${ICON.plus}</button></div>
        ${peopleRows || `<div class="lane-empty">${none || "No contacts yet."}</div>`}</section>`]];
  main.innerHTML = `<div class="vwrap ctv">
    <div class="ct-cols ${side ? "side" : ""}">${(side ? blocks : fullFirst(blocks, b => b[0].length)).map(b => b[1]).join("")}
    </div></div>`;
}
document.addEventListener("click", e => {
  if (ui.view !== "contacts") return;
  const b = e.target.closest?.("#main [data-ctv]");
  if (b) { (b.dataset.ctv === "new-list" ? editContactList : editContact)(null); return; }
  const d = e.target.closest?.("#main [data-ct-det]");
  if (d) { const id = d.dataset.ctDet; ctOpen.has(id) ? ctOpen.delete(id) : ctOpen.add(id); renderMain(); return; }
  if (e.target.closest?.("#main .ct-details")) return;
  const t = e.target.closest?.("#main [data-goto-task]");
  if (t) { openHolder(holder(t.dataset.gotoTask)); return; }
  const r = e.target.closest?.("#main .ct-row[data-ct]");
  if (r) showContact(r.dataset.ct);
});

// a contact or list opened to read: who it is (the same card as on a task,
// with every member of a list), the tasks and notes it's on, and Edit for
// its editor (readModal in app.js)
function showContact(id) {
  const it = ctItem(id); if (!it) return;
  const list = it.kind === "list", emails = ctEmails(it);
  const on = holders().filter(n => (n.contacts || []).includes(id));
  const members = list ? listMembers(it.x) : [];
  const card = list
    ? `<div class="ct-card" style="--lc:${listColor(it.x)}"><div class="ct-card-head"><span class="av list">${ICON.users}</span><span class="who"><b>${esc(ctLabel(it))}</b>
        <span class="u">${members.length} contact${members.length === 1 ? "" : "s"}</span></span></div>
        ${members.length ? `<div class="ct-card-mem">${members.map(c => `<span title="${esc(c.email || "")}">${esc(ctName(c))}</span>`).join("")}</div>` : `<div class="u ct-card-none">No members yet.</div>`}</div>`
    : contactCard(it);
  const o = readModal(`${card}
    ${on.length ? `<div class="section-f"><span class="lbl">On</span><div class="nv-links">${on.map(n =>
      `<button class="ct-on" data-goto-holder="${n.id}">${isInfo(n) ? ICON.note || "" : ICON.tasks}${esc(n.title || "(untitled)")}</button>`).join("")}</div></div>` : ""}`, {
    edit: () => (list ? editContactList : editContact)(id),
    cls: "ct-read",
    ai: { kind: it.kind, id, label: ctLabel(it) },
    acts: [
      { label: "Delete", cls: "danger", run: () => { closeModal(); deleteContact(id); } },
      ...(emails.length ? [
        { label: `${ICON.copy} Copy address${emails.length === 1 ? "" : "es"}`, run: () => copyText(emails.join(", ")).then(() => toast(emails.length === 1 ? "Address copied." : `${emails.length} addresses copied.`)) },
        { label: `${ICON.mail} New email`, run: () => emailTo(emails, "to", "") },
      ] : []),
    ],
  });
  o.addEventListener("click", e => {
    const c = e.target.closest("[data-copy]");
    if (c) { copyText(c.dataset.copy).then(() => toast(`${c.dataset.copyWhat || "Text"} copied.`)); return; }
    const g = e.target.closest("[data-goto-holder]");
    if (g) { const n = holder(g.dataset.gotoHolder); closeModal(); openHolder(n); }
  });
}

// drag a contact onto a list to add it there (its own drag state, apart
// from the board's cards and links)
let ctDrag = null;
const ctDropList = e => ctDrag && ui.view === "contacts" ? e.target.closest?.("#main .ct-row[data-kind=list]") : null;
const clearCtDrop = () => $$(".ct-row.ct-drop").forEach(x => x.classList.remove("ct-drop"));
document.addEventListener("dragstart", e => {
  if (ui.view !== "contacts") return;
  const r = e.target.closest?.("#main .ct-row[data-kind=contact]"); if (!r) return;
  const c = contactById(r.dataset.ct); if (!c) return;
  ctDrag = c.id;
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("text/plain", c.email);
  r.classList.add("dragging");
  $("#main .ct-cols")?.classList.add("ct-dragging");
});
document.addEventListener("dragover", e => {
  const l = ctDropList(e);
  if (!l) { if (ctDrag) clearCtDrop(); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
  if (!l.classList.contains("ct-drop")) { clearCtDrop(); l.classList.add("ct-drop"); }
});
document.addEventListener("drop", e => {
  const el = ctDropList(e); if (!el) return;
  e.preventDefault();
  const l = contactListById(el.dataset.ct), c = contactById(ctDrag);
  ctDrag = null; clearCtDrop();
  if (!l || !c) return;
  l.members ||= [];
  if (l.members.includes(c.id)) { toast(`${esc(ctName(c))} is already in ${esc(l.name)}.`); return; }
  const snapshot = JSON.stringify(ws);
  l.members.push(c.id);
  save(); render();
  offerUndo(`Added ${esc(ctName(c))} to ${esc(l.name)}.`, snapshot);
});
document.addEventListener("dragend", () => {
  if (!ctDrag) return;
  ctDrag = null; clearCtDrop();
  $$(".ct-row.dragging").forEach(x => x.classList.remove("dragging"));
  $("#main .ct-cols")?.classList.remove("ct-dragging");
});

// ---------- the task panel: + contact ----------
const contactPanelHtml = () => `
      <input type="search" id="nCtFilter" placeholder="filter contacts and lists…" style="display:none">
      <div class="link-pick ct-pick-list" id="nCtPick"></div>
      <div class="row"><input type="text" id="nCtName" placeholder="new contact: name" style="flex:1"><input type="text" id="nCtEmail" placeholder="email" style="flex:1.2"><button id="nCtAdd">Add & attach</button></div>
`;
// Wires the "contacts" panel of an open task or template (n), and the Contacts
// section of a task. drawChips: shows the ones it has, elsewhere than there.
function contactPanel(n, o, touch, drawChips) {
  const filter = $("#nCtFilter", o), pick = $("#nCtPick", o);
  const renderChips = drawChips || (() => {
    const html = contactChips(n);
    $("#nCtChips", o).innerHTML = html;
    $("#nCtSec", o).hidden = !html;
    $("#nCtMail", o).hidden = taskEmails(n).length < 1;
  });
  const renderPick = () => {
    const q = filter.value.toLowerCase();
    const mine = new Set(n.contacts || []);
    const lbl = (id, icon, name, sub) => `<label><input type="checkbox" data-ct-pick="${id}" ${mine.has(id) ? "checked" : ""}>${icon}${esc(name)} <span class="u">${esc(sub)}</span></label>`;
    const ls = ws.contactLists.filter(l => !q || l.name.toLowerCase().includes(q));
    const cs = ws.contacts.filter(c => !q || `${c.name} ${c.email}`.toLowerCase().includes(q));
    let html = "";
    if (ls.length) html += `<div class="grp">Lists</div>` + ls.map(l => lbl(l.id, listIcon(l), l.name, `${listMembers(l).length} contacts`)).join("");
    if (cs.length) html += `<div class="grp">Contacts</div>` + cs.map(c => lbl(c.id, ICON.user, ctName(c), c.email)).join("");
    pick.innerHTML = html || `<div class="none">${ws.contacts.length || ws.contactLists.length ? "no match" : "No contacts yet — add one below."}</div>`;
  };
  filter.style.display = ws.contacts.length + ws.contactLists.length > 8 ? "" : "none";
  filter.oninput = renderPick;
  pick.onchange = e => {
    const id = e.target.dataset.ctPick; if (!id) return;
    n.contacts ||= [];
    n.contacts = e.target.checked ? [...n.contacts, id] : n.contacts.filter(x => x !== id);
    touch(); renderChips();
  };
  const addNew = () => {
    const name = $("#nCtName", o).value.trim(), email = $("#nCtEmail", o).value.trim();
    if (!validEmail(email)) { toast(email ? "That doesn't look like an email address." : "Type an email address."); $("#nCtEmail", o).focus(); return; }
    let c = ws.contacts.find(x => x.email.toLowerCase() === email.toLowerCase());
    if (!c) { c = { id: uid(), name, email }; ws.contacts.push(c); }
    else if (name && !c.name) c.name = name;
    n.contacts ||= [];
    if (!n.contacts.includes(c.id)) n.contacts.push(c.id);
    $("#nCtName", o).value = ""; $("#nCtEmail", o).value = "";
    $("#nCtName", o).focus();
    touch(); renderPick(); renderChips();
  };
  $("#nCtAdd", o).onclick = addNew;
  $("#nCtName", o).onkeydown = $("#nCtEmail", o).onkeydown = e => { if (e.key === "Enter") addNew(); };
  if (!drawChips) $("#nCtMail", o).onclick = e => taskEmailMenu(n, e.currentTarget);
  renderPick(); renderChips();
  return () => { renderPick(); renderChips(); };
}
// email everyone on a task, as To, CC or BCC
function taskEmailMenu(n, anchor) {
  const ov = anchor.closest?.(".overlay");
  const emails = taskEmails(n);
  popMenu(anchor, `<div class="menu-label">${emails.length} address${emails.length === 1 ? "" : "es"}</div>
    <button data-m="to">${ICON.mail} New email to all</button>
    <button data-m="cc">${ICON.mail} New email, all as CC</button>
    <button data-m="bcc">${ICON.mail} New email, all as BCC</button>
    ${emails.length && ws.mailTemplates.length ? `<button data-m="template">${ICON.copy} New email from template…</button>` : ""}
    <button data-m="copy">${ICON.copy} Copy addresses</button>`, d => {
    if (d.m === "copy") copyText(emails.join(", ")).then(() => toast(`${emails.length} address${emails.length === 1 ? "" : "es"} copied.`));
    else if (d.m === "template") templateMailMenu(n.contacts, anchor, n, ov);
    else emailTo(emails, d.m, n.title || "");
  });
}
// from the task's right-click menu: tick contacts and lists on or off; the
// menu stays open while you tick, and can add a new contact
function contactPickMenu(n, anchor) {
  const mine = new Set(n.contacts || []);
  const row = (id, icon, name, sub) => `<label class="cpm-row" data-q="${esc((name + " " + sub).toLowerCase())}">`
    + `<input type="checkbox" data-cpm="${id}" ${mine.has(id) ? "checked" : ""}>${icon}<span class="cpm-n">${esc(name)}</span><span class="u">${esc(sub)}</span></label>`;
  const lists = [...ws.contactLists].sort((a, b) => a.name.localeCompare(b.name));
  const people = [...ws.contacts].sort((a, b) => ctName(a).localeCompare(ctName(b)));
  const many = lists.length + people.length > 8;
  popMenu(anchor, `<div class="menu-label">Contacts on “${esc(n.title || "(untitled)")}”</div>
    ${many ? `<input type="search" class="cpm-filter" placeholder="filter…">` : ""}
    <div class="cpm-list">${lists.length ? `<div class="menu-label">Lists</div>` + lists.map(l => row(l.id, listIcon(l), l.name, `${listMembers(l).length} contacts`)).join("") : ""}
    ${people.length ? `<div class="menu-label">Contacts</div>` + people.map(c => row(c.id, ICON.user, ctName(c), c.email)).join("") : ""}
    ${lists.length + people.length ? "" : `<div class="today-empty">No contacts yet.</div>`}</div>
    <hr><button data-m="new">${ICON.plusSm} New contact…</button>`, d => {
    if (d.m === "new") editContact(null, { after: c => { n.contacts ||= []; if (!n.contacts.includes(c.id)) n.contacts.push(c.id); n.updated = nowSec(); save(); render(); } });
  });
  const m = $(".menu"); if (!m) return;
  m.classList.add("cpm");
  m.addEventListener("change", e => {
    const id = e.target.dataset.cpm; if (!id) return;
    n.contacts = e.target.checked ? [...(n.contacts || []), id] : (n.contacts || []).filter(x => x !== id);
    n.updated = nowSec(); save(); render();
  });
  const f = $(".cpm-filter", m);
  if (f) {
    f.focus();
    f.addEventListener("input", () => {
      const q = f.value.toLowerCase();
      $$(".cpm-row", m).forEach(r => { r.style.display = r.dataset.q.includes(q) ? "" : "none"; });
    });
  }
}
