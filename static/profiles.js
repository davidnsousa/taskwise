// Profiles: separate sets of boards, notes, contacts, tags, templates and
// links, each in a file of its own (see "profiles" in main.py). The page shows
// one, PROFILE (app.js), named in its address: switching loads the page again
// with the other, so nothing of one is left in memory in the other. "Move to
// profile…" in the menu of a thing moves or copies it (transfer.py).
"use strict";

let profiles = [];   // [{ id, name, color }], the first one's id is "main"
const profile = (id = PROFILE) => profiles.find(p => p.id === id);
const PROFILE_KINDS = { mail: "email template", template: "task template", list: "contact list" };

async function loadProfiles() {
  const { data } = await api("GET", "/api/profiles").catch(() => ({}));
  if (!data?.profiles) return;
  profiles = data.profiles;
  const p = profile(); if (!p) return;
  const el = $("#profileBtn");
  el.innerHTML = `<span class="gdot" style="background:${esc(p.color)}"></span><span class="pn">${esc(p.name)}</span>${ICON.chevron}`;
  el.hidden = false;
  document.title = profiles.length > 1 ? `${p.name} · Taskwise` : "Taskwise";
}

async function goToProfile(id) {
  await flush();
  if (dirty || saving) { toast("Not switched: the last change isn't saved yet."); return; }
  clearTimeout(settingsTimer);
  settings.profile = id;
  await api("PUT", "/api/settings", settings).catch(() => {});
  location.href = `/?profile=${id}`;
}

$("#profileBtn").onclick = async e => {
  const at = e.currentTarget;
  await loadProfiles();   // another tab may have added one
  const p = profile(); if (!p) return;
  popMenu(at, `<div class="menu-label">Profiles</div>
    ${profiles.map(x => `<button data-go="${x.id}" class="${x === p ? "on" : ""}"><span class="gdot" style="background:${esc(x.color)}"></span><span class="pn">${esc(x.name)}</span>${x === p ? ICON.check : ""}</button>`).join("")}
    <hr><button data-m="new">${ICON.plusSm} New profile…</button>
    <button data-m="edit">${ICON.edit} Rename or recolour “${esc(p.name)}”…</button>
    ${p.id === "main" ? "" : `<button data-m="delete" class="danger">${ICON.x} Delete “${esc(p.name)}”…</button>`}`, d => {
    if (d.go) { if (d.go !== PROFILE) goToProfile(d.go); return; }
    if (d.m === "new") editProfile(null);
    else if (d.m === "edit") editProfile(p);
    else if (d.m === "delete") deleteProfile(p);
  });
};

function editProfile(p) {
  let color = p?.color || PALETTE.find(c => !profiles.some(x => x.color === c)) || PALETTE[0];
  const o = modal(`<h3>${p ? "Edit profile" : "New profile"}</h3>
    ${p ? "" : `<div class="muted">It starts empty, with its own boards, tasks, notes, contacts, links, templates and tags. You can move things to it from their menus.</div>`}
    <label class="f">Name<input type="text" id="pName" maxlength="60" placeholder="Work, Personal…" value="${esc(p?.name || "")}"></label>
    <div id="pColors">${colorRow(color)}</div>
    <div id="pErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="pNo">Cancel</button><button class="primary" id="pOk">${p ? "Save" : "Create and open"}</button></div>`, "small");
  $("#pName", o).focus(); $("#pName", o).select();
  $("#pColors", o).onclick = e => { const c = e.target.closest("[data-color]"); if (c) { color = c.dataset.color; $("#pColors", o).innerHTML = colorRow(color); } };
  $("#pNo", o).onclick = closeModal;
  const ok = async () => {
    const { status, data } = await api(p ? "PUT" : "POST", p ? `/api/profiles/${p.id}` : "/api/profiles", { name: $("#pName", o).value.trim(), color });
    if (status !== 200) { $("#pErr", o).textContent = data.error || "Couldn't save it."; return; }
    closeModal();
    if (p) loadProfiles(); else goToProfile(data.profile.id);
  };
  $("#pOk", o).onclick = ok;
  $("#pName", o).onkeydown = e => { if (e.key === "Enter") ok(); };
}

function deleteProfile(p) {
  const n = (c, one) => `${c} ${one}${c === 1 ? "" : "s"}`;
  confirmBox(`Delete the profile “${esc(p.name)}”?`, `It has ${n(ws.boards.length, "board")}, ${n(ws.notes.length, "task")}, ${n(ws.infoNotes.length, "note")} and ${n(ws.contacts.length, "contact")}. To keep any of them, move them to another profile first. The app can't undo this, but the file stays in your data folder, renamed to <code>board-${esc(p.id)}.deleted.json</code>.`, "Delete", async () => {
    await flush();
    const { status, data } = await api("DELETE", `/api/profiles/${p.id}`);
    if (status !== 200) { toast(esc(data.error || "Couldn't delete it."), 7000); return; }
    dirty = false;
    localStorage.removeItem(CHAT_KEY);
    if (settings.uis) delete settings.uis[p.id];
    goToProfile("main");
  });
}

// ---------- moving things to another profile ----------

// the item in a thing's menu; nothing while there's only one profile
const profileMenuItem = () => profiles.length > 1 ? `<button data-m="profile">${ICON.dep} Move to profile…</button>` : "";

// what goes along, said in the dialog
const PROFILE_TAKES = {
  group: "Its boards go with their tasks, notes and links.",
  board: "It goes with its tasks, notes and links.",
  section: "It goes with its tasks and the notes attached to them.",
  task: "It goes with its subtasks and the notes attached to it.",
  folder: "It goes with its subfolders and links.",
  list: "Its people go with it. Those also used elsewhere in this profile stay here too.",
};
const PROFILE_SHARES = ["group", "board", "section", "task", "note", "template", "mail"];   // have contacts, tags or links

