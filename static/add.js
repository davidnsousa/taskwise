// Add: a task, a note, contacts or a link, or Ask AI, with the app's own
// editors. The Add button (or +) opens it here; `taskwise --add` (capture.py)
// opens the app at /add?c=<token> in a small GTK window, where only this
// shows (the page is in popup mode, POPUP in app.js) and closing the editor
// closes the window. The text selected in another app fills the editor, and
// what it likely is picks the tab. Needs people.js (parseContacts).
"use strict";

// what the text likely is: an address alone is a link, a list of emails is
// contacts, anything else a task
function addGuess(text, people) {
  if (!text) return "task";
  if (!/\s/.test(text) && (/^(https?:\/\/|www\.)\S+$/i.test(text) || /^(~?\/)\S+/.test(text))) return "link";
  const lines = text.split("\n").filter(l => l.trim());
  if (people.length && (/\t/.test(text) || (people.length >= lines.length - 1 && people.every(r => r.email) && text.length < people.length * 90))) return "contact";
  return "task";
}
// the first line is the title; a paragraph gets its start, and stays whole in the text
function addSplit(text) {
  const [first, ...rest] = text.split("\n");
  const title = first.replace(/^\s*(#+|[-*•]|\d+[.)])\s+/, "").replace(/^\[[ xX]\]\s+/, "").trim();
  if (title.length <= 120) return { title, body: rest.join("\n").trim() };
  return { title: title.slice(0, 80).replace(/\s+\S*$/, "") + "…", body: text };
}

const ADD_KINDS = [["task", "Task"], ["note", "Note"], ["contact", "Contact"], ["link", "Link"], ["ai", "Ask AI"]];
let adding = null;   // { text, people, kind, made: the task or note made for it }

function openAdd(raw = "") {
  const text = String(raw).replace(/\r\n?/g, "\n").trim();
  // in running text what's around an address isn't a name
  const people = parseContacts(text).rows.map(r => ({ ...r, name: r.name.length <= 60 && r.name.split(" ").length <= 6 ? r.name : "" }));
  adding = { text, people, kind: null, made: null };
  addAs(!text && !POPUP && ui.view === "notes" ? "note" : addGuess(text, people));
}

// the board a task or link goes to: the one the app would pick, or a new "Inbox"
function addTarget() {
  const b = newTaskBoard();
  if (b) return b;
  const g = ws.groups[0] || newGroup("Boards");
  const inbox = { id: uid(), groupId: g.id, name: "Inbox", color: PALETTE[ws.boards.length % PALETTE.length], bookmarks: [], sections: [], bookmarksOpen: false };
  ws.boards.push(inbox);
  return inbox;
}

function addAs(kind) {
  const s = adding;
  if (!s) return;
  // the task or note made for the tab left is dropped
  const m = s.made;
  s.made = null;
  if (m?.kind === "task" && ws.notes.includes(m.x)) ws.notes = ws.notes.filter(x => x !== m.x);
  if (m?.kind === "note" && ws.infoNotes.includes(m.x)) dropInfo(m.x);
  if (m) { save(); render(); }
  closeModal();
  if (chat.open && kind !== "ai") toggleChat(false);
  s.kind = kind;
  paintAddBar();
  const { text, people } = s;
  const { title, body } = addSplit(text);
  if (kind === "task") {
    const b = addTarget();
    const n = { id: uid(), boardId: b.id, sectionId: sectionOn(b, ui.section, null), title, body, tags: [], due: null, links: [], created: nowSec(), updated: nowSec() };
    placeAtStart(n);
    s.made = { kind, x: n };
    // kept once something is typed (the editor saves then); empty, it's dropped on closing
    if (text) { save(); render(); }
    openNote(n, { fresh: true });
  } else if (kind === "note") {
    const x = makeInfo({ title, body, boardId: (ui.view === "notes" && boardById(infoFilter.board)?.id) || null });   // on the board Notes shows
    s.made = { kind, x };
    if (text) save();
    openInfo(x, { fresh: true });
  } else if (kind === "contact") {
    const one = people.length === 1 && !people[0].note && !Object.keys(people[0].fields || {}).length ? people[0] : null;
    if (one || !people.length) editContact(null, one ? { name: one.name, email: one.email } : { name: text.length <= 60 && looksLikeName(text) ? text : "" });
    else {
      // several, or with more than a name and an email: the editor's paste box reads them
      editContact(null);
      const ta = $("#cbPaste");
      if (ta) { ta.value = text; ta.dispatchEvent(new Event("input", { bubbles: true })); }
    }
  } else if (kind === "link") {
    editBookmark(addTarget(), null);
    const url = text.match(/https?:\/\/[^\s<>"']+/i)?.[0].replace(/[).,;:!?\]]+$/, "") || (/\s/.test(text) ? "" : text);
    if ($("#bmUrl")) $("#bmUrl").value = url;
  } else if (kind === "ai") {
    chat.about = text ? { kind: "selection", text, label: text.slice(0, 60).replace(/\s+/g, " ") + (text.length > 60 ? "…" : "") } : null;
    if (!chat.open) toggleChat(true); else renderChat();
    paintAbout();
    $("#chatIn")?.focus();
  }
  if (POPUP) document.title = "Add to Taskwise";
}

// the tabs above the editor; in the app they go once the editor closes
function paintAddBar() {
  const bar = $("#addBar");
  bar.hidden = !adding;
  if (!adding) return;
  bar.innerHTML = `<div class="seg" role="group" aria-label="What to add">${ADD_KINDS.map(([k, label]) =>
    `<button data-add="${k}" class="${adding.kind === k ? "on" : ""}">${label}</button>`).join("")}</div>`;
}
document.getElementById("addBar").addEventListener("click", e => {
  const k = e.target.closest("[data-add]")?.dataset.add;
  if (k && k !== adding?.kind) addAs(k);
});
document.getElementById("addBar").addEventListener("mousedown", e => e.preventDefault());   // the editor keeps the focus

// the editor (or, in popup mode, the chat) closed: done. Checked once the
// DOM settles, so one editor giving way to another (a tab, a confirm) isn't
async function addDone() {
  if (!adding || $(".overlay") || (POPUP && chat.open)) return;
  adding = null;
  paintAddBar();
  if (!POPUP) return;
  await flush();
  const host = window.webkit?.messageHandlers?.taskwise;
  if (host) host.postMessage("close"); else window.close();
}
new MutationObserver(() => { addDone(); fitPopup(); }).observe(document.body, { childList: true });

// the popup's window takes the size of the editor in it, as it is in the app:
// its width (measured with room to spare, as the app gives it) and its
// height, growing as the text does. capture.py resizes the GTK window.
let fitSeen = null, fitLast = "";
const fitObserver = new ResizeObserver(() => fitPopup());
function fitPopup() {
  if (!POPUP) return;
  const m = $(".overlay > .modal");
  if (!m) return;
  if (m !== fitSeen) { fitObserver.disconnect(); fitObserver.observe(m); fitSeen = m; }
  document.body.classList.add("fit-measure");
  const w = Math.ceil(m.getBoundingClientRect().width);
  document.body.classList.remove("fit-measure");
  const h = Math.ceil($("#addBar").getBoundingClientRect().height + m.scrollHeight);
  const size = `${w} ${h}`;
  if (size === fitLast) return;
  fitLast = size;
  const host = window.webkit?.messageHandlers?.taskwise;
  if (host) host.postMessage(`size ${size}`);
  else try { window.resizeTo(w + outerWidth - innerWidth, Math.min(h + outerHeight - innerHeight, screen.availHeight - 40)); } catch {}
}
new MutationObserver(() => addDone()).observe(document.getElementById("chat"), { attributes: true, attributeFilter: ["hidden"] });

document.getElementById("addBtn").onclick = () => openAdd();
document.addEventListener("keydown", e => {
  if (e.key !== "+" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches("input, textarea, select, [contenteditable]") || $(".overlay")) return;
  e.preventDefault();
  openAdd();
});

// /add?c=<token>: the popup of taskwise --add (called once the board is loaded)
async function startAdd() {
  if (!POPUP) return;
  const token = new URLSearchParams(location.search).get("c") || "";
  const { data } = token ? await api("GET", `/api/capture/${encodeURIComponent(token)}`).catch(() => ({})) : {};
  openAdd(data?.text || "");
}