async function toProfile(kind, id, name, boardName = "") {
  const others = profiles.filter(p => p.id !== PROFILE);
  const onBoard = ["section", "task", "link", "folder", "note"].includes(kind);
  const what = PROFILE_KINDS[kind] || kind;
  const o = modal(`<h3>Move “${esc(name)}” to another profile</h3>
    <label class="f">Profile<select id="tpTo">${others.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
    ${onBoard ? `<label class="f">Board there<select id="tpBoard" disabled></select></label>` : ""}
    <div class="muted">${[PROFILE_TAKES[kind], PROFILE_SHARES.includes(kind) ? "The contacts and tags it uses are copied there if they're missing." : ""].filter(Boolean).join(" ")}</div>
    <div id="tpErr" class="due-preview bad"></div>
    <div class="foot"><div class="spacer"></div><button id="tpNo">Cancel</button><button id="tpCopy" title="Leave this ${what} here too">Copy</button><button class="primary" id="tpMove">Move</button></div>`, "small");
  const buttons = $$("#tpCopy, #tpMove", o), err = $("#tpErr", o), pick = $("#tpBoard", o);
  const newName = boardName || "New board";
  let asked = 0;
  const loadBoards = async () => {
    const mine = ++asked;
    err.textContent = "";
    buttons.forEach(b => { b.disabled = true; });
    if (pick) {
      const { status, data } = await api("GET", `/api/profiles/${$("#tpTo", o).value}/boards`);
      if (mine !== asked) return;
      if (status !== 200) { err.textContent = data.error || "Couldn't read that profile."; return; }
      const groups = new Map();
      for (const b of data.boards) { if (!groups.has(b.group)) groups.set(b.group, []); groups.get(b.group).push(b); }
      pick.innerHTML = (kind === "note" ? `<option value="">No board</option>` : "")
        + [...groups].map(([g, bs]) => `<optgroup label="${esc(g)}">${bs.map(b => `<option value="${esc(b.id)}">${esc(b.name)}${b.asleep ? " (hibernating)" : ""}</option>`).join("")}</optgroup>`).join("")
        + (kind === "note" ? "" : `<option value="+">New board “${esc(newName)}”</option>`);
      // the board of the same name there, else (a note) none, else the first awake one
      const same = data.boards.find(b => boardName && b.name.trim().toLowerCase() === boardName.trim().toLowerCase());
      pick.value = same?.id || (kind === "note" ? "" : data.boards.find(b => !b.asleep)?.id || "+");
      pick.disabled = false;
    }
    buttons.forEach(b => { b.disabled = false; });
  };
  $("#tpTo", o).onchange = loadBoards;
  $("#tpNo", o).onclick = closeModal;
  const go = async copy => {
    buttons.forEach(b => { b.disabled = true; });
    const to = profile($("#tpTo", o).value), board = pick?.value || "";
    await flush();
    if (dirty || saving) { err.textContent = "The last change isn't saved yet. Try again."; buttons.forEach(b => { b.disabled = false; }); return; }
    const { status, data } = await api("POST", "/api/transfer", { to: to.id, kind, id, copy, rev, board: board === "+" ? null : board, new_board: newName }).catch(() => ({ status: 0, data: {} }));
    if (status !== 200) { err.textContent = data.error || "Couldn't do it - is taskwise still running?"; buttons.forEach(b => { b.disabled = false; }); return; }
    closeModal();
    if (!copy) await loadBoard();
    const n = (c, one) => c ? `${c} ${one}${c === 1 ? "" : "s"}` : "";
    const along = [kind === "task" ? "" : n(data.tasks, "task"), kind === "note" ? "" : n(data.notes, "note")].filter(Boolean).join(", ");
    const t = toast(`${copy ? "Copied" : "Moved"} “${esc(name)}” to ${esc(to.name)}${along ? `, with ${along}` : ""}.${data.taken_off ? ` It was also taken off ${n(data.taken_off, "thing")} that stayed here.` : ""}
      <button data-t="undo">Undo</button> <button data-t="go">Open ${esc(to.name)}</button>`, 10000);
    $('[data-t="go"]', t).onclick = () => goToProfile(to.id);
    $('[data-t="undo"]', t).onclick = async () => {
      await flush();
      const r = await api("POST", "/api/transfer/undo", { undo: data.undo }).catch(() => ({ status: 0, data: {} }));
      if (r.status !== 200) { toast(esc(r.data.error || "Couldn't undo it."), 7000); return; }
      if (!copy) await loadBoard();
      toast("Undone.", 2000);
    };
  };
  $("#tpCopy", o).onclick = () => go(true);
  $("#tpMove", o).onclick = () => go(false);
  await loadBoards();
}

// a right-click on a template's card: templates have no menu of their own
document.addEventListener("contextmenu", e => {
  const el = e.target.closest?.("#main [data-tpl], #main [data-mtpl]");
  if (!el || e.target.closest("a") || profiles.length < 2) return;
  const mail = !!el.dataset.mtpl;
  const t = (mail ? ws.mailTemplates : ws.templates).find(x => x.id === (el.dataset.mtpl || el.dataset.tpl)); if (!t) return;
  e.preventDefault();
  popMenu({ getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) },
    `<button data-m="open">${ICON.edit} Open</button>${profileMenuItem()}<hr><button data-m="delete" class="danger">${ICON.x} Delete</button>`, d => {
      if (d.m === "open") (mail ? showMailTemplate : showTemplate)(t);
      else if (d.m === "profile") toProfile(mail ? "mail" : "template", t.id, t.title);
      else if (d.m === "delete") deleteTemplate(t, mail);
    });
});

loadProfiles();
