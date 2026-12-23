// taskwise - groups of boards (columns) with sections and tasks, plus a table
// view, over one board.json (see main.py).
//
// Each group and each board can be:
//   collapsed   - stays in place, folded to a narrow strip
//   hibernating - put to sleep: gone from everything (board, table, search,
//                 filters, counts) until you wake it from the sidebar
"use strict";

const PALETTE = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#64748b", "#84cc16", "#f97316"];
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const nowSec = () => Math.floor(Date.now() / 1000);

// small line icons (stroke = currentColor), so nothing depends on emoji fonts
const svg = (d, w = 16) => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  plusSm: svg('<path d="M12 5v14M5 12h14"/>', 14),
  more: svg('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
  up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 13),
  down: svg('<path d="M12 5v14M6 13l6 6 6-6"/>', 13),
  chevron: svg('<path d="m9 6 6 6-6 6"/>', 14),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 13),
  edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 14),
  x: svg('<path d="M18 6 6 18M6 6l12 12"/>', 14),
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>', 14),
  check: svg('<path d="M20 6 9 17l-5-5"/>', 12),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 12),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>', 12),
  flag: svg('<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>', 12),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 14),
  flame: svg('<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.4 1.3-3.9 2.5-5 .3 1.6 1 2.6 2 3 0-3 .2-5.6.5-8z"/>', 14),
  tasks: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>', 12),
  link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>', 12),
  grip: svg('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>', 14),
  bookmark: svg('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>', 13),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>', 14),
  user: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>', 14),
  users: svg('<circle cx="9" cy="8.5" r="3"/><path d="M3 19.5c.6-3 2.9-4.8 6-4.8s5.4 1.8 6 4.8"/><path d="M16 5.6a3 3 0 0 1 0 5.8M17.5 14.9c1.9.6 3.1 2.2 3.5 4.6"/>', 14),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', 14),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 14),
  file: svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>', 14),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', 14),
  note: svg('<path d="M5 3h14a2 2 0 0 1 2 2v9l-7 7H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 21v-7h7"/>', 13),
  pin: svg('<path d="M12 16v5"/><path d="M9 3h6l-.8 6.5L17 13v3H7v-3l2.8-3.5z"/>', 14),
  dep: svg('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H13a3 3 0 0 1 3 3v6.5"/><path d="m13 13 3 3 3-3"/>', 12),
  archive: svg('<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>', 14),
  fold: svg('<path d="M4 12h6m0 0-3-3m3 3-3 3M20 12h-6m0 0 3-3m-3 3 3 3"/>', 14),
  unfold: svg('<path d="M10 12H3m0 0 3-3m-3 3 3 3M14 12h7m0 0-3-3m3 3-3 3"/>', 14),
};

let ws = { groups: [], boards: [], notes: [], tags: [] };   // the whole board.json
let rev = null;
let settings = {};
const DEFAULT_UI = { view: "board", q: "", tags: {}, due: "all", board: "", section: "", bookmark: null, sort: { key: "due", dir: 1 }, order: "manual", showDone: false, vopt: {} };
let ui = structuredClone(DEFAULT_UI);

// the profile this page shows (profiles.js), said on every request
const PROFILE = new URLSearchParams(location.search).get("profile") || "main";
// /add: the popup of taskwise --add, a small window showing only Add (add.js)
const POPUP = location.pathname === "/add";
document.body.classList.toggle("popup", POPUP);
const forProfile = url => `${url}${url.includes("?") ? "&" : "?"}profile=${encodeURIComponent(PROFILE)}`;

// ---------- server ----------

async function api(method, url, body) {
  const res = await fetch(forProfile(url), { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (data.no_profile) { dirty = false; location.href = "/"; }   // deleted elsewhere: the server picks another
  return { status: res.status, data };
}

// undoStep: the AI chat changed the board (chat.js). true keeps the history
// and makes the version before it one undo step; "same" keeps the history
// with no new step (a later change in the same chat answer).
async function loadBoard({ undoStep = false } = {}) {
  const { status, data } = await api("GET", "/api/board");
  if (status === 409) { location.reload(); return; }   // no folder yet -> setup page
  if (status !== 200) { setStatus(data.error || "can't read board", true); return; }
  const before = undoBase;
  ws = data.board;
  rev = data.rev;
  if (undoStep && before !== null) {
    if (undoStep === true) { undoPast.push(before); if (undoPast.length > UNDO_MAX) undoPast.shift(); }
    undoFuture = []; undoBase = null;
  } else { undoPast = []; undoFuture = []; undoBase = null; }   // the history was of another version
  ws.groups ||= []; ws.boards ||= []; ws.notes ||= []; ws.tags ||= []; ws.contacts ||= []; ws.contactLists ||= []; ws.templates ||= []; ws.mailTemplates ||= []; ws.infoNotes ||= [];
  // notes done before taskwise kept doneAt: their last edit is the best guess
  // (usually the moment they were marked done); 1 = "long ago" when unknown
  // (an earlier version wrote 1 for all of them, so 1 is redone too)
  for (const n of ws.notes) if (isDone(n) && (!n.doneAt || n.doneAt === 1)) n.doneAt = n.updated || 1;
  let changed = false;
  // boards from the first version used pastel defaults; swap those for the
  // current palette (colours you picked yourself are left alone)
  const OLD = { "#7dd3fc": "#3b82f6", "#cba6f7": "#8b5cf6", "#a6e3a1": "#10b981", "#f9e2af": "#eab308", "#fab387": "#f97316",
    "#f38ba8": "#ef4444", "#94e2d5": "#06b6d4", "#b4befe": "#6366f1", "#f5c2e7": "#ec4899", "#bac2de": "#64748b" };
  for (const x of [...ws.tags, ...ws.boards, ...ws.groups]) if (OLD[x.color]) { x.color = OLD[x.color]; changed = true; }
  // every board belongs to an existing group
  for (const b of ws.boards) {
    b.sections ||= [];
    for (const f of bmFolders(b)) if (f.parentId && !bmFolder(b, f.parentId)) { f.parentId = null; changed = true; }
    for (const x of b.bookmarks || []) if (x.folderId && !bmFolder(b, x.folderId)) { x.folderId = null; changed = true; }
    if (!group(b.groupId)) { b.groupId = (ws.groups[0] || newGroup("General")).id; changed = true; }
  }
  for (const n of ws.notes) if (n.sectionId && !section(boardOf(n), n.sectionId)) { n.sectionId = null; changed = true; }
  for (const x of ws.infoNotes) if (x.boardId && !boardById(x.boardId)) { x.boardId = null; changed = true; }
  // hiding boards and groups was dropped (collapse and hibernate cover it):
  // anything hidden comes back
  for (const x of [...ws.groups, ...ws.boards]) if ("hidden" in x) { delete x.hidden; changed = true; }
  // ticked subtasks are kept apart from the text (n.doneTicks)
  for (const n of ws.notes) if (takeTicks(n)) changed = true;
  if (data.board.version !== 2) { ws.version = 2; changed = true; }
  const merged = mergeDuplicateBookmarks();
  if (merged) changed = true;
  if (sinkDone()) changed = true;
  render();
  if (merged) toast(`Merged ${merged} duplicate link${merged === 1 ? "" : "s"} — tasks that linked them now share one.`, 7000);
  if (changed) save();
  undoBase = JSON.stringify(ws);   // where undo stops: the board as loaded
}

// ---------- undo / redo (Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y) ----------
// Every change to the board goes through save(), which keeps the state from
// before it. Saves less than a second apart (typing in a task, a drag) are
// one step. Loading the board (at start, or changed on disk) starts afresh.
const UNDO_MAX = 100;
let undoPast = [], undoFuture = [], undoBase = null, undoAt = 0;
function remember() {
  const now = JSON.stringify(ws);
  if (undoBase === null || now === undoBase) { undoBase = now; return; }
  if (Date.now() - undoAt > 1000) {
    undoPast.push(undoBase);
    if (undoPast.length > UNDO_MAX) undoPast.shift();
  }
  undoAt = Date.now();
  undoFuture = [];
  undoBase = now;
}
function undo(redo = false) {
  const from = redo ? undoFuture : undoPast, to = redo ? undoPast : undoFuture;
  if (!from.length) { toast(redo ? "Nothing to redo." : "Nothing to undo."); return; }
  to.push(undoBase);
  undoBase = from.pop();
  undoAt = 0;
  const now = new Map(ws.infoNotes.map(x => [x.id, x]));
  ws = JSON.parse(undoBase);
  for (const x of ws.infoNotes) if (now.has(x.id)) for (const k of ["runs", "paused"]) {   // not undone (saveRuns)
    const v = now.get(x.id)[k];
    if (v) x[k] = v; else delete x[k];
  }
  undoBase = JSON.stringify(ws);
  closeMenu();
  save(); render();
  toast(redo ? "Redone." : "Undone.", 2000);
}
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k !== "z" && k !== "y") return;
  // text fields keep their own undo; an open dialog or task works on its own copy
  if (e.target.matches?.("input, textarea, select, [contenteditable]") || $(".overlay")) return;
  e.preventDefault();
  undo(k === "y" || e.shiftKey);
});

let saveTimer = null, saving = false, dirty = false;
function save() {
  stampDone();   // may add the next round of a repeating task
  sinkDone();
  remember();
  queueSave();
}
// what a script printed (scripts.js): saved, but not a step for Ctrl+Z
function saveRuns() {
  undoBase = JSON.stringify(ws);
  queueSave();
}
function queueSave() {
  dirty = true;
  setStatus("unsaved…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 350);
}
async function flush(force = false) {
  clearTimeout(saveTimer);
  if (!dirty && !force) return;
  if (saving) { saveTimer = setTimeout(() => flush(force), 200); return; }
  saving = true;
  dirty = false;
  setStatus("saving…");
  try {
    const { status, data } = await api("PUT", "/api/board", { board: ws, rev, force });
    if (status === 200) { rev = data.rev; setStatus("saved"); }
    else if (status === 409) { dirty = true; $("#conflict").classList.add("show"); setStatus("not saved", true); }
    else { dirty = true; setStatus(data.error || "save failed", true); }
  } catch {
    dirty = true; setStatus("save failed - offline?", true);
  } finally { saving = false; }
}
$("#takeTheirs").onclick = async () => { $("#conflict").classList.remove("show"); dirty = false; await loadBoard(); setStatus("loaded from disk"); };
$("#keepMine").onclick = async () => { $("#conflict").classList.remove("show"); await flush(true); };

// pick up changes made elsewhere (synced folder, another tab) when nothing is pending here
async function checkExternal() {
  if (dirty || saving || $("#conflict").classList.contains("show") || colDrag?.started) return;
  try {
    const { data } = await api("GET", "/api/rev");
    if (data.rev && data.rev !== rev && !dirty && !saving && !$(".overlay")) await loadBoard();
  } catch {}
}
window.addEventListener("focus", checkExternal);
setInterval(checkExternal, 20000);
window.addEventListener("beforeunload", e => { if (dirty) { flush(); e.preventDefault(); } });

function setStatus(text, err = false) {
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("err", err);
}

let settingsTimer = null;
function saveSettings() {
  if (POPUP) return;   // the popup leaves the app's view and filters as they are
  const mine = { view: ui.view, q: ui.q, tags: ui.tags, due: ui.due, board: ui.board, section: ui.section, sort: ui.sort, order: ui.order, showDone: ui.showDone, vopt: ui.vopt };
  if (PROFILE === "main") settings.ui = mine; else (settings.uis ||= {})[PROFILE] = mine;   // each profile keeps its own view and filters
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => api("PUT", "/api/settings", settings), 400);
}
// darkest first; base is the end each one builds on (see app.css)
const THEMES = [
  { id: "dark", name: "Midnight", base: "dark", swatch: "#121418" },
  { id: "dim", name: "Dim", base: "dark", swatch: "#22272e" },
  { id: "dusk", name: "Dusk", base: "dark", swatch: "#3e4654" },
  { id: "mist", name: "Mist", base: "light", swatch: "#d8dce2" },
  { id: "paper", name: "Paper", base: "light", swatch: "#f4f0e8" },
  { id: "light", name: "Light", base: "light", swatch: "#ffffff" },
];
const themeOf = id => THEMES.find(t => t.id === id) || THEMES[0];

function applyLook() {
  const th = themeOf(settings.theme);
  document.documentElement.dataset.theme = th.base;
  if (th.id === th.base) delete document.documentElement.dataset.shade;
  else document.documentElement.dataset.shade = th.id;
  const tb = $("#themeBtn");
  if (tb) { tb.innerHTML = th.base === "light" ? ICON.sun : ICON.moon; tb.title = `Theme: ${th.name}`; }
  document.documentElement.style.setProperty("--ui-scale", settings.scale || 1);
  document.documentElement.style.setProperty("--col-min", `${settings.colMin || 280}px`);
  document.body.classList.toggle("sidebar-open", !!settings.sidebar);
  document.body.classList.toggle("view-keys", settings.viewKeys !== false);
}
// each view button says its key, "Board (1)"; Settings can hide them
$$("#viewSeg button[data-key]").forEach(b => b.insertAdjacentHTML("beforeend", `<span class="vkey"> (${b.dataset.key.toUpperCase()})</span>`));

function toast(html, ms = 5000) {
  const t = $("#toast");
  t.innerHTML = html;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), ms);
  return t;
}

// ---------- lookups and states ----------

const group = id => ws.groups.find(g => g.id === id);
const boardById = id => ws.boards.find(b => b.id === id);
const boardOf = n => boardById(n.boardId);
const section = (b, id) => (b?.sections || []).find(s => s.id === id);
const note = id => ws.notes.find(n => n.id === id);
const tagInfo = name => ws.tags.find(t => t.name === name) || { name, color: "#64748b" };
const boardsIn = g => ws.boards.filter(b => b.groupId === g.id);
function bookmark(id) {
  for (const b of ws.boards) { const x = (b.bookmarks || []).find(x => x.id === id); if (x) return { b: x, board: b }; }
  return null;
}
// one bookmark per address: "https://Example.org/" and "example.org" are the
// same link, so adding it again links the bookmark that's already there
function urlKey(u) {
  if (isLocal(u)) return u.replace(/\/+$/, "/");
  try {
    const x = new URL(u);
    const host = x.hostname.toLowerCase().replace(/^www\./, "");
    const port = x.port && !((x.protocol === "http:" && x.port === "80") || (x.protocol === "https:" && x.port === "443")) ? ":" + x.port : "";
    const path = x.pathname.replace(/\/+$/, "");
    return `${x.protocol === "http:" ? "https:" : x.protocol}//${host}${port}${path}${x.search}${x.hash}`;
  } catch { return (u || "").trim(); }
}
// the bookmark for this address, if there is one: this board's first, then
// any other board's (skip = a bookmark id to leave out, e.g. the one being edited)
function findBookmarkByUrl(url, preferBoard, skip = null) {
  const k = urlKey(url);
  const boards = [preferBoard, ...ws.boards.filter(b => b !== preferBoard)].filter(Boolean);
  for (const b of boards) { const x = (b.bookmarks || []).find(y => y.id !== skip && urlKey(y.url) === k); if (x) return { b: x, board: b }; }
  return null;
}
const bmWhere = f => `${esc(f.board.name)}${f.b.folderId ? " › " + esc(folderPath(f.board, f.b.folderId).join(" › ")) : ""}`;
// add bookmarks to a board, skipping addresses that are bookmarked already;
// returns how many were skipped
function addBookmarks(b, items, folderId = null) {
  b.bookmarks ||= [];
  let skipped = 0;
  for (const it of items) {
    if (findBookmarkByUrl(it.url, b)) { skipped++; continue; }
    b.bookmarks.push({ id: uid(), url: it.url, title: it.title, folderId });
  }
  return skipped;
}
const skippedMsg = n => (n ? ` ${n} already in Links, not added again.` : "");

// merge bookmarks that point to the same address (made before taskwise checked
// for that): keep the first, point every note's link at it. Returns true if
// anything changed.
function mergeDuplicateBookmarks() {
  const keep = new Map(), remap = new Map();
  for (const b of ws.boards) {
    b.bookmarks = (b.bookmarks || []).filter(x => {
      const k = urlKey(x.url);
      const first = keep.get(k);
      if (!first) { keep.set(k, x); return true; }
      remap.set(x.id, first.id);
      return false;
    });
  }
  if (!remap.size) return 0;
  for (const n of [...holders(), ...ws.templates]) if (n.links?.length) n.links = [...new Set(n.links.map(id => remap.get(id) || id))];
  return remap.size;
}

// bookmark folders: b.bmFolders = [{ id, name, parentId, collapsed }] and
// each bookmark's folderId (null = top level); folders can nest
const bmFolders = b => (b.bmFolders ||= []);
const bmFolder = (b, id) => (b.bmFolders || []).find(f => f.id === id);
function folderPath(b, id) {
  const out = [];
  for (let f = bmFolder(b, id), guard = 0; f && guard < 50; f = bmFolder(b, f.parentId), guard++) out.unshift(f.name);
  return out;
}
function folderDescendants(b, id) {
  const set = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of bmFolders(b)) if (f.parentId && set.has(f.parentId) && !set.has(f.id)) { set.add(f.id); grew = true; }
  }
  return set;
}
const bmCountIn = (b, id) => { const set = folderDescendants(b, id); return (b.bookmarks || []).filter(x => set.has(x.folderId)).length; };
const isDone = n => (n.tags || []).includes("done");
// a board's archive holds its done notes and any note put there by hand
// (n.archived); archived notes stay out of the sections and the other views
const inArchive = n => isDone(n) || !!n.archived;
function setArchived(n, on) {
  if (on) n.archived = true;
  else { delete n.archived; if (isDone(n)) n.tags = n.tags.filter(t => t !== "done"); }
  n.updated = nowSec();
  placeAtEnd(n);
}
// marking a note done also drops the tags that only matter while it's open
const OPEN_ONLY_TAGS = ["urgent", "waiting"];
function markDone(n) {
  n.tags = (n.tags || []).filter(t => !OPEN_ONLY_TAGS.includes(t));
  if (!n.tags.includes("done")) { ensureTags(["done"]); n.tags.push("done"); }
}
const notesLinkedTo = bmId => ws.notes.filter(n => (n.links || []).includes(bmId));
const asleep = b => !b || b.hibernated || group(b.groupId)?.hibernated;
const awakeNotes = () => ws.notes.filter(n => !asleep(boardOf(n)));

function newGroup(name) {
  const g = { id: uid(), name, color: PALETTE[(ws.groups.length + 7) % PALETTE.length] };
  ws.groups.push(g);
  return g;
}
let HOME = "";   // from /api/config, to turn ~/… into a full path
const fileUrl = (path, folder = false) =>
  "file://" + path.replace(/\/+$/, "").split("/").map(encodeURIComponent).join("/") + (folder ? "/" : "");
const isLocal = u => /^file:/i.test(u || "");
const pathOf = u => { try { return decodeURIComponent(new URL(u).pathname); } catch { return u; } };
const isFolderUrl = u => /\/$/.test(u) || !/\.[^/.]{1,8}$/.test(pathOf(u));
const baseName = u => pathOf(u).replace(/\/+$/, "").split("/").pop() || "/";
function safeUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  if (u.startsWith("~/") && HOME) u = HOME + u.slice(1);
  if (u.startsWith("/")) return fileUrl(u, u.endsWith("/"));
  if (/^(https?|file|mailto|ftp):/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return "";   // javascript: and friends
  return "https://" + u;
}
// the site's icon (fetched and cached by the server, see /api/favicon), with
// the given fallback icon shown when the site has none
const fav = (url, fallback = ICON.bookmark) => isLocal(url)
  ? `<span class="fav none local">${isFolderUrl(url) ? ICON.folder : ICON.file}</span>`
  : `<span class="fav"><img src="/api/favicon?url=${esc(encodeURIComponent(url))}" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('none')">${fallback}</span>`;
const hostOf = u => { if (isLocal(u)) return pathOf(u); try { return new URL(u).hostname.replace(/^www\./, "") || u; } catch { return u; } };

// insert note n at the end of (board, section) in the global note order
function placeAtEnd(n) {
  const i = ws.notes.indexOf(n);
  if (i >= 0) ws.notes.splice(i, 1);
  let at = -1;
  ws.notes.forEach((x, j) => { if (x.boardId === n.boardId && (x.sectionId || null) === (n.sectionId || null)) at = j; });
  if (at < 0) ws.notes.forEach((x, j) => { if (x.boardId === n.boardId) at = j; });
  ws.notes.splice(at < 0 ? ws.notes.length : at + 1, 0, n);
}

// insert note n at the top of (board, section) in the global note order
function placeAtStart(n) {
  const i = ws.notes.indexOf(n);
  if (i >= 0) ws.notes.splice(i, 1);
  let at = ws.notes.findIndex(x => x.boardId === n.boardId && (x.sectionId || null) === (n.sectionId || null));
  if (at < 0) at = ws.notes.findIndex(x => x.boardId === n.boardId);
  ws.notes.splice(at < 0 ? ws.notes.length : at, 0, n);
}

// done notes live at the bottom of their section: within each (board, section)
// the open notes come first, each group keeping its order. Done here in the
// saved order, not at render time, so dropping a card next to another still
// lands where it looks like it will. Returns true if anything moved.
function sinkDone() {
  const places = new Map();
  ws.notes.forEach((n, i) => {
    const key = `${n.boardId}|${n.sectionId || ""}`;
    if (!places.has(key)) places.set(key, []);
    places.get(key).push(i);
  });
  let moved = false;
  for (const slots of places.values()) {
    const list = slots.map(i => ws.notes[i]);
    const sorted = [...list.filter(n => !isDone(n)), ...list.filter(isDone)];
    sorted.forEach((n, j) => { if (n !== list[j]) { ws.notes[slots[j]] = n; moved = true; } });
  }
  return moved;
}

function ensureTags(names) {
  for (const name of names) {
    if (!ws.tags.some(t => t.name === name)) ws.tags.push({ name, color: PALETTE[ws.tags.length % PALETTE.length] });
  }
}

// ---------- filtering ----------

// archive: true is for the places that show done and archived tasks
// whatever Show done says (a board's Archive, Activity, Focus's Done today)
function matches(n, { archive = false } = {}) {
  const b = boardOf(n);
  if (asleep(b)) return false;
  if (n.archived && archive !== true) return false;
  if (isDone(n) && !ui.showDone && archive !== true) return false;
  if (ui.board && n.boardId !== ui.board) return false;
  if (ui.section && sectionKey(sectionName(n)) !== ui.section) return false;
  if (ui.bookmark && !(n.links || []).includes(ui.bookmark)) return false;
  // the one dropdown filters by due, or by deadline with a "dl:" in front
  if (ui.due.startsWith("dl:") ? !Due.inBucket(n.deadline, ui.due.slice(3)) : !Due.inBucket(n.due, ui.due)) return false;
  const tags = n.tags || [];
  for (const [t, mode] of Object.entries(ui.tags)) {
    if (mode === 1 && !tags.includes(t)) return false;
    if (mode === -1 && tags.includes(t)) return false;
  }
  if (ui.q) {
    const words = ui.q.toLowerCase().split(/\s+/).filter(Boolean);
    const sec = section(b, n.sectionId)?.name || "";
    const hay = `${n.title} ${n.body} ${(n.doneTicks || []).map(t => t.md).join(" ")} ${n.waitingFor || ""} ${tags.join(" ")} ${b?.name || ""} ${group(b?.groupId)?.name || ""} ${sec} ${linkText(n)} ${contactText(n)} ${infosOf(n).map(x => x.title).join(" ")}`.toLowerCase();
    if (!words.every(w => hay.includes(w))) return false;
  }
  return true;
}
// sections with the same name on different boards belong together in filters and sorting
const sectionName = n => section(boardOf(n), n.sectionId)?.name || "General";
const sectionKey = name => name.trim().toLowerCase();
// the order picked in the filter bar, for cards and rows on every view but
// Table (which sorts by its columns). "manual" is the order you drag them into;
// the others keep open notes before done ones.
const SORTS = { manual: "Manual order", due: "Due date", deadline: "Deadline", title: "Title A–Z", newest: "Newest first", oldest: "Oldest first", edited: "Recently edited" };
const SORT_CMP = {
  due: (a, b) => (a.due?.target || "9999").localeCompare(b.due?.target || "9999"),
  deadline: (a, b) => (a.deadline?.target || "9999").localeCompare(b.deadline?.target || "9999"),
  title: (a, b) => (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base", numeric: true }),
  newest: (a, b) => (b.created || 0) - (a.created || 0),
  oldest: (a, b) => (a.created || 0) - (b.created || 0),
  edited: (a, b) => (b.updated || 0) - (a.updated || 0),
};
function sortNotes(list) {
  const cmp = SORT_CMP[ui.order];
  if (!cmp) return list;
  return list.map((n, i) => ({ n, i })).sort((a, b) => isDone(a.n) - isDone(b.n) || cmp(a.n, b.n) || a.i - b.i).map(x => x.n);
}

// one wording for a view with nothing to show
function noTasksText() {
  if (!awakeNotes().length) return "No tasks yet.";
  if (filtersActive()) return "No tasks match the filters.";
  return "No open tasks.";
}

// the views that each part of the filter bar does something on
const SORT_VIEWS = ["board", "list", "agenda", "focus", "tags", "sections"];
const DONE_VIEWS = ["list", "table", "agenda", "tags", "sections", "graph", "bookmarks"];

const filtersActive = () => ui.q || ui.due !== "all" || ui.board || ui.section || ui.bookmark || Object.keys(ui.tags).length;

function boardOptions(selected, { includeAll = false, allowAsleep = false } = {}) {
  let html = includeAll ? `<option value="">All boards</option>` : "";
  for (const g of ws.groups) {
    const bs = boardsIn(g).filter(b => allowAsleep || !asleep(b) || b.id === selected);
    if (!bs.length) continue;
    html += `<optgroup label="${esc(g.name)}">` + bs.map(b =>
      `<option value="${b.id}" ${b.id === selected ? "selected" : ""}>${esc(b.name)}${asleep(b) ? " (hibernating)" : ""}</option>`).join("") + `</optgroup>`;
  }
  return html;
}

function renderFilters() {
  $("#search").value = ui.q;
  $("#dueFilter").value = ui.due;
  $("#sortPick").innerHTML = Object.entries(SORTS).map(([k, label]) => `<option value="${k}">Sort: ${label}</option>`).join("");
  $("#sortPick").value = SORTS[ui.order] ? ui.order : "manual";
  if (ui.board && (!boardById(ui.board) || asleep(boardById(ui.board)))) ui.board = "";
  $("#boardFilter").innerHTML = boardOptions(ui.board, { includeAll: true });
  $("#boardFilter").value = ui.board;
  // one entry per section name, however many boards have it
  const names = new Map();
  for (const n of awakeNotes()) { const nm = sectionName(n); if (!names.has(sectionKey(nm))) names.set(sectionKey(nm), nm); }
  for (const b of ws.boards) if (!asleep(b)) for (const x of b.sections) if (!names.has(sectionKey(x.name))) names.set(sectionKey(x.name), x.name);
  if (ui.section && !names.has(ui.section)) ui.section = "";
  $("#sectionFilter").innerHTML = `<option value="">All sections</option>` +
    [...names].sort((a, b) => (a[0] === "general" ? -1 : b[0] === "general" ? 1 : a[1].localeCompare(b[1]))).map(([k, nm]) => {
      const boards = new Set(ws.boards.filter(b => !asleep(b) && (k === "general" ? true : b.sections.some(x => sectionKey(x.name) === k))).map(b => b.name));
      return `<option value="${esc(k)}">${esc(nm)}${k !== "general" && boards.size > 1 ? ` (${boards.size} boards)` : ""}</option>`;
    }).join("");
  $("#sectionFilter").value = ui.section;

  const used = new Set(awakeNotes().flatMap(n => n.tags || []));
  $("#sortPick").hidden = !SORT_VIEWS.includes(ui.view);
  $("#showDone").checked = !!ui.showDone;
  $("#showDoneWrap").hidden = !DONE_VIEWS.includes(ui.view);
  $("#tagFilters").innerHTML = ws.tags.filter(t => t.name !== "done" && (used.has(t.name) || ui.tags[t.name])).map(t => {
    const mode = ui.tags[t.name];
    const cls = mode === 1 ? "inc" : mode === -1 ? "exc" : "";
    const title = mode === 1 ? "showing only tasks with this tag - click to hide them instead" : mode === -1 ? "hiding tasks with this tag - click to clear" : "click: only tasks with this tag";
    return `<button class="ftag ${cls}" data-tag="${esc(t.name)}" style="--tc:${t.color}" title="${title}"><span class="sw"></span>${esc(t.name)}</button>`;
  }).join("") || `<span class="hint">Tags you add to tasks show up here as filters</span>`;

  const chips = [];
  if (ui.bookmark) {
    const x = bookmark(ui.bookmark);
    if (x) chips.push(`<span class="fchip">linked to: ${esc(x.b.title)}<button data-clear="bookmark" title="clear">${ICON.x}</button></span>`);
    else ui.bookmark = null;
  }
  $("#activeChips").innerHTML = chips.join("");
  renderCounts();
  const onTasks = isTaskView(ui.view);
  if (onTasks && vopt("taskView", "board") !== ui.view) setVopt("taskView", ui.view);
  $$("#viewSeg button").forEach(b => b.classList.toggle("on", b.dataset.view === ui.view || (b.dataset.view === "tasks" && onTasks)));
  $("#taskSeg").hidden = !onTasks;
}
// the views of the tasks (the second row of tabs), and the one Tasks opens:
// the one last used
const isTaskView = v => !!$(`#taskSeg [data-view="${v}"]`);
const taskView = () => (isTaskView(vopt("taskView", "board")) ? vopt("taskView", "board") : "board");
function renderCounts() {
  // done tasks only count while Show done is on (Board keeps them in its Archive)
  const awake = awakeNotes().filter(n => ui.showDone || !isDone(n));
  const shown = awake.filter(matches).length;
  $("#count").textContent = filtersActive() ? `${shown} of ${awake.length} tasks` : `${awake.length} tasks`;
  $("#clearFilters").style.display = filtersActive() ? "" : "none";
  renderOutOfSight();
}
// what's out of sight, so it's never forgotten: in the tasks' bar and in Notes'
function renderOutOfSight() {
  const sleeping = ws.boards.filter(asleep).length;
  const parts = [];
  if (sleeping) parts.push(`${ICON.moon}${sleeping} hibernating`);
  for (const el of $$(".out-of-sight")) {
    el.innerHTML = parts.join('<span class="sep"></span>');
    el.style.display = parts.length ? "" : "none";
  }
}

$("#search").addEventListener("input", e => { ui.q = e.target.value; saveSettings(); renderMain(); renderCounts(); });
$("#dueFilter").onchange = e => { ui.due = e.target.value; saveSettings(); render(); };
$("#boardFilter").onchange = e => { ui.board = e.target.value; saveSettings(); render(); };
$("#sortPick").onchange = e => { ui.order = e.target.value; saveSettings(); render(); };
$("#showDone").onchange = e => { ui.showDone = e.target.checked; saveSettings(); render(); };
$("#sectionFilter").onchange = e => { ui.section = e.target.value; saveSettings(); render(); };
$("#tagFilters").onclick = e => {
  const b = e.target.closest(".ftag"); if (!b) return;
  const t = b.dataset.tag, m = ui.tags[t];
  if (!m) ui.tags[t] = 1; else if (m === 1) ui.tags[t] = -1; else delete ui.tags[t];
  saveSettings(); render();
};
$("#activeChips").onclick = e => { if (e.target.closest("[data-clear]")) { ui.bookmark = null; render(); } };
$("#clearFilters").onclick = () => { ui.q = ""; ui.tags = {}; ui.due = "all"; ui.board = ""; ui.section = ""; ui.bookmark = null; saveSettings(); render(); };
$("#viewSeg").onclick = e => {
  let v = e.target.closest("[data-view]")?.dataset.view;
  if (v === "tasks") v = isTaskView(ui.view) ? ui.view : taskView();
  if (v) { ui.view = v; saveSettings(); render(); }
};
$$(".out-of-sight").forEach(el => { el.onclick = () => { settings.sidebar = true; applyLook(); saveSettings(); renderSidebar(); }; });
$("#sidebarBtn").onclick = () => { settings.sidebar = !settings.sidebar; applyLook(); saveSettings(); renderSidebar(); };

// ---------- local files ----------

async function openLocal(url, reveal = false) {
  try {
    const res = await fetch(forProfile("/api/open"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, reveal }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) toast(esc(data.error || "Couldn't open it."), 7000);
  } catch { toast("Taskwise isn't running."); }
}
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="file:"]');
  if (!a) return;
  e.preventDefault();
  e.stopPropagation();
  openLocal(a.getAttribute("href"));
}, true);

// the desktop's file dialog, shown by the server; returns full paths ([] if cancelled)
async function pickPaths(kind, multiple) {
  const host = POPUP && window.webkit?.messageHandlers?.taskwise;
  host?.postMessage("below");   // so the dialog isn't under the popup's window
  try {
    const res = await fetch(`/api/pick?kind=${kind}&multiple=${multiple ? "true" : "false"}`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(esc(data.error || "Couldn't show the file dialog."), 8000); return []; }
    return data.paths.map(p => ({ url: fileUrl(p, kind === "folder"), title: p.replace(/\/+$/, "").split("/").pop() || p }));
  } catch { toast("Taskwise isn't running."); return []; }
  finally { if (host) host.postMessage("above"); }
}

// ---------- render ----------

function render() { settleOpened(); renderFilters(); renderSidebar(); renderMain(); renderToday(); }

// ---------- today's progress (top right) ----------
// n.doneAt is when a note got its done tag, set here at save time so every way
// of marking done counts; ws.activity[day][noteId] is how many boxes were
// ticked on that note that day (unticking takes one off). Kept for good: the
// Activity view draws it (a few numbers a day).
const daysAgo = k => { const d = new Date(); d.setDate(d.getDate() - k); return dayKey(d); };
function stampDone() {
  for (const n of [...ws.notes]) {
    if (isDone(n)) {
      if (!n.doneAt && n.repeat) addNextRound(n);
      n.doneAt ||= nowSec();
    } else if (n.doneAt) { delete n.doneAt; takeBackRound(n); }
  }
}

// ---------- repeating tasks ----------
// n.repeat is a rule (see repeat.js). The task done stays done, in the
// archive, and a fresh copy takes its place with the next due; n.nextId on
// the done one points at that copy.
// The day that moves is the due, or the deadline of a task with only that;
// with both, the deadline keeps its distance from the due.
// Ticked subtasks go back at the end of their list, so n.round keeps the text
// as the round began: used again, in its own order, unless the lines changed.
const keepRound = n => { if (n.repeat && !n.doneTicks?.length) n.round = n.body; else delete n.round; };
const sameLines = (a, b) => { const k = s => s.split("\n").map(l => l.trim()).filter(Boolean).sort().join("\n"); return k(a) === k(b); };
const repeatDay = n => (!n.due?.target && n.deadline?.target ? "deadline" : "due");
const onDay = day => ({ ...Due.pick(day), set: Due.todayIso() });
// the text with every subtask open again, in the order it had
function freshBody(n) {
  const body = MD.reopen(n.body, n.doneTicks || []);
  return n.round && sameLines(n.round, body) ? n.round : body;
}
// turn x into its next round, whose day comes after `after`; returns that day
function toNextRound(x, after) {
  const key = repeatDay(x), was = x[key]?.target;
  const { target, rule } = Repeat.next(x.repeat, was, after);
  x.body = x.round = freshBody(x);
  // what belongs to the round that's over
  for (const k of ["doneAt", "archived", "nextId", "waitingFor", "deps", "doneTicks"]) delete x[k];
  Object.assign(x, { repeat: rule, updated: nowSec(), tags: (x.tags || []).filter(t => t !== "done" && !OPEN_ONLY_TAGS.includes(t)) });
  if (key === "due" && was && x.deadline?.target) x.deadline = onDay(Repeat.shift(x.deadline.target, was, target));
  x[key] = onDay(target);
  return target;
}
function addNextRound(n) {
  const x = JSON.parse(JSON.stringify(n));
  const target = toNextRound(x, Due.todayIso());
  Object.assign(x, { id: uid(), created: x.updated });
  n.nextId = x.id;
  placeAtEnd(x);
  const s = Due.status(target);
  toast(`${ICON.repeat} “${esc(n.title || "task")}” comes round again: <b>${esc(Due.pick(target).text)}</b> (${esc(s.label)}).`);
}
// Skip this round: the same task moves on to its next day, with nothing
// counted as done. An early skip goes past the round it has, not just today.
const skipAfter = n => { const day = n[repeatDay(n)]?.target || "", today = Due.todayIso(); return day > today ? day : today; };
const skipTo = n => Repeat.next(n.repeat, n[repeatDay(n)]?.target, skipAfter(n)).target;
function skipRound(n) {
  const snapshot = JSON.stringify(ws);
  const target = toNextRound(n, skipAfter(n));
  save(); render();
  offerUndo(`Skipped this round of “${esc(n.title || "task")}”. Next: <b>${esc(Due.pick(target).text)}</b>.`, snapshot);
}
// Marked not done again: the copy goes if nothing was done with it. If it was,
// it carries on repeating and this one stops, so there aren't two of them.
function takeBackRound(n) {
  const x = n.nextId && note(n.nextId);
  delete n.nextId;
  if (!x) return;
  if (!isDone(x) && x.updated === x.created && !dependentsOf(x).length) ws.notes.splice(ws.notes.indexOf(x), 1);
  else { delete n.repeat; delete n.round; }
}
// give a task a rule (null = none). `from` is the day it had before: kept when
// the rule falls on it, else moved to the first day from today that fits
function setRepeat(n, rule, from = n[repeatDay(n)]) {
  const key = repeatDay(n);
  if (!rule) { delete n.repeat; delete n.round; n[key] = from || null; return; }
  n.repeat = rule;
  if (!n.round) keepRound(n);
  n[key] = from?.target && Repeat.fits(rule, from.target) ? from : onDay(Repeat.first(rule, Due.todayIso()));
}
const repeatBadge = n => !n.repeat || isDone(n) ? "" : `<span class="rep" title="Repeats ${esc(n.repeat.text)}">${ICON.repeat}</span>`;
function logTick(n, before, after) {
  const was = MD.taskCount(before).done, now = MD.taskCount(after).done;
  if (was === now) return;
  const act = ws.activity ||= {}, day = act[dayKey()] ||= {};
  day[n.id] = Math.max(0, (day[n.id] || 0) + now - was);
  if (!day[n.id]) delete day[n.id];
  for (const k of Object.keys(act)) if (!Object.keys(act[k]).length) delete act[k];
}
// what got done on a day: done notes and ticked boxes
function dayStats(key) {
  const done = ws.notes.filter(n => isDone(n) && n.doneAt && dayKey(new Date(n.doneAt * 1000)) === key);
  const ticks = Object.entries(ws.activity?.[key] || {}).map(([id, c]) => ({ n: note(id), c })).filter(x => x.n && x.c > 0);
  return { done, ticks, ticked: ticks.reduce((s, x) => s + x.c, 0) };
}
function renderToday() {
  const el = $("#todayBtn"); if (!el) return;
  const t = dayStats(dayKey()), score = t.done.length + t.ticked;
  // a good day: more than any of the six before it, and at least a few things
  let best = score >= 3;
  for (let k = 1; best && k < 7; k++) { const p = dayStats(daysAgo(k)); if (p.done.length + p.ticked >= score) best = false; }
  el.classList.toggle("some", score > 0);
  el.classList.toggle("best", best);
  // one number for tasks and subtasks together; the breakdown is in the menu.
  // A long label, and a short one for narrow windows (see app.css)
  el.innerHTML = `${best ? ICON.flame : score ? ICON.check : ICON.sun}<span class="tl">${score ? `${score} done` : "Today: nothing yet"}</span>${score ? `<span class="ts">${score}</span>` : ""}`;
  el.title = score ? "Done today - click to see what" : "Tasks and subtasks you finish today show up here";
}
const nDone = (c, one) => `${c} ${one}${c === 1 ? "" : "s"}`;
$("#todayBtn").onclick = e => {
  const t = dayStats(dayKey());
  const row = (n, extra) => `<button data-goto="${n.id}">${isDone(n) ? ICON.check : ICON.tasks}<span class="today-t">${esc(n.title || "(untitled)")}</span>${extra ? `<span class="today-x">${extra}</span>` : ""}</button>`;
  const doneIds = new Set(t.done.map(n => n.id));
  const rows = [...t.done.map(n => { const c = t.ticks.find(x => x.n.id === n.id)?.c; return row(n, c ? `+ ${nDone(c, "subtask")}` : "task"); }),
    ...t.ticks.filter(x => !doneIds.has(x.n.id)).map(x => row(x.n, nDone(x.c, "subtask")))];
  const y = dayStats(daysAgo(1));
  let week = 0; for (let k = 0; k < 7; k++) { const d = dayStats(daysAgo(k)); week += d.done.length + d.ticked; }
  const best = e.currentTarget.classList.contains("best");
  const sum = [t.done.length ? nDone(t.done.length, "task") : "", t.ticked ? nDone(t.ticked, "subtask") : ""].filter(Boolean).join(" · ");
  popMenu(e.currentTarget, `<div class="menu-label">Today${sum ? ` · ${sum}` : ""}${best ? " · best day this week" : ""}</div>
    ${rows.join("") || `<div class="today-empty">Nothing yet. Mark a task done or tick a subtask and it shows up here.</div>`}
    <hr><div class="today-foot">Yesterday ${y.done.length + y.ticked} done · last 7 days ${week} done</div>`,
    d => { if (d.goto) openNote(note(d.goto)); });
};
setInterval(renderToday, 5 * 60 * 1000);   // so "today" rolls over at midnight

function renderMain() {
  settleOpened();
  const main = $("#main");
  main.classList.toggle("table-mode", ui.view === "table");
  main.dataset.view = ui.view;
  // the Contacts view has its own bar in place of the task filters, and
  // so has Notes; Templates needs none
  $("#filters").hidden = ["notes", "contacts", "templates"].includes(ui.view);
  $("#ctFilters").hidden = ui.view !== "contacts";
  $("#inFilters").hidden = ui.view !== "notes";
  if (ui.view === "table") renderTable(main);
  else if (typeof VIEWS !== "undefined" && VIEWS[ui.view]) VIEWS[ui.view].render(main);
  else renderBoard(main);
  if (typeof addMoveArrows !== "undefined") addMoveArrows();
}

function dueBadge(n) {
  if (!n.due || !n.due.target || isDone(n)) return repeatBadge(n);
  const s = Due.status(n.due.target);
  return `<span class="due ${s.cls}" title="${esc(Due.describe(n.due))}">${ICON.clock}${esc(s.label)}</span>${repeatBadge(n)}`;
}
// the hard deadline, apart from the due (when to work on it): a flag badge,
// amber in the last three days and red from the day itself
// (as a button in the open note's header, where it opens its panel)
function dlChip(n, tag = "span", attrs = "") {
  const s = Due.deadline(n.deadline.target);
  return `<${tag} class="dl ${s.cls}${attrs ? " ne-chip" : ""}" title="${esc("Deadline: " + Due.describe(n.deadline))}"${attrs}>${ICON.flag}${esc(s.label)}</${tag}>`;
}
function dlBadge(n) {
  return !n.deadline || !n.deadline.target || isDone(n) ? "" : dlChip(n);
}
// ticked "- [x]" boxes in the note's text count as its subtasks: a "2/5" chip,
// green once all are ticked. Hidden on done notes and for a lone box.
function taskInfo(n) {
  if (isDone(n)) return null;
  const t = allTicks(n);
  return t.total >= 2 ? t : null;
}
// the boxes in the text and the ticked ones kept apart, together
function allTicks(n) {
  const t = MD.taskCount(n.body);
  for (const k of n.doneTicks || []) { const c = MD.taskCount(k.md); t.done += c.done; t.total += c.total; }
  return t;
}
// Ticked subtasks leave the text: each is kept on the task with the day it
// was ticked, and goes back (unticked) to its list when unticked there.
function takeTicks(n) {
  const r = MD.extractTicks(n.body);
  if (!r.ticks.length) return false;
  n.body = r.body.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "");
  (n.doneTicks ||= []).push(...r.ticks.map(t => ({ ...t, at: nowSec() })));
  return true;
}
// tick a box in the text (card or preview): counted for today, then kept apart
function tickBox(n, line) {
  const before = n.body;
  n.body = MD.toggleTask(n.body, line);
  logTick(n, before, n.body);
  takeTicks(n);
  n.updated = nowSec();
}
function untickKept(n, i) {
  const t = n.doneTicks?.[i]; if (!t) return;
  n.body = MD.restoreTick(n.body, t);
  logTick(n, t.md, t.md.replace(/^(\s*[-*+]\s+)\[[xX]\]/, "$1[ ]"));
  n.doneTicks.splice(i, 1);
  if (!n.doneTicks.length) delete n.doneTicks;
  n.updated = nowSec();
}
function dropKept(n, i) {
  n.doneTicks?.splice(i, 1);
  if (!n.doneTicks?.length) delete n.doneTicks;
  n.updated = nowSec();
}
// the kept ones as a list, newest first: a box to untick, the text, the day
function keptList(n, { del = false } = {}) {
  const ks = (n.doneTicks || []).map((t, i) => ({ t, i })).reverse();
  return `<ul class="md done-list">${ks.map(({ t, i }) => {
    const [first, ...rest] = t.md.split("\n");
    const more = rest.map(x => MD.plain(x.replace(/^\s*[-*+]\s+(\[[ xX]\]\s*)?/, ""))).filter(Boolean);
    return `<li class="task checked"><input type="checkbox" class="md-task" data-untick="${i}" checked title="Untick: back into the text">`
      + `<span>${MD.inline(first.replace(/^\s*[-*+]\s+\[[xX]\]\s*/, ""))}${more.length ? `<span class="dl-more">${esc(more.join(" · "))}</span>` : ""}</span>`
      + `<span class="dl-at" title="${esc(new Date(t.at * 1000).toLocaleString())}">${esc(ago(t.at))}</span>`
      + (del ? `<button class="ghost icon dl-del" data-drop-tick="${i}" title="Delete it for good">${ICON.x}</button>` : "") + `</li>`;
  }).join("")}</ul>`;
}
function taskBadge(n) {
  const t = taskInfo(n); if (!t) return "";
  const all = t.done === t.total;
  return `<span class="tasks-badge ${all ? "all" : ""}" title="${t.done} of ${t.total} subtasks done">${ICON.tasks}${t.done}/${t.total}</span>`;
}
// a thin bar along the bottom of a card
function taskBar(n) {
  const t = taskInfo(n); if (!t) return "";
  return `<div class="tasks-bar ${t.done === t.total ? "all" : ""}"><span style="width:${Math.round(100 * t.done / t.total)}%"></span></div>`;
}
// dependencies: n.deps holds the ids of the notes n waits on
const depsOf = n => (n.deps || []).map(id => note(id)).filter(Boolean);
const dependentsOf = n => ws.notes.filter(x => (x.deps || []).includes(n.id));
const openDeps = n => depsOf(n).filter(d => !isDone(d));
// does `from` wait on `target`, directly or through others? (adding the
// reverse would make a loop)
function waitsOn(from, target, seen = new Set()) {
  if (from === target) return true;
  if (seen.has(from.id)) return false;
  seen.add(from.id);
  return depsOf(from).some(d => waitsOn(d, target, seen));
}
function depBadge(n) {
  if (isDone(n)) return "";
  const w = openDeps(n);
  if (!w.length) return "";
  return `<span class="dep-badge" title="Waiting on: ${esc(w.map(d => d.title || "(untitled)").join(", "))}">${ICON.dep}waiting on ${w.length}</span>`;
}
// the "waiting" tag carries what the note waits for (n.waitingFor)
const WAITING = "waiting";
const tagLabel = (n, t) => t === WAITING && n.waitingFor ? `${esc(t)} <span class="wf">· ${esc(n.waitingFor)}</span>` : esc(t);
const tagTitle = (n, t) => t === WAITING && n.waitingFor ? ` title="waiting for: ${esc(n.waitingFor)}"` : "";
const tagPills = n => (n.tags || []).map(t => `<span class="pill" style="--tc:${tagInfo(t).color}"${tagTitle(n, t)}>${tagLabel(n, t)}</span>`).join("");
// a task's links as chips, files and folders marked apart from web links
const linkChipList = n => (n.links || []).map(id => {
  const x = bookmark(id); if (!x) return "";
  // a click opens its details with every option under them, like a contact chip
  const where = isLocal(x.b.url) ? pathOf(x.b.url) : x.b.url;
  return `<span class="lnk-wrap ${isLocal(x.b.url) ? "file" : "web"}" draggable="true" data-chip-lnk="${id}" data-lnk="${id}" data-lnk-note="${n.id}" title="${esc(where)} · drag onto another ${kindOf(n)} to add it there too"><span class="lnk">${fav(x.b.url, ICON.link)}<span>${esc(x.b.title)}</span></span></span>`;
}).filter(Boolean);
const linkChips = n => linkChipList(n).join("");

// what's attached to a task or note (web links, then files, then contacts
// and lists, then a task's notes) gets its own row under the tags, all of it shown
function attachRow(n) {
  const links = linkChipList(n);
  // links and files on one row, contacts on their own row under it
  const lk = [...links.filter(h => h.includes("lnk-wrap web")), ...links.filter(h => h.includes("lnk-wrap file"))];
  const rows = [lk, contactChipList(n), infoChipList(n)].map(r => (r.length ? `<div class="att-row">${r.join("")}</div>` : "")).join("");
  return rows ? `<div class="att">${rows}</div>` : "";
}

// the ⋯ on a note's link: open, edit, copy or take it off the note. Caught
// before the board, card and preview handlers, which would open the note.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
}
// one menu for every link: a note's link chips, a board's Links list and the
// Links view. With a note it can take the link off that note; without, it
// deletes the link itself (both undoable).
// details: a card on top with what the link is (a click on a link chip on a
// task), laid out like a contact's
function linkCard(x) {
  const local = isLocal(x.b.url), where = local ? pathOf(x.b.url) : x.b.url;
  const k = local ? "Path" : "Address";
  const rows = [[k, local ? esc(where) : `<a href="${esc(x.b.url)}" target="_blank" rel="noopener noreferrer">${esc(where)}</a>`, where]];
  if (x.board) rows.push(["In", esc([x.board.name, ...folderPath(x.board, x.b.folderId)].join(" › ")), null]);
  return `<div class="ct-card lnk-card ${local ? "file" : "web"}">
    <div class="ct-card-head"><span class="av">${fav(x.b.url, ICON.link)}</span><span class="who"><b>${esc(x.b.title)}</b>
      <span class="u">${esc(local ? "Local file or folder" : hostOf(x.b.url))}</span></span></div>
    <div class="ct-details">${rows.map(([key, html, copy]) => `<span class="ct-dk">${key}</span><span class="ct-dv">${html}</span>`
      + (copy != null ? `<button class="ct-copy" data-copy="${esc(copy)}" data-copy-what="${key}" title="Copy ${key.toLowerCase()}">${ICON.copy}</button>` : "<span></span>")).join("")}</div>
  </div>`;
}
function linkMenu(x, anchor, n, { details = false } = {}) {
  const local = isLocal(x.b.url);
  const ov = anchor.closest?.(".overlay");
  popMenu(anchor, `
    ${details ? linkCard(x) : ""}
    <button data-m="open">${ICON.link} Open</button>
    ${local ? `<button data-m="reveal">${ICON.folder} Open containing folder</button>` : ""}
    ${x.board ? `<button data-m="edit">${ICON.edit} Edit…</button>` : ""}
    ${aiMenuItem()}
    ${x.board && !n ? profileMenuItem() : ""}
    ${details ? "" : `<button data-m="copy">${ICON.copy} Copy ${local ? "path" : "address"}</button>`}
    ${n ? `<hr><button data-m="remove" class="danger">${ICON.x} Remove from ${kindOf(n)}</button>` : x.board ? `<hr><button data-m="delete" class="danger">${ICON.x} Delete link</button>` : ""}`, d => {
    if (d.copy != null) { copyText(d.copy).then(() => toast(`${d.copyWhat || "Text"} copied.`)); return; }
    switch (d.m) {
      case "open":
        if (local) openLocal(x.b.url);
        else window.open(x.b.url, "_blank", "noopener,noreferrer");
        break;
      case "reveal": openLocal(x.b.url, true); break;
      case "ai": askAI("link", x.b.id, x.b.title || x.b.url); break;
      case "edit": editBookmark(x.board, x.b.id); break;
      case "profile": toProfile("link", x.b.id, x.b.title || x.b.url, x.board.name); break;
      case "copy": copyText(local ? pathOf(x.b.url) : x.b.url).then(() => toast(local ? "Path copied." : "Address copied.")); break;
      case "remove": {
        const snapshot = JSON.stringify(ws);
        n.links = (n.links || []).filter(id => id !== x.b.id); n.updated = nowSec();
        save(); render();
        ov?._refresh?.();
        offerUndo(`Removed “${esc(x.b.title)}” from “${esc(n.title || kindOf(n))}”. It's still in ${esc(x.board.name)}'s Links.`, snapshot);
        break;
      }
      case "delete": {
        const snapshot = JSON.stringify(ws);
        x.board.bookmarks = x.board.bookmarks.filter(y => y !== x.b);
        holders().forEach(m => { m.links = (m.links || []).filter(l => l !== x.b.id); });
        if (ui.bookmark === x.b.id) ui.bookmark = null;
        save(); render();
        offerUndo(`Deleted link “${esc(x.b.title)}”.`, snapshot);
        break;
      }
    }
  });
}
// the ⋯ button, or a right-click, on any link
const linkTarget = t => t.closest?.(".lnk-more, .lnk-wrap, .bm-list li[data-bm], .bmv-row[data-bm], .md a[href]");
function linkMenuFrom(el, at) {
  // a link in a task's Markdown: the saved link with that address if there is
  // one, else just the address (open and copy only)
  if (el.matches(".md a[href]")) {
    const url = el.getAttribute("href");
    let x = null;
    for (const b of ws.boards) { const y = (b.bookmarks || []).find(y => urlKey(y.url) === urlKey(url)); if (y) { x = { b: y, board: b }; break; } }
    x ||= { b: { url, title: el.textContent }, board: null };
    linkMenu(x, at, null);
    return true;
  }
  // a chip on a task shows its details on top, like a contact chip
  const chip = el.closest(".lnk-wrap");
  const host = chip || el.closest("[data-lnk], [data-bm]");
  const id = host?.dataset.lnk || host?.dataset.bm;
  const x = id && bookmark(id); if (!x) return false;
  const n = host.dataset.lnkNote ? holder(host.dataset.lnkNote) : null;
  linkMenu(x, at || host.querySelector(".lnk-more") || host, n, { details: !!chip });
  return true;
}
// a click on a link chip on a task, or on a ⋯ in a Links list
document.addEventListener("click", e => {
  const el = e.target.closest?.(".lnk-wrap, .lnk-more");
  if (!el || e.target.closest(".menu")) return;
  e.preventDefault(); e.stopPropagation();
  linkMenuFrom(el, el);
}, true);
document.addEventListener("contextmenu", e => {
  const el = linkTarget(e.target);
  if (!el || e.target.closest("input, textarea")) return;
  const at = { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }), closest: s => el.closest(s) };
  if (linkMenuFrom(el, at)) { e.preventDefault(); e.stopPropagation(); }
}, true);

// A card's text, then a "12 done" line for the ticked subtasks kept apart
// (n.doneTicks); unfolded, they show under it, each a box to untick.
const doneOpen = new Set();   // tasks whose ticked subtasks are unfolded (until reload)
function cardBody(n) {
  const k = (n.doneTicks || []).length, open = doneOpen.has(n.id);
  return ((n.body || "").trim() ? `<div class="body md">${MD.render(n.body, { tasks: true })}</div>` : "")
    + (k ? `<button class="done-fold ${open ? "open" : ""}" data-done-fold="${n.id}" draggable="false"
        title="${open ? "Hide the ticked subtasks" : "Show the ticked subtasks"}">${ICON.check}${k} done<span class="arrow">${ICON.chevron}</span></button>` : "")
    + (k && open ? keptList(n) : "");
}
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-done-fold]"); if (!b || b.closest(".overlay")) return;
  e.preventDefault(); e.stopPropagation();
  const id = b.dataset.doneFold;
  doneOpen.has(id) ? doneOpen.delete(id) : doneOpen.add(id);
  renderMain();
}, true);

function cardHtml(n) {
  return `<div class="card ${isDone(n) ? "is-done" : ""}" draggable="true" data-note="${n.id}">
    <button class="check" data-act="done" title="${isDone(n) ? "not done" : "mark done"}">${ICON.check}</button>${noteMoreBtn}
    <div class="title">${esc(n.title || "(untitled)")}</div>
    ${cardBody(n)}
    <div class="meta">${depBadge(n)}${taskBadge(n)}${dlBadge(n)}${dueBadge(n)}${tagPills(n)}</div>
    ${attachRow(n)}
    ${taskBar(n)}
  </div>`;
}

// a board's bookmarks as a flat list of rows, indented by folder depth:
// at each level its folders first, then its bookmarks
function bmTree(b, parentId, depth) {
  const folders = bmFolders(b).filter(f => (f.parentId || null) === parentId);
  const items = (b.bookmarks || []).filter(x => (x.folderId || null) === parentId);
  let html = "";
  for (const f of folders) {
    html += `<li class="bm-folder ${f.collapsed ? "folded" : ""}" data-folder="${f.id}" data-act="bmf-toggle" draggable="true" style="--d:${depth}" title="drag to move · double-click the name to rename">
      <span class="arrow">${ICON.chevron}</span><span class="fic">${ICON.folder}</span><span class="fname">${esc(f.name)}</span>
      <span class="fn">${bmCountIn(b, f.id)}</span>
      <button class="ghost icon" data-act="bmf-add" title="Add to this folder">${ICON.plusSm}</button>
      <button class="ghost icon" data-act="bmf-menu" title="Folder menu">${ICON.more}</button></li>`;
    if (!f.collapsed) html += bmTree(b, f.id, depth + 1);
  }
  for (const x of items) {
    const c = notesLinkedTo(x.id).length;
    html += `<li data-bm="${x.id}" draggable="true" style="--d:${depth}" class="${ui.bookmark === x.id ? "hl" : ""}">
      <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.url)}">${fav(x.url)}<span>${esc(x.title)}</span></a>
      ${c ? `<button class="lc" data-act="filter-bm" title="show the ${c} task(s) linked to this">${c}</button>` : ""}
      <button class="ghost icon lnk-more" data-lnk="${x.id}" title="Link menu" draggable="false">${ICON.more}</button></li>`;
  }
  if (parentId && !folders.length && !items.length) html += `<li class="bm-empty" style="--d:${depth}">Empty folder</li>`;
  return html;
}

// a board's sections in display order, with null standing for General
function orderedSections(b) {
  const list = [...b.sections];
  list.splice(Math.max(0, Math.min(b.generalPos || 0, list.length)), 0, null);
  return list;
}

function columnHtml(b) {
  const mine = ws.notes.filter(n => n.boardId === b.id);
  const notes = mine.filter(n => !inArchive(n));
  const shown = notes.filter(matches);
  const arch = mine.filter(inArchive), archShown = arch.filter(n => matches(n, { archive: true }));
  const bms = b.bookmarks || [];
  const listFor = secId => sortNotes(shown.filter(n => (n.sectionId || null) === secId));
  return `<section class="column ${b.collapsed ? "collapsed" : ""}" data-board="${b.id}" style="--pc:${b.color || "var(--border)"}">
    <div class="col-head" title="drag to move the board">
      <span class="grip">${ICON.grip}</span>
      <span class="dot"></span>
      <h2 title="click to rename">${esc(b.name)}</h2><span class="spacer"></span>
      <span class="n">${shown.length === notes.length ? notes.length : `${shown.length}/${notes.length}`}</span>
      <button class="ghost icon" data-act="board-menu" title="Board menu">${ICON.more}</button>
      ${foldBtn}
    </div>
    <div class="bookmarks ${b.bookmarksOpen ? "open" : ""}">
      <div class="bm-head" data-act="toggle-bm"><span class="t">Links</span>${bms.length ? `<span class="n">${bms.length}</span>` : ""}
        <button class="ghost icon" data-act="add-bm" title="Add a link">${ICON.plusSm}</button><span class="arrow">${ICON.chevron}</span></div>
      <ul class="bm-list">${bms.length || bmFolders(b).length ? bmTree(b, null, 0) : `<li class="bm-empty">No links yet — add one with +</li>`}</ul>
    </div>
    <div class="col-body">
      ${orderedSections(b).map(sec => {
        // General = notes outside any other section; it has a place in the
        // order (b.generalPos) but can't be renamed, deleted or moved away
        const id = sec ? sec.id : null;
        const list = listFor(id);
        const total = notes.filter(n => (n.sectionId || null) === id).length;
        const folded = sec ? sec.collapsed : b.generalCollapsed;
        return `<div class="section ${sec ? "" : "general"} ${folded ? "collapsed" : ""}" data-section="${sec ? sec.id : ""}">
          <div class="sec-head" data-act="toggle-sec" draggable="true" title="${sec ? "" : "Tasks that aren't in any other section · "}drag to move the section">
            <span class="sec-name" ${sec ? `title="click to rename"` : ""}>${sec ? esc(sec.name) : "General"}</span><span class="spacer"></span>
            <span class="n">${list.length === total ? total : `${list.length}/${total}`}</span>
            <button class="ghost icon" data-act="sec-add" title="Add a task">${ICON.plusSm}</button>
            ${sec ? `<button class="ghost icon" data-act="sec-menu" title="Section menu">${ICON.more}</button>` : ""}
            <button class="ghost icon arrow" title="${folded ? "Expand" : "Collapse"} section">${ICON.chevron}</button>
          </div>
          <div class="notes" data-section="${sec ? sec.id : ""}">${list.map(cardHtml).join("")}</div>
        </div>`;
      }).join("")}
      <div class="archive ${b.archiveOpen ? "" : "collapsed"}">
        <div class="arch-head" data-act="toggle-archive" title="Done tasks, and tasks archived by hand · drop a card here to archive it">
          ${ICON.archive}<span class="t">Archive</span>
          ${arch.length ? `<span class="n">${archShown.length === arch.length ? arch.length : `${archShown.length}/${arch.length}`}</span>` : ""}
          <span class="arrow">${ICON.chevron}</span>
        </div>
        <div class="notes" data-archive="1">${sortNotes(archShown).map(cardHtml).join("") || `<div class="arch-empty">${arch.length ? "Nothing here matches the filters." : "Done tasks land here. Drop a card here, or right-click it › Archive."}</div>`}</div>
      </div>
    </div>
  </section>`;
}

function renderBoard(main) {
  // keep scroll positions across re-renders
  const scrolls = {};
  $$(".column", main).forEach(c => { scrolls[c.dataset.board] = $(".col-body", c)?.scrollTop || 0; });
  const mainScroll = main.scrollLeft;

  if (!ws.boards.length) {
    main.innerHTML = noBoardsHtml("tasks");
    $("#firstBoard").onclick = () => addBoard();
    return;
  }

  const only = ui.board ? boardById(ui.board) : null;
  const groups = only ? [group(only.groupId)] : placed(ws.groups.filter(g => !g.hibernated));
  main.innerHTML = `<div class="canvas">${only ? "" : addGroupBtn}${groups.map(g => groupHtml(g, only, {
    unit: "tasks", column: columnHtml, count: b => ws.notes.filter(n => n.boardId === b.id && !inArchive(n) && matches(n)).length,
  })).join("")}</div>`;

  $$(".column", main).forEach(c => { const body = $(".col-body", c); if (body) body.scrollTop = scrolls[c.dataset.board] || 0; });
  main.scrollLeft = mainScroll;
  $("#addGroupBtn")?.addEventListener("click", addGroup);
}
const noBoardsHtml = unit => `<div class="empty-board"><h2>No boards yet</h2>
  <p>Boards are the columns, kept in <b>groups</b>. ${unit === "notes" ? "Add a board and put notes on it with its <b>+</b>. The same boards hold your tasks, in Tasks."
    : "Add a board, split it into <b>sections</b> if you like and add tasks with the <b>+</b> on each section."}</p>
  <button class="primary" id="firstBoard">${ICON.plus} Create a board</button></div>`;
// Boards and groups with nothing on them are collapsed by themselves: in Board
// the ones without tasks (archived ones count) or links, in Notes the ones
// without notes. One opened by hand stays open only while it's being looked
// at: with nothing added, it collapses again when another is opened or the
// view changes. So that is kept here, not in x.collapsed (the choice for the
// ones that do have something, the same in both views).
let opened = { view: "", ids: new Set() };
const hasHere = {
  board: b => ws.notes.some(n => n.boardId === b.id) || !!(b.bookmarks || []).length || !!(b.bmFolders || []).length,
  notes: b => ws.infoNotes.some(n => n.boardId === b.id),
};
const isEmptyHere = x => !!hasHere[ui.view]
  && !(ws.groups.includes(x) ? boardsIn(x).filter(b => !b.hibernated) : [x]).some(hasHere[ui.view]);
// what has something comes first, the empty ones after; each part keeps its order
const fullFirst = (list, full) => [...list.filter(x => full(x)), ...list.filter(x => !full(x))];
// for groups and boards in these views. A group just added stays first, by the
// button that adds it, until it collapses
const goesLast = x => isEmptyHere(x) && !(opened.first === x.id && opened.ids.has(x.id));
const placed = list => fullFirst(list, x => !goesLast(x));
const isCollapsed = x => (isEmptyHere(x) ? !(opened.view === ui.view && opened.ids.has(x.id)) : !!x.collapsed);
function setCollapsed(x, on) {
  if (!isEmptyHere(x)) { x.collapsed = on; return; }
  if (opened.view !== ui.view) opened = { view: ui.view, ids: new Set() };
  if (on) opened.ids.delete(x.id); else opened.ids.add(x.id);
}
// open one to look at it: the empty ones opened before collapse again
function openUp(x) {
  const near = new Set(ws.groups.includes(x) ? boardsIn(x).map(b => b.id) : [x.groupId]);
  opened.ids = new Set([...opened.ids].filter(id => near.has(id)));
  setCollapsed(x, false);
}
// before drawing: forget what was opened in another view, and keep open for
// good what got something while it was
function settleOpened() {
  if (opened.view !== ui.view) { opened = { view: ui.view, ids: new Set() }; return; }
  let changed = false;
  for (const id of [...opened.ids]) {
    const x = group(id) || boardById(id);
    if (x && isEmptyHere(x)) continue;
    opened.ids.delete(id);
    if (x?.collapsed) { x.collapsed = false; changed = true; }
  }
  if (changed) save();
}
const foldBtn = `<button class="ghost icon" data-act="board-collapse" title="Collapse board">${ICON.fold}</button>`;
const addGroupBtn = `<button class="add-group" id="addGroupBtn">${ICON.plus} New group</button>`;

// a group with its boards, for the Board view (tasks) and the Notes view.
// only: the one board to show, or null for all; column(b) draws a board and
// count(b) says how many of its things (`unit`) are shown
function groupHtml(g, only, { unit, column, count }) {
  const bs = only ? [only] : placed(boardsIn(g).filter(b => !b.hibernated));
  const folded = only ? [] : bs.filter(isCollapsed);
  const away = boardsIn(g).filter(b => b.hibernated).length;
  return `<section class="group ${isCollapsed(g) && !only ? "collapsed" : ""}" data-group="${g.id}" style="--gc:${g.color}">
      <div class="group-head" title="drag to move the group">
        <span class="grip">${ICON.grip}</span>
        <span class="gdot"></span>
        <h3 title="${isCollapsed(g) && !only ? "click to expand" : "click to rename"}">${esc(g.name)}</h3>
        <span class="n" title="${unit}">${bs.reduce((sum, b) => sum + count(b), 0)}</span>
        ${away && !only ? `<button class="away" data-act="open-sidebar" title="boards hibernating in this group - wake them in the sidebar">${away} hibernating</button>` : ""}
        <span class="spacer"></span>
        <button class="ghost icon" data-act="add-board" title="Add a board to this group">${ICON.plus}</button>
        <button class="ghost icon" data-act="group-menu" title="Group menu">${ICON.more}</button>
        ${only ? "" : `<button class="ghost icon" data-act="group-collapse" title="${isCollapsed(g) ? "Expand group" : "Collapse group"}">${isCollapsed(g) ? ICON.unfold : ICON.fold}</button>`}
      </div>
      <div class="tray">${trayHtml(folded.filter(b => !isEmptyHere(b)), "Collapsed", count)}</div>
      <div class="group-cols">${bs.filter(b => !isCollapsed(b) || only).map(column).join("")}</div>
      <div class="tray last">${trayHtml(folded.filter(isEmptyHere), "Empty", count)}${!only && folded.length === bs.length ? `<button class="ghost" data-act="add-board">${ICON.plusSm} Add a board</button>` : ""}</div>
    </section>`;
}

// collapsed boards fold into a row of chips above the group's boards, so
// the open ones get the full width; the empty ones into a row below them
function trayHtml(folded, label, count) {
  const chips = folded.map(b => {
    return `<button class="fold-chip" data-act="unfold" data-unfold="${b.id}" style="--pc:${b.color}" title="Expand “${esc(b.name)}”">
      <span class="dot"></span>${esc(b.name)}<span class="n">${count(b)}</span>${ICON.unfold}</button>`;
  }).join("");
  return chips && `<span class="tray-label">${label}:</span>${chips}`;
}

// ---------- sidebar ----------

function renderSidebar() {
  const sb = $("#sidebar");
  if (!settings.sidebar) { sb.innerHTML = ""; return; }
  const things = ui.view === "notes" ? ws.infoNotes : ws.notes;   // what the numbers count
  const row = (kind, x, extraCls = "") => {
    const isG = kind === "group";
    const sleeping = isG ? x.hibernated : asleep(x);
    const inherited = !isG && !x.hibernated && group(x.groupId)?.hibernated;
    const n = things.filter(m => (isG ? boardOf(m)?.groupId : m.boardId) === x.id).length;
    return `<div class="tree-row t-${kind} ${extraCls} ${sleeping ? "sleeping" : ""}" data-${kind}="${x.id}">
      <span class="${isG ? "gdot" : "dot"}" style="background:${x.color || "var(--faint)"}"></span>
      <span class="name" title="${isG ? "" : "click to show it on the board"}">${esc(x.name)}</span>
      <span class="n">${n}</span>
      <span class="acts">
        <button class="tg ${isCollapsed(x) ? "on" : ""}" data-t="collapsed" title="${isCollapsed(x) ? "Expand" : "Collapse"}">${isCollapsed(x) ? ICON.unfold : ICON.fold}</button>
        <button class="tg ${x.hibernated ? "on" : ""} ${inherited ? "inherited" : ""}" data-t="hibernated" title="${x.hibernated ? "Wake up" : inherited ? "Its group is hibernating" : "Hibernate (gone everywhere until woken)"}">${ICON.moon}</button>
      </span>
    </div>`;
  };
  sb.innerHTML = `<div class="sb-head"><span>Boards</span><span class="spacer"></span>
      <button class="ghost icon" data-sb="add-group" title="New group">${ICON.plus}</button>
      <button class="ghost icon" data-sb="close" title="Close sidebar">${ICON.x}</button></div>
    <div class="sb-legend"><span>${ICON.fold} collapse</span><span>${ICON.moon} hibernate</span></div>
    <div class="tree">${placed(ws.groups).map(g => `<div class="tree-group">${row("group", g)}
      ${placed(boardsIn(g)).map(b => row("board", b)).join("")}
      <button class="tree-add" data-sb="add-board" data-g="${g.id}">${ICON.plusSm} Board</button></div>`).join("")
      || `<div class="hint" style="padding:10px 14px">No groups yet.</div>`}</div>`;
}

$("#sidebar").addEventListener("click", e => {
  const sb = e.target.closest("[data-sb]")?.dataset.sb;
  if (sb === "close") { settings.sidebar = false; applyLook(); saveSettings(); renderSidebar(); return; }
  if (sb === "add-group") { addGroup(); return; }
  if (sb === "add-board") { addBoard(e.target.closest("[data-g]").dataset.g); return; }
  const rowEl = e.target.closest(".tree-row");
  if (!rowEl) return;
  const x = rowEl.dataset.group ? group(rowEl.dataset.group) : boardById(rowEl.dataset.board);
  const t = e.target.closest(".tg")?.dataset.t;
  if (t) { setState(x, t, t === "collapsed" ? !isCollapsed(x) : !x[t]); return; }
  if (e.target.closest(".name") && rowEl.dataset.board) revealBoard(x);
  else if (e.target.closest(".name") && rowEl.dataset.group) revealGroup(x);
});
$("#sidebar").addEventListener("dblclick", e => {
  const name = e.target.closest(".tree-row .name"); if (!name) return;
  const rowEl = name.closest(".tree-row");
  const x = rowEl.dataset.group ? group(rowEl.dataset.group) : boardById(rowEl.dataset.board);
  renameInline(name, x);
});

function setState(x, key, value) {
  if (key === "collapsed") { if (value) setCollapsed(x, true); else openUp(x); } else x[key] = value;
  const isGroup = ws.groups.includes(x);
  if (key !== "collapsed" && value && ui.board && (isGroup ? boardById(ui.board)?.groupId === x.id : ui.board === x.id)) ui.board = "";
  save(); render();
  if (value && key !== "collapsed") {
    const what = isGroup ? "group" : "board";
    const msg = `“${esc(x.name)}” is hibernating — wake it from the sidebar.`;
    const t = toast(`${msg} <button>Undo</button>`, 7000);
    $("button", t).onclick = () => { x[key] = false; t.classList.remove("show"); save(); render(); };
  }
}

function flash(el) {
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
}
// the view with the boards in it: Notes when that's open, or else Board. Every
// board is shown, or just the ones its filter picks when that is `keep`
function showBoards(keep = null) {
  if (ui.view === "notes") {
    if (!infoBoards()) setVopt("inLayout", "boards");
    if (infoFilter.board !== keep) infoFilter.board = "";
    return;
  }
  ui.view = "board";
  if (ui.board !== keep) ui.board = "";
}
function revealBoard(b) {
  const g = group(b.groupId);
  if (asleep(b)) { toast(`“${esc(b.name)}” is hibernating — wake it with ${ICON.moon} first.`); return; }
  let changed = false;
  showBoards(b.id);
  for (const x of [g, b]) if (isCollapsed(x)) { openUp(x); changed = true; }
  if (changed) save();
  render();
  flash($(`.column[data-board="${b.id}"]`));
}
function revealGroup(g) {
  if (g.hibernated) { toast(`“${esc(g.name)}” is hibernating — wake it with ${ICON.moon} first.`); return; }
  showBoards();
  if (isCollapsed(g)) { openUp(g); save(); }
  render();
  flash($(`.group[data-group="${g.id}"]`));
}

// ---------- board events ----------

$("#main").addEventListener("click", e => {
  const col = e.target.closest(".column");
  const b = col ? boardById(col.dataset.board) : null;
  const grpEl = e.target.closest(".group");
  const g = grpEl ? group(grpEl.dataset.group) : null;
  const secEl = e.target.closest(".section");
  const sec = secEl ? section(b, secEl.dataset.section) : null;
  const act = e.target.closest("[data-act]")?.dataset.act;
  const card = e.target.closest(".card");
  const row = e.target.closest("tr.row");

  if (act === "done") {
    e.stopPropagation();
    toggleDone(note((card || row).dataset.note));
    return;
  }
  if (e.target.closest("a")) return;   // links open normally
  // a click on a board's, group's or section's name renames it
  const nm = e.target.closest(".col-head h2, .group:not(.collapsed) > .group-head h3, .section:not(.general) .sec-name");
  if (nm) { renameInline(nm, nm.matches("h2") ? b : nm.matches("h3") ? g : sec); return; }
  switch (act) {
    case "sec-add": e.stopPropagation(); newNote(b, sec ? sec.id : null); return;
    case "new-task": newTaskFrom({}); return;
    case "board-menu": boardMenu(b, e.target.closest("button")); return;
    case "group-menu": groupMenu(g, e.target.closest("button")); return;
    case "sec-menu": e.stopPropagation(); sectionMenu(b, sec, e.target.closest("button")); return;
    case "toggle-sec":
      if (sec) sec.collapsed = !sec.collapsed; else b.generalCollapsed = !b.generalCollapsed;
      save(); renderMain(); return;
    case "add-sec": addSection(b); return;
    case "add-board": addBoard(g.id); return;
    case "unfold": { const fb = boardById(e.target.closest("[data-unfold]").dataset.unfold); openUp(fb); save(); render(); flash($(`.column[data-board="${fb.id}"]`)); return; }
    case "board-collapse": setState(b, "collapsed", true); return;
    case "group-collapse": setState(g, "collapsed", !isCollapsed(g)); return;
    case "open-sidebar": settings.sidebar = true; applyLook(); saveSettings(); renderSidebar(); return;
    case "add-bm": e.stopPropagation(); addBmMenu(b, null, e.target.closest("button")); return;
    case "bmf-add": e.stopPropagation(); addBmMenu(b, e.target.closest("[data-folder]").dataset.folder, e.target.closest("button")); return;
    case "bmf-menu": e.stopPropagation(); folderMenu(b, bmFolder(b, e.target.closest("[data-folder]").dataset.folder), e.target.closest("button")); return;
    case "bmf-toggle": { const f = bmFolder(b, e.target.closest("[data-folder]").dataset.folder); f.collapsed = !f.collapsed; save(); renderMain(); return; }
    case "toggle-bm": b.bookmarksOpen = !b.bookmarksOpen; save(); renderMain(); return;
    case "toggle-archive": b.archiveOpen = !b.archiveOpen; save(); renderMain(); return;
    case "filter-bm": { const id = e.target.closest("li").dataset.bm; ui.bookmark = ui.bookmark === id ? null : id; render(); return; }
  }
  if (card) { openNote(note(card.dataset.note)); return; }
  if (row) { openNote(note(row.dataset.note)); return; }
  // a collapsed board or group opens with a click anywhere on its strip
  if (col?.classList.contains("collapsed") && !act) { b.collapsed = false; save(); renderMain(); return; }
  if (grpEl?.classList.contains("collapsed") && !act) { setState(g, "collapsed", false); return; }
  const th = e.target.closest("th[data-sort]");
  if (th) {
    const k = th.dataset.sort;
    ui.sort = ui.sort.key === k ? { key: k, dir: -ui.sort.dir } : { key: k, dir: 1 };
    saveSettings(); renderMain();
  }
});
$("#main").addEventListener("dblclick", e => {
  const fn = e.target.closest(".bm-folder .fname");
  if (fn) { const b = boardById(fn.closest(".column").dataset.board); renameInline(fn, bmFolder(b, fn.closest("[data-folder]").dataset.folder)); return; }
});
// a new, empty note at the top of a section, opened in the note panel;
// closed while still empty, it's dropped again. preset: tags or a due the
// place it was added from gives it (an Agenda lane, a Tags column…)
function newNote(b, sectionId, preset = {}) {
  const sec = section(b, sectionId);
  if (sec) sec.collapsed = false; else b.generalCollapsed = false;
  const n = { id: uid(), boardId: b.id, sectionId, title: "", body: "", tags: [], due: null, links: [], created: nowSec(), updated: nowSec(), ...preset };
  placeAtStart(n);
  save();
  render();
  // a task tagged waiting asks what for, as it does when tagged later
  openNote(n, { fresh: true, panel: (n.tags || []).includes(WAITING) ? "waiting" : null });
}

function toggleDone(n) {
  n.tags ||= [];
  if (isDone(n)) n.tags = n.tags.filter(t => t !== "done");
  else markDone(n);
  n.updated = nowSec();
  placeAtEnd(n);   // done: last of the section; reopened: last of the open ones (save sorts them)
  save(); render();
}

// ---------- drag & drop: notes and bookmarks (HTML drag & drop) ----------

let drag = null;   // { kind: "note"|"bm", id, from }
$("#main").addEventListener("dragstart", e => {
  // a link, contact or list on a task: dragged onto another task, it's added there too
  const chip = e.target.closest?.(".lnk-wrap[data-chip-lnk], .ct-wrap[data-ct], .nt-wrap[data-nt]");
  if (chip) {
    const at = chip.closest("[data-note], [data-info]")?.dataset, from = at?.note || at?.info;
    drag = chip.dataset.nt ? { kind: "chip-nt", id: chip.dataset.nt, from } : chip.dataset.chipLnk ? { kind: "chip-lnk", id: chip.dataset.chipLnk, from } : { kind: "chip-ct", id: chip.dataset.ct, from };
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "copyLink";
    e.dataTransfer.setData("text/plain", drag.id);
    return;
  }
  const card = e.target.closest?.(".card");
  const li = e.target.closest?.("li[data-bm]");
  const fl = e.target.closest?.("li.bm-folder");
  const sh = e.target.closest?.(".sec-head");
  if (fl) { drag = { kind: "bmf", id: fl.dataset.folder, from: fl.closest(".column").dataset.board }; fl.classList.add("dragging"); }
  else if (sh) { const secEl = sh.closest(".section"); drag = { kind: "sec", id: secEl.dataset.section, from: sh.closest(".column").dataset.board }; secEl.classList.add("dragging"); }
  else if (card) { drag = { kind: "note", id: card.dataset.note }; card.classList.add("dragging"); }
  else if (li) { drag = { kind: "bm", id: li.dataset.bm, from: li.closest(".column").dataset.board }; li.classList.add("dragging"); }
  else return;
  e.dataTransfer.effectAllowed = drag.kind === "bm" ? "linkMove" : "move";
  e.dataTransfer.setData("text/plain", drag.id);
});
$("#main").addEventListener("dragend", () => { drag = null; clearDropMarks(); $$(".dragging").forEach(x => x.classList.remove("dragging")); if (openedForDrag) { openedForDrag = false; renderMain(); } });
function clearDropMarks() {
  $$(".bm-drop-after").forEach(x => x.classList.remove("bm-drop-after"));
  $$(".drop-line").forEach(x => x.remove());
  $$(".drag-over-col").forEach(x => x.classList.remove("drag-over-col"));
  $$(".bm-drop-before").forEach(x => x.classList.remove("bm-drop-before"));
  $$(".bm-drop-into").forEach(x => x.classList.remove("bm-drop-into"));
  $$(".link-drop").forEach(x => x.classList.remove("link-drop"));
}
// a link dragged from Links, or a link, contact, list or note dragged off a
// task, onto a task (card, List row or Table row, in any view) is added to it.
// In the Notes view, the same from one note to another
const ATTACH_DRAGS = ["bm", "chip-lnk", "chip-ct", "chip-nt"];
const taskDropEl = e => {
  if (!ATTACH_DRAGS.includes(drag?.kind)) return null;
  const el = e.target.closest?.("#main .card[data-note], #main .crow[data-note], #main tr.row[data-note], #main .in-card");
  return el && (el.dataset.note || el.dataset.info) !== drag.from ? el : null;
};
const linkDropCard = taskDropEl;
// add what's being dragged to task (or note) n; the toast says what happened
function attachDragged(n) {
  if (drag.kind === "chip-nt") {
    const x = info(drag.id); if (!x) return;
    if ((n.notes || []).includes(x.id)) { toast(`“${esc(n.title || "This task")}” already has “${esc(infoTitle(x))}”.`); return; }
    attachInfo(n, x.id);
    toast(`Added “${esc(infoTitle(x))}” to “${esc(n.title || "task")}”.`);
  } else if (drag.kind === "chip-ct") {
    const it = ctItem(drag.id); if (!it) return;
    n.contacts ||= [];
    if (n.contacts.includes(drag.id)) { toast(`“${esc(n.title || "This task")}” already has “${esc(ctLabel(it))}”.`); return; }
    n.contacts.push(drag.id);
    toast(`Added “${esc(ctLabel(it))}” to “${esc(n.title || "task")}”.`);
  } else {
    const x = bookmark(drag.id); if (!x) return;
    n.links ||= [];
    if (n.links.includes(x.b.id)) { toast(`“${esc(n.title || "This task")}” already links “${esc(x.b.title)}”.`); return; }
    n.links.push(x.b.id);
    toast(`Linked “${esc(x.b.title)}” to “${esc(n.title || "task")}”.`);
  }
  n.updated = nowSec();
  save(); render();
}
function cardAfter(container, y) {
  // the first card whose middle is below the pointer: drop goes before it
  return [...container.querySelectorAll(":scope > .card:not(.dragging)")].find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
}
// the element of `els` nearest the pointer, if it's within `reach` pixels
// (so a drop in the gap between boards or lanes still counts)
function nearestEl(els, x, y, reach = 56) {
  let best = null, bestD = Infinity;
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (d < bestD) { bestD = d; best = el; }
  }
  return bestD <= reach ? best : null;
}
// the open board a drag is over: the one under the pointer, or the nearest one
function dropCol(e) {
  return e.target.closest(".column:not(.collapsed)") || nearestEl($$("#main .column:not(.collapsed)"), e.clientX, e.clientY);
}
// the notes list a dragged card would land in: the one under the pointer,
// a collapsed section's header (drops at its end), or else the section at
// the pointer's height
function dropList(e, col) {
  const list = e.target.closest(".notes");
  if (list && col.contains(list)) return list;
  const arch = e.target.closest(".archive");
  if (arch && col.contains(arch)) return $(".notes", arch);
  const sec = e.target.closest(".section");
  if (sec && col.contains(sec)) return $(".notes", sec);
  const secs = $$(".col-body > .section", col);
  const at = secs.find(x => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; })
    || nearestEl(secs, e.clientX, e.clientY, Infinity);
  return at ? $(".notes", at) : $(".notes", col);
}

// a collapsed board takes what's dropped on its chip; a collapsed group opens
// while something is dragged over it, to get to its boards
const foldChip = e => e.target.closest?.("#main .fold-chip[data-unfold]");
let openedForDrag = false;
function openForDrag(e) {
  const g = e.target.closest?.("#main .group.collapsed");
  if (g) { g.classList.remove("collapsed"); openedForDrag = true; }
}
// at the end of its top part (General), its links or its sections
function dropOnFolded(b) {
  if (drag.kind === "note") {
    const n = note(drag.id);
    n.boardId = b.id; n.sectionId = null;
    if (inArchive(n)) setArchived(n, false);
    n.updated = nowSec();
    placeAtEnd(n);
  } else if (drag.kind === "sec") {
    if (drag.id) moveSection(drag.id, boardById(drag.from), b, [...orderedSections(b).map(s => (s ? s.id : "")), drag.id]);
  } else moveBmOrFolder(boardById(drag.from), b, { folderId: null });
}

// scroll whatever is under the pointer (a board, a lane, the page) while
// dragging near its edge, so far-away places can be reached
document.addEventListener("dragover", e => {
  if (!drag && !infoDrag) return;
  const edge = 48, step = (dist) => Math.ceil((edge - dist) / 3);
  const scrollers = [e.target.closest?.(".col-body, .lane-body"), $("#main")].filter(Boolean);
  for (const el of scrollers) {
    const r = el.getBoundingClientRect();
    if (el.scrollHeight <= el.clientHeight) continue;
    if (e.clientY < r.top + edge && el.scrollTop > 0) { el.scrollTop -= step(e.clientY - r.top); break; }
    if (e.clientY > r.bottom - edge && el.scrollTop + el.clientHeight < el.scrollHeight) { el.scrollTop += step(r.bottom - e.clientY); break; }
  }
});
$("#main").addEventListener("dragover", e => {
  if (!drag) return;
  const lc = linkDropCard(e);
  if (lc) { e.preventDefault(); e.dataTransfer.dropEffect = drag.kind === "bm" ? "link" : "copy"; clearDropMarks(); lc.classList.add("link-drop"); return; }
  if (drag.kind.startsWith("chip-")) return;
  openForDrag(e);
  const chip = foldChip(e);
  if (chip) {
    clearDropMarks();
    if (drag.kind === "sec" && drag.id === "") return;   // General stays on its board
    e.preventDefault();
    chip.classList.add("drag-over-col");
    return;
  }
  const col = dropCol(e);
  if (!col) return;
  if (drag.kind === "sec" && drag.id === "" && col.dataset.board !== drag.from) { clearDropMarks(); return; }   // General stays on its board
  e.preventDefault();
  clearDropMarks();
  if (drag.kind === "sec") {
    const at = sectionDropPoint(e, col);
    if (!at) return;
    const line = document.createElement("div");
    line.className = "drop-line sec-line";
    at.body.insertBefore(line, at.before || $(":scope > .archive", at.body));
    return;
  }
  if (drag.kind === "note") {
    const list = dropList(e, col);
    const sec = list.closest(".section, .archive");
    if (sec?.classList.contains("collapsed")) { sec.classList.add("drag-over-col"); return; }
    const line = document.createElement("div");
    line.className = "drop-line";
    list.insertBefore(line, cardAfter(list, e.clientY));
  } else if (drag.kind === "bm" || drag.kind === "bmf") {
    const t = bmDropTarget(e, col);
    if (t.invalid) return;
    if (t.into) t.el.classList.add("bm-drop-into");
    else if (t.before) t.before.classList.add("bm-drop-before");
    else col.classList.add("drag-over-col");
  }
});
$("#main").addEventListener("drop", e => {
  if (!drag) return;
  const lc = linkDropCard(e);
  if (lc) {
    e.preventDefault();
    const n = holder(lc.dataset.note || lc.dataset.info);
    clearDropMarks();
    if (n) attachDragged(n);
    drag = null;
    return;
  }
  if (drag.kind.startsWith("chip-")) { drag = null; clearDropMarks(); return; }
  const chip = foldChip(e);
  if (chip) {
    e.preventDefault();
    dropOnFolded(boardById(chip.dataset.unfold));
    drag = null; clearDropMarks(); save(); render();
    return;
  }
  const col = dropCol(e);
  if (!col) return;
  e.preventDefault();
  const bid = col.dataset.board;
  if (drag.kind === "sec") {
    const at = sectionDropPoint(e, col);
    if (at) moveSection(drag.id, boardById(drag.from), boardById(bid), at.order);
    drag = null; clearDropMarks(); save(); render();
    return;
  }
  if (drag.kind === "note") {
    const n = note(drag.id);
    const list = dropList(e, col);
    const collapsedSec = list.closest(".section.collapsed, .archive.collapsed");
    const before = collapsedSec ? null : cardAfter(list, e.clientY);
    n.boardId = bid;
    // into the archive keeps its section, for when it comes back out;
    // out of the archive into a section brings it back (not done any more)
    if (list.dataset.archive) n.archived = true;
    else { n.sectionId = list.dataset.section || null; if (inArchive(n)) setArchived(n, false); }
    n.updated = nowSec();
    if (before) {
      ws.notes.splice(ws.notes.indexOf(n), 1);
      ws.notes.splice(ws.notes.indexOf(note(before.dataset.note)), 0, n);
    } else placeAtEnd(n);
  } else if (drag.kind === "bm" || drag.kind === "bmf") {
    // reorder, file into folders, or move to another board (links on notes keep working)
    const t = bmDropTarget(e, col);
    if (!t.invalid) moveBmOrFolder(boardById(drag.from), boardById(bid), t);
  }
  drag = null;
  clearDropMarks();
  save(); render();
});

// where a dragged section would land in a board: the element to insert the
// drop line before, and the board's new section order ("" = General)
function sectionDropPoint(e, col) {
  if (drag.id === "" && col.dataset.board !== drag.from) return null;   // General stays on its board
  const body = $(".col-body", col);
  const secs = $$(":scope > .section", body).filter(x => !(x.classList.contains("dragging")));
  const before = secs.find(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
  let order = secs.map(x => x.dataset.section);
  let i = before ? order.indexOf(before.dataset.section) : order.length;
  order.splice(i, 0, drag.id);
  return { body, before, order };
}

function moveSection(id, src, dst, order) {
  if (id === "") {
    src.generalPos = order.indexOf("");
    return;
  }
  const sec = src.sections.find(x => x.id === id);
  if (!sec) return;
  if (src !== dst) {
    src.sections = src.sections.filter(x => x !== sec);
    if ((src.generalPos || 0) > src.sections.length) src.generalPos = src.sections.length;
    // its notes come along, in the same order
    ws.notes.forEach(n => { if (n.sectionId === id) { n.boardId = dst.id; n.updated = nowSec(); } });
    dst.sections.push(sec);
  }
  const ids = order.filter(x => x !== "");
  dst.sections = ids.map(x => dst.sections.find(y => y.id === x)).filter(Boolean);
  dst.generalPos = Math.max(0, order.indexOf(""));
}

// ---------- moving boards and groups (pointer drag on their headers) ----------
// Grab a board by its header, or a group by its header, and drag it: it
// lifts off and the others slide aside to show where it will land. Boards
// can be dropped into another group. Done with pointer events rather than
// HTML drag & drop, so it works the same in every browser and the view
// scrolls when you reach its edge.

let colDrag = null;
$("#main").addEventListener("pointerdown", e => {
  if (e.button !== 0 || !(ui.view === "board" ? !ui.board : ui.view === "notes" && !infoFilter.board)) return;
  if (e.target.closest("button, input, a")) return;
  if (e.target.closest(".sec-head")) return;
  const head = e.target.closest(".col-head, .group-head");
  if (!head) return;
  const isGroup = head.classList.contains("group-head");
  const el = isGroup ? head.parentElement : head.parentElement;
  if (el.classList.contains("collapsed")) return;   // collapsed strips open on click
  colDrag = { kind: isGroup ? "group" : "board", el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false };
});
window.addEventListener("pointermove", e => {
  if (!colDrag) return;
  colDrag.x = e.clientX; colDrag.y = e.clientY;
  if (!colDrag.started) {
    if (Math.hypot(e.clientX - colDrag.x0, e.clientY - colDrag.y0) < 6) return;
    startLift(e);
  }
  e.preventDefault();
  colDrag.el.style.left = `${e.clientX - colDrag.dx}px`;
  colDrag.el.style.top = `${e.clientY - colDrag.dy}px`;
  placeLifted();
});
window.addEventListener("pointerup", () => endLift(true));
window.addEventListener("pointercancel", () => endLift(false));
window.addEventListener("keydown", e => { if (e.key === "Escape" && colDrag?.started) endLift(false); });

function startLift(e) {
  const { el } = colDrag;
  const r = el.getBoundingClientRect();
  Object.assign(colDrag, { started: true, dx: e.clientX - r.left, dy: e.clientY - r.top });
  const ph = document.createElement("div");
  ph.className = colDrag.kind === "group" ? "group-placeholder" : "col-placeholder";
  if (colDrag.kind === "group") ph.style.width = `${r.width}px`;   // a board's slot takes its grid cell's width
  ph.style.height = `${r.height}px`;
  el.after(ph);
  colDrag.ph = ph;
  Object.assign(el.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
  el.classList.add("lifted");
  document.body.classList.add("moving-col");
  window.getSelection()?.removeAllRanges();
  // scroll the view while the pointer is near an edge
  colDrag.scroller = setInterval(() => {
    const main = $("#main"), m = main.getBoundingClientRect(), edge = 70;
    let vx = 0, vy = 0;
    if (colDrag.x > m.right - edge) vx = Math.min(24, (colDrag.x - (m.right - edge)) / 3);
    else if (colDrag.x < m.left + edge) vx = -Math.min(24, ((m.left + edge) - colDrag.x) / 3);
    if (colDrag.y > m.bottom - edge) vy = Math.min(20, (colDrag.y - (m.bottom - edge)) / 3);
    else if (colDrag.y < m.top + edge / 2) vy = -Math.min(20, ((m.top + edge / 2) - colDrag.y) / 3);
    if (vx || vy) { main.scrollLeft += vx; main.scrollTop += vy; placeLifted(); }
  }, 16);
}

function placeLifted() {
  const { x, y, ph, kind } = colDrag;
  const canvas = $(".canvas");
  if (kind === "group") {
    const others = $$(".canvas > .group:not(.lifted)");
    const before = others.find(g => { const r = g.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
    if (ph.nextElementSibling !== before) canvas.insertBefore(ph, before);
    return;
  }
  // board: the expanded group under the pointer (or the nearest one), then
  // the slot between that group's boards
  for (const g of $$(".canvas > .group.collapsed")) {   // over a collapsed one: open it
    const r = g.getBoundingClientRect();
    if (y >= r.top && y <= r.bottom) g.classList.remove("collapsed");
  }
  const groups = $$(".canvas > .group:not(.collapsed)");
  const dist = g => { const r = g.getBoundingClientRect(); return y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; };
  const target = groups.reduce((best, g) => (best && dist(best) <= dist(g) ? best : g), null);
  if (!target) return;
  const cols = $(".group-cols", target);
  const others = $$(":scope > .column:not(.lifted)", cols);
  if (!others.length) { if (ph.parentElement !== cols) cols.appendChild(ph); return; }
  // boards wrap onto several rows: take the board nearest the pointer and
  // drop before or after it depending on which half the pointer is over
  let best = null, bestD = Infinity;
  for (const c of others) {
    const r = c.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; best = c; }
  }
  const r = best.getBoundingClientRect();
  let before = x < r.left + r.width / 2 ? best : best.nextElementSibling;
  if (before === ph) before = ph.nextElementSibling;
  if (ph.parentElement !== cols || ph.nextElementSibling !== before) cols.insertBefore(ph, before);
}

// The group or board that a dropped one (x) goes next to: { x, after: 0 or 1 }.
// The empty ones show after the others whatever their own order, so only one of
// its own kind says where it goes: the next, else the nearest before, else after
function dropNeighbour(d, x, find) {
  const last = goesLast(x), key = d.kind;
  const same = el => { const y = el !== d.el && el.dataset?.[key] && find(el.dataset[key]); return y && goesLast(y) === last ? y : null; };
  const walk = step => { const l = []; for (let el = d.ph[step]; el; el = el[step]) if (el !== d.el && el.dataset?.[key]) l.push(el); return l; };
  const next = walk("nextElementSibling"), prev = walk("previousElementSibling");
  if (next[0] && same(next[0])) return { x: same(next[0]), after: 0 };
  const p = prev.find(same); if (p) return { x: same(p), after: 1 };
  const n = next.find(same); return n ? { x: same(n), after: 0 } : null;
}

function endLift(commit) {
  if (!colDrag) return;
  const d = colDrag;
  colDrag = null;
  if (!d.started) return;   // a plain click (or the first half of a double-click)
  clearInterval(d.scroller);
  document.body.classList.remove("moving-col");
  if (commit) {
    if (d.kind === "group") {
      const g = group(d.el.dataset.group), by = dropNeighbour(d, g, group);
      if (by) {
        ws.groups.splice(ws.groups.indexOf(g), 1);
        ws.groups.splice(ws.groups.indexOf(by.x) + by.after, 0, g);
      }
    } else {
      const b = boardById(d.el.dataset.board);
      const gid = d.ph.closest(".group").dataset.group, by = dropNeighbour(d, b, boardById);
      ws.boards.splice(ws.boards.indexOf(b), 1);
      b.groupId = gid;
      let at;
      if (by) at = ws.boards.indexOf(by.x) + by.after;
      else { at = ws.boards.length; ws.boards.forEach((x, i) => { if (x.groupId === gid) at = i + 1; }); }
      ws.boards.splice(at, 0, b);
    }
    save();
  }
  render();
}

// ---------- groups, boards, sections ----------

function addGroup() {
  const g = newGroup("New group");
  ws.groups.unshift(ws.groups.pop());   // first, by the button that adds it
  showBoards();
  setCollapsed(g, false);
  opened.first = g.id;
  save(); render();
  const h3 = $(`.group[data-group="${g.id}"] .group-head h3`);
  h3?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  if (h3) renameInline(h3, g);
}

function addBoard(groupId) {
  let g = group(groupId) || ws.groups.find(x => !x.hibernated) || ws.groups[0];
  if (!g) g = newGroup("General");
  g.collapsed = false; g.hibernated = false;
  const b = { id: uid(), groupId: g.id, name: "New board", color: PALETTE[ws.boards.length % PALETTE.length], bookmarks: [], sections: [], bookmarksOpen: false };
  let at = ws.boards.length;
  ws.boards.forEach((x, i) => { if (x.groupId === g.id) at = i + 1; });
  ws.boards.splice(at, 0, b);
  showBoards();
  setCollapsed(g, false); setCollapsed(b, false);
  save(); render();
  const h2 = $(`.column[data-board="${b.id}"] .col-head h2`);
  h2?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  if (h2) renameInline(h2, b);
}

function addSection(b) {
  const s = { id: uid(), name: "New section" };
  b.sections.push(s);
  b.collapsed = false;
  save(); renderMain();
  const el = $(`.column[data-board="${b.id}"] .section[data-section="${s.id}"] .sec-name`);
  el?.scrollIntoView({ block: "nearest" });
  if (el) renameInline(el, s);
}

// rename anything with a .name in place
function renameInline(el, obj) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = obj.name;
  input.className = "rename";
  // so the mouse can select text in it, instead of dragging what it's in
  const mover = el.closest('[draggable="true"]');
  if (mover) mover.draggable = false;
  el.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = ok => {
    if (done) return; done = true;
    if (ok && input.value.trim() && input.value.trim() !== obj.name) { obj.name = input.value.trim(); save(); }
    else if (input.isConnected) {
      // nothing changed: just put the name back, so a click elsewhere that ended it still counts
      if (mover) mover.draggable = true;
      input.replaceWith(el);
      return;
    }
    render();
  };
  input.onkeydown = e => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); e.stopPropagation(); };
  input.onblur = () => finish(true);
  input.onclick = e => e.stopPropagation();
  input.onpointerdown = e => e.stopPropagation();
}

function closeMenu() { $(".menu")?.remove(); }
document.addEventListener("mousedown", e => { if (!e.target.closest(".menu")) closeMenu(); });
// Esc closes an open menu first, before anything under it (a note, a dialog)
window.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !$(".menu")) return;
  e.preventDefault(); e.stopImmediatePropagation();
  closeMenu();
}, true);

function popMenu(anchor, html, onPick) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "menu";
  m.innerHTML = html;
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.top = `${Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8))}px`;
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  m.onclick = e => {
    const btn = e.target.closest("button"); if (!btn) return;
    closeMenu();
    onPick(btn.dataset);
  };
}
const colorRow = cur => `<div class="colors">${PALETTE.map(c => `<button data-color="${c}" class="${cur === c ? "on" : ""}" style="background:${c}"></button>`).join("")}</div>`;
const stateItems = x => `
  <button data-m="collapsed">${isCollapsed(x) ? ICON.unfold : ICON.fold} ${isCollapsed(x) ? "Expand" : "Collapse"}</button>
  <button data-m="hibernated">${ICON.moon} Hibernate</button>`;

function boardMenu(b, anchor) {
  const others = ws.groups.filter(g => g.id !== b.groupId), onNotes = ui.view === "notes";
  popMenu(anchor, `
    <button data-m="rename">${ICON.edit} Rename</button>
    ${onNotes ? `<button data-m="add-note">${ICON.plusSm} Add note</button>` : `<button data-m="add-sec">${ICON.plusSm} Add section</button>`}
    <button data-m="add-bm">${ICON.bookmark} Add link</button>
    <button data-m="only">${ICON.eye} Show only this board</button>
    ${aiMenuItem("Ask AI about this board…")}
    ${profileMenuItem()}
    <hr>${stateItems(b)}
    ${others.length ? `<hr><div class="menu-label">Move to group</div>${others.map(g => `<button data-to-group="${g.id}"><span class="gdot" style="background:${g.color}"></span>${esc(g.name)}</button>`).join("")}` : ""}
    <hr>${colorRow(b.color)}<hr>
    <button data-m="delete" class="danger">Delete board…</button>`, d => {
    if (d.color) { b.color = d.color; save(); render(); return; }
    if (d.toGroup) { b.groupId = d.toGroup; const g = group(d.toGroup); ws.boards.splice(ws.boards.indexOf(b), 1); let at = ws.boards.length; ws.boards.forEach((x, i) => { if (x.groupId === g.id) at = i + 1; }); ws.boards.splice(at, 0, b); save(); render(); return; }
    switch (d.m) {
      case "rename": { const h2 = $(`.column[data-board="${b.id}"] .col-head h2`); if (h2) renameInline(h2, b); break; }
      case "add-sec": addSection(b); break;
      case "add-note": newInfo(b); break;
      case "add-bm": editBookmark(b, null); break;
      case "ai": askAI("board", b.id, b.name); break;
      case "profile": toProfile("board", b.id, b.name); break;
      case "only": if (onNotes) infoFilter.board = b.id; else { ui.board = b.id; saveSettings(); } render(); break;
      case "collapsed": case "hibernated": setState(b, d.m, d.m === "collapsed" ? !isCollapsed(b) : !b[d.m]); break;
      case "delete": deleteBoard(b); break;
    }
  });
}

function groupMenu(g, anchor) {
  popMenu(anchor, `
    <button data-m="rename">${ICON.edit} Rename</button>
    <button data-m="add-board">${ICON.plusSm} Add board</button>
    ${profileMenuItem()}
    <hr>${stateItems(g)}
    <button data-m="fold-all">${ICON.fold} Collapse all its boards</button>
    <button data-m="unfold-all">${ICON.unfold} Expand all its boards</button>
    <hr>${colorRow(g.color)}<hr>
    <button data-m="delete" class="danger">Delete group…</button>`, d => {
    if (d.color) { g.color = d.color; save(); render(); return; }
    switch (d.m) {
      case "rename": { const h3 = $(`.group[data-group="${g.id}"] .group-head h3`); if (h3) renameInline(h3, g); break; }
      case "add-board": addBoard(g.id); break;
      case "profile": toProfile("group", g.id, g.name); break;
      case "collapsed": case "hibernated": setState(g, d.m, d.m === "collapsed" ? !isCollapsed(g) : !g[d.m]); break;
      case "fold-all": boardsIn(g).forEach(b => setCollapsed(b, true)); save(); render(); break;
      case "unfold-all": boardsIn(g).forEach(b => setCollapsed(b, false)); save(); render(); break;
      case "delete": deleteGroup(g); break;
    }
  });
}

function sectionMenu(b, s, anchor) {
  const i = b.sections.indexOf(s);
  popMenu(anchor, `
    <button data-m="rename">${ICON.edit} Rename</button>
    <button data-m="add">${ICON.plusSm} Add a task here</button>
    ${aiMenuItem("Ask AI about this section…")}
    ${profileMenuItem()}
    <button data-m="collapse">${s.collapsed ? ICON.unfold : ICON.fold} ${s.collapsed ? "Expand" : "Collapse"}</button>
    ${i > 0 ? `<button data-m="up">Move up</button>` : ""}
    ${i < b.sections.length - 1 ? `<button data-m="down">Move down</button>` : ""}
    <hr><button data-m="delete" class="danger">Delete section…</button>`, d => {
    switch (d.m) {
      case "rename": { const el = $(`.column[data-board="${b.id}"] .section[data-section="${s.id}"] .sec-name`); if (el) renameInline(el, s); break; }
      case "add": newNote(b, s.id); break;
      case "ai": askAI("section", s.id, `${s.name} (${b.name})`); break;
      case "profile": toProfile("section", s.id, s.name, b.name); break;
      case "collapse": s.collapsed = !s.collapsed; save(); renderMain(); break;
      case "up": case "down": b.sections.splice(i, 1); b.sections.splice(i + (d.m === "up" ? -1 : 1), 0, s); save(); renderMain(); break;
      case "delete": {
        const count = ws.notes.filter(n => n.sectionId === s.id).length;
        confirmBox(`Delete the section “${esc(s.name)}”?`, count ? `Its ${count} task(s) stay on the board, at the top (outside any section).` : "It has no tasks.", "Delete", () => {
          const snapshot = JSON.stringify(ws);
          b.sections = b.sections.filter(x => x !== s);
          ws.notes.forEach(n => { if (n.sectionId === s.id) n.sectionId = null; });
          save(); render();
          offerUndo(`Deleted section “${esc(s.name)}”.`, snapshot);
        });
      }
    }
  });
}

function dropBoardData(b) {
  const bmIds = new Set((b.bookmarks || []).map(x => x.id));
  ws.boards = ws.boards.filter(x => x !== b);
  ws.notes = ws.notes.filter(n => n.boardId !== b.id);
  // its notes stay, on no board
  for (const x of ws.infoNotes) if (x.boardId === b.id) x.boardId = null;
  holders().forEach(n => { n.links = (n.links || []).filter(id => !bmIds.has(id)); });
  if (ui.board === b.id) ui.board = "";
}
// what happens to the notes on boards about to be deleted
const infosStay = bs => { const c = ws.infoNotes.filter(x => bs.some(b => b.id === x.boardId)).length; return c ? ` ${c} note(s) stay in Notes, on no board.` : ""; };
function deleteBoard(b) {
  const count = ws.notes.filter(n => n.boardId === b.id).length;
  confirmBox(`Delete the board “${esc(b.name)}”?`, `This removes the board, its ${(b.bookmarks || []).length} link(s) and its ${count} task(s).${infosStay([b])} You can undo right after.`, "Delete", () => {
    const snapshot = JSON.stringify(ws);
    dropBoardData(b);
    save(); render();
    offerUndo(`Deleted “${esc(b.name)}”.`, snapshot);
  });
}
function deleteGroup(g) {
  const bs = boardsIn(g);
  const count = ws.notes.filter(n => bs.some(b => b.id === n.boardId)).length;
  confirmBox(`Delete the group “${esc(g.name)}”?`, bs.length ? `This removes its ${bs.length} board(s) and their ${count} task(s). To keep a board, move it to another group first (board menu → Move to group).${infosStay(bs)} You can undo right after.` : "The group is empty.", "Delete", () => {
    const snapshot = JSON.stringify(ws);
    bs.forEach(dropBoardData);
    ws.groups = ws.groups.filter(x => x !== g);
    save(); render();
    offerUndo(`Deleted group “${esc(g.name)}”.`, snapshot);
  });
}

function offerUndo(msg, snapshot) {
  const t = toast(`${msg} <button>Undo</button>`, 8000);
  $("button", t).onclick = () => { ws = JSON.parse(snapshot); t.classList.remove("show"); save(); render(); };
}

// ---------- modals ----------

function modal(html, cls = "") {
  closeModal();
  const o = document.createElement("div");
  o.className = "overlay";
  o.innerHTML = `<div class="modal ${cls}">${html}</div>`;
  document.body.appendChild(o);
  o.addEventListener("mousedown", e => { if (e.target === o && !o._keep) o._close?.(); });
  o._close = closeModal;
  return o;
}
function closeModal() { $(".overlay")?.remove(); }

// A task or note opens to be read: its text rendered, its chips and links,
// and an Edit button (or E) that brings the editor - the Markdown source,
// its bar and the "+ tag", "+ due"… buttons. Clicking a chip edits too, with
// that chip's panel open. New ones open straight in the editor.
// onEdit: called once the editor shows (to size the text and focus it).
function readView(o, { reading, onEdit, ai }) {
  const m = $(".modal", o), close = $(".foot .primary", o);
  let a = null;
  if (ai) {   // { kind, id, label }: Ask AI, shown while reading
    a = document.createElement("button");
    a.className = "read-ai"; a.innerHTML = `${CHAT_SPARK} Ask AI`; a.title = "Open the AI chat with this attached";
    a.onclick = () => { o._close(); askAI(ai.kind, ai.id, ai.label()); };
    close.before(a);
  }
  const btn = document.createElement("button");
  btn.className = "primary"; btn.innerHTML = `${ICON.edit} Edit`; btn.title = "Edit (E)";
  close.before(btn);
  const set = on => {
    m.classList.toggle("reading", on);
    btn.hidden = !on;
    if (a) a.hidden = !on;
    close.classList.toggle("primary", !on);
    if (!on) onEdit?.();
  };
  btn.onclick = () => set(false);
  // capture: switch to the editor before the chip's own handler opens its panel
  o.addEventListener("click", e => {
    if (m.classList.contains("reading") && e.target.closest("[data-open]") && !e.target.closest(".ne-where")) set(false);
  }, true);
  o.addEventListener("keydown", e => {
    if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey && !e.altKey && m.classList.contains("reading")
      && !e.target.matches("input, textarea, select")) { e.preventDefault(); set(false); }
  });
  set(reading);
  if (reading) btn.focus();
  return set;
}

// A thing shown to be read in its own panel (a template, a contact, a list),
// whose editor is a form of its own: body is the panel's content, acts the
// buttons before Edit ({ label, cls, title, run }). Edit (or E) closes this
// and opens edit(); Esc or Close closes it.
function readModal(body, { edit, acts = [], cls = "", ai }) {
  if (ai) acts = [...acts, { label: `${CHAT_SPARK} Ask AI`, title: "Open the AI chat with this attached", run: () => { o._close(); askAI(ai.kind, ai.id, ai.label); } }];
  const o = modal(`${body}<div class="foot"><div class="spacer"></div>
    ${acts.map((a, i) => `<button class="${a.cls || ""}" data-ract="${i}"${a.title ? ` title="${esc(a.title)}"` : ""}>${a.label}</button>`).join("")}
    <button class="primary" data-ract="edit" title="Edit (E)">${ICON.edit} Edit</button><button data-ract="close">Close</button></div>`, `note-view read-modal ${cls}`);
  o.addEventListener("click", e => {
    const b = e.target.closest("[data-ract]"); if (!b) return;
    const k = b.dataset.ract;
    if (k === "close") o._close();
    else if (k === "edit") { o._close(); edit(); }
    else acts[+k].run(b);
  });
  o.addEventListener("keydown", e => {
    if (e.key.toLowerCase() === "e" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches("input, textarea, select")) { e.preventDefault(); o._close(); edit(); }
  });
  $('[data-ract="edit"]', o).focus();
  return o;
}
document.addEventListener("keydown", e => {
  const o = $(".overlay");
  if (e.key === "Escape" && o) { e.preventDefault(); o._close?.(); return; }
  if (e.key === "/" && !o && ui.view !== "templates" && !e.target.matches("input, textarea, select")) { e.preventDefault(); $({ contacts: "#ctSearch", notes: "#inSearch" }[ui.view] || "#search").focus(); }
  // 1-9, 0, N, C and T pick a view (each button's data-key)
  if (/^[0-9nct]$/i.test(e.key) && !o && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches("input, textarea, select, [contenteditable]")) {
    const b = $(`#viewSeg button[data-key="${e.key.toLowerCase()}"]`);
    if (b) { ui.view = b.dataset.view; saveSettings(); render(); }
  }
});

function confirmBox(title, text, okLabel, onOk) {
  const o = modal(`<h3>${title}</h3><div class="muted">${text}</div>
    <div class="foot"><div class="spacer"></div><button data-x="no">Cancel</button><button class="danger" data-x="yes">${okLabel}</button></div>`, "small");
  o.onclick = e => { const x = e.target.closest("[data-x]")?.dataset.x; if (x === "yes") { closeModal(); onOk(); } else if (x === "no") closeModal(); };
  $("button.danger", o).focus();
}

// ---------- bookmark folders ----------

function addBmMenu(b, folderId, anchor) {
  popMenu(anchor, `
    <button data-m="bm">${ICON.bookmark} Link…</button>
    <button data-m="files">${ICON.file} Local files…</button>
    <button data-m="folder">${ICON.folder} New folder</button>`, d => {
    if (d.m === "bm") editBookmark(b, null, folderId);
    if (d.m === "folder") newBmFolder(b, folderId);
    if (d.m === "files") addBmFiles(b, folderId);
  });
}
function addBmFiles(b, folderId) {
  pickPaths("file", true).then(items => {
    if (!items.length) return;
    const skipped = addBookmarks(b, items, folderId);
    openBmPath(b, folderId);
    save(); render();
    if (skipped) toast(skipped === items.length ? "Already in Links." : skippedMsg(skipped).trim());
  });
}

// make sure a folder (and the bookmarks list) is open so new things are
// visible. The Links view has its own folds, and adding there shouldn't
// unfold anything on the Board view.
function openBmPath(b, folderId) {
  const linksView = ui.view === "bookmarks";
  if (linksView) setVopt("fold:bmb:" + b.id, false);
  else b.bookmarksOpen = true;
  for (let f = bmFolder(b, folderId), guard = 0; f && guard < 50; f = bmFolder(b, f.parentId), guard++) {
    if (linksView) setVopt("fold:bmf:" + f.id, false);
    else f.collapsed = false;
  }
}
// a folder's name on screen, in the Links view or on its board
const bmFolderNameEl = (b, f) => ui.view === "bookmarks"
  ? $(`.bmv-board[data-board="${b.id}"] .bmv-folder[data-folder="${f.id}"] .fname`)
  : $(`.column[data-board="${b.id}"] .bm-folder[data-folder="${f.id}"] .fname`);
function renameBmFolder(b, f) {
  const el = bmFolderNameEl(b, f);
  if (!el) return;
  if (ui.view === "bookmarks") el.parentElement.draggable = false;   // so the mouse can select text while naming it
  renameInline(el, f);
}

function newBmFolder(b, parentId) {
  const f = { id: uid(), name: "New folder", parentId: parentId || null };
  bmFolders(b).push(f);
  openBmPath(b, parentId);
  save(); renderMain();
  renameBmFolder(b, f);
}

function folderMenu(b, f, anchor) {
  // folded on the board (f.collapsed), or in the Links view (its own fold)
  const linksView = ui.view === "bookmarks";
  const folded = linksView ? isFolded("bmf:" + f.id) : f.collapsed;
  popMenu(anchor, `
    <button data-m="rename">${ICON.edit} Rename</button>
    <button data-m="bm">${ICON.bookmark} Add link here</button>
    <button data-m="files">${ICON.file} Add local files here…</button>
    <button data-m="sub">${ICON.folder} New subfolder</button>
    ${profileMenuItem()}
    <button data-m="fold">${folded ? ICON.unfold : ICON.fold} ${folded ? "Expand" : "Collapse"}</button>
    <hr><button data-m="delete" class="danger">Delete folder…</button>`, d => {
    switch (d.m) {
      case "rename": renameBmFolder(b, f); break;
      case "bm": editBookmark(b, null, f.id); break;
      case "files": addBmFiles(b, f.id); break;
      case "sub": newBmFolder(b, f.id); break;
      case "profile": toProfile("folder", f.id, f.name, b.name); break;
      case "fold":
        if (linksView) toggleFold("bmf:" + f.id);
        else { f.collapsed = !f.collapsed; save(); }
        renderMain(); break;
      case "delete": deleteBmFolder(b, f); break;
    }
  });
}

function deleteBmFolder(b, f) {
  const inside = folderDescendants(b, f.id);
  const count = (b.bookmarks || []).filter(x => inside.has(x.folderId)).length;
  const o = modal(`<h3>Delete the folder “${esc(f.name)}”?</h3>
    <div class="muted">${count ? `It holds ${count} link${count === 1 ? "" : "s"}${inside.size > 1 ? `, in ${inside.size - 1} subfolder${inside.size === 2 ? "" : "s"} too` : ""}.` : "It's empty."} You can undo right after.</div>
    <div class="foot"><div class="spacer"></div><button data-x="no">Cancel</button>
      ${count ? `<button data-x="keep">Keep the links</button><button class="danger" data-x="all">Delete with its links</button>` : `<button class="danger" data-x="keep">Delete</button>`}</div>`, "small");
  o.onclick = e => {
    const a = e.target.closest("[data-x]")?.dataset.x;
    if (!a) return;
    closeModal();
    if (a === "no") return;
    const snapshot = JSON.stringify(ws);
    if (a === "keep") {
      // its contents move up one level, where the folder was
      for (const g of bmFolders(b)) if (g.parentId === f.id) g.parentId = f.parentId || null;
      for (const x of b.bookmarks || []) if (x.folderId === f.id) x.folderId = f.parentId || null;
      b.bmFolders = bmFolders(b).filter(g => g !== f);
    } else {
      const gone = new Set((b.bookmarks || []).filter(x => inside.has(x.folderId)).map(x => x.id));
      b.bookmarks = (b.bookmarks || []).filter(x => !gone.has(x.id));
      b.bmFolders = bmFolders(b).filter(g => !inside.has(g.id));
      holders().forEach(n => { n.links = (n.links || []).filter(id => !gone.has(id)); });
      if (gone.has(ui.bookmark)) ui.bookmark = null;
    }
    save(); render();
    offerUndo(`Deleted folder “${esc(f.name)}”.`, snapshot);
  };
}

// where a dragged bookmark or folder would land: into a folder row, before a
// bookmark (in that bookmark's folder), or at the top level of the board
function bmDropTarget(e, col) {
  const dst = boardById(col.dataset.board);
  const fl = e.target.closest("li.bm-folder");
  if (fl && col.contains(fl)) {
    const id = fl.dataset.folder;
    if (drag.kind === "bmf" && drag.from === dst.id && folderDescendants(dst, drag.id).has(id)) return { invalid: true };
    return { into: id, el: fl };
  }
  const li = e.target.closest("li[data-bm]");
  if (li && col.contains(li)) {
    const x = (dst.bookmarks || []).find(y => y.id === li.dataset.bm);
    if (drag.kind === "bmf" && x?.folderId && drag.from === dst.id && folderDescendants(dst, drag.id).has(x.folderId)) return { invalid: true };
    return { before: li, folderId: x?.folderId || null };
  }
  return { folderId: null };
}

function moveBmOrFolder(src, dst, t) {
  const parent = t.into || t.folderId || null;
  dst.bookmarks ||= [];
  if (drag.kind === "bm") {
    const i = src.bookmarks.findIndex(x => x.id === drag.id);
    if (i < 0) return;
    const [x] = src.bookmarks.splice(i, 1);
    x.folderId = parent;
    const at = t.before ? dst.bookmarks.findIndex(y => y.id === t.before.dataset.bm) : -1;
    dst.bookmarks.splice(at < 0 ? dst.bookmarks.length : at, 0, x);
  } else {
    const f = bmFolder(src, drag.id);
    if (!f) return;
    if (src !== dst) {
      // the folder moves with everything inside it (links on notes keep working)
      const inside = folderDescendants(src, f.id);
      const folders = bmFolders(src).filter(g => inside.has(g.id));
      const items = (src.bookmarks || []).filter(x => inside.has(x.folderId));
      src.bmFolders = bmFolders(src).filter(g => !inside.has(g.id));
      src.bookmarks = (src.bookmarks || []).filter(x => !inside.has(x.folderId));
      bmFolders(dst).push(...folders);
      dst.bookmarks.push(...items);
    }
    f.parentId = parent;
    // before the folder it was dropped on, or last among its new siblings
    const rest = bmFolders(dst).filter(g => g !== f);
    const at = t.beforeFolder ? rest.findIndex(g => g.id === t.beforeFolder) : -1;
    rest.splice(at < 0 ? rest.length : at, 0, f);
    dst.bmFolders = rest;
  }
  openBmPath(dst, parent);
}

// ---------- bookmark editor ----------

function editBookmark(b, id, folderId = null) {
  const x = id ? b.bookmarks.find(y => y.id === id) : null;
  const curFolder = x ? (x.folderId || null) : folderId;
  const folderOpts = () => {
    const rows = [];
    const walk = (pid, depth) => bmFolders(b).filter(f => (f.parentId || null) === pid).forEach(f => {
      rows.push(`<option value="${f.id}" ${f.id === curFolder ? "selected" : ""}>${"\u2003".repeat(depth)}${esc(f.name)}</option>`);
      walk(f.id, depth + 1);
    });
    walk(null, 0);
    return `<option value="">— top level</option>` + rows.join("");
  };
  const linked = x ? [...notesLinkedTo(x.id), ...infosLinkedTo(x.id)] : [];
  const o = modal(`<h3>${x ? "Edit link" : `New link in ${esc(b.name)}`}</h3>
    <label class="f">Link<input type="text" id="bmUrl" placeholder="https://…  or a path: /home/…, ~/…" value="${esc(x?.url ? (isLocal(x.url) ? pathOf(x.url) : x.url) : "")}"></label>
    <div class="row pick-row"><span class="hint">or a local</span>
      <button data-x="pick-file">${ICON.file} File${x ? "" : "s"}…</button><button data-x="pick-folder">${ICON.folder} Folder…</button></div>
    <label class="f">Name (optional)<input type="text" id="bmTitle" placeholder="defaults to the site name" value="${esc(x?.title || "")}"></label>
    ${bmFolders(b).length ? `<label class="f">Folder<select id="bmFolder">${folderOpts()}</select></label>` : ""}
    ${x ? `<div class="muted">${linked.length ? `Linked from: ${linked.map(n => esc(n.title)).join(", ")}` : "No tasks or notes link to this yet — link it from one."}</div>` : ""}
    <div class="foot">${x ? `<button class="danger" data-x="del">Delete</button>` : ""}<div class="spacer"></div>
      <button data-x="cancel">Cancel</button><button class="primary" data-x="ok">${x ? "Save" : "Add"}</button></div>`, "small");
  const urlIn = $("#bmUrl", o), titleIn = $("#bmTitle", o);
  urlIn.focus();
  const ok = () => {
    const url = safeUrl(urlIn.value);
    if (!url) { urlIn.focus(); urlIn.style.borderColor = "var(--danger)"; return; }
    const title = titleIn.value.trim() || (isLocal(url) ? baseName(url) : hostOf(url));
    const fid = $("#bmFolder", o) ? ($("#bmFolder", o).value || null) : curFolder;
    const dup = findBookmarkByUrl(url, b, x?.id);
    if (dup) {
      urlIn.style.borderColor = "var(--danger)";
      let err = $(".bm-dup", o);
      if (!err) { err = document.createElement("div"); err.className = "bm-dup due-preview bad"; urlIn.closest("label").after(err); }
      err.innerHTML = `Already in Links as “${esc(dup.b.title)}” in ${bmWhere(dup)} — link that one from your tasks.`;
      urlIn.focus();
      return;
    }
    if (x) Object.assign(x, { url, title, folderId: fid });
    else { b.bookmarks ||= []; b.bookmarks.push({ id: uid(), url, title, folderId: fid }); }
    openBmPath(b, fid);
    closeModal(); save(); render();
  };
  o.addEventListener("keydown", e => { if (e.key === "Enter") ok(); });
  o.onclick = e => {
    const a = e.target.closest("[data-x]")?.dataset.x;
    if (a === "ok") ok();
    if (a === "cancel") closeModal();
    if (a === "pick-file" || a === "pick-folder") {
      pickPaths(a === "pick-folder" ? "folder" : "file", !x).then(items => {
        if (!items.length) return;
        if (items.length > 1 && !x) {
          // several files picked for a new bookmark: add them all at once
          const fid = $("#bmFolder", o) ? ($("#bmFolder", o).value || null) : curFolder;
          const skipped = addBookmarks(b, items, fid);
          openBmPath(b, fid);
          closeModal(); save(); render();
          toast(`Added ${items.length - skipped} file${items.length - skipped === 1 ? "" : "s"} to ${esc(b.name)}.${skippedMsg(skipped)}`);
          return;
        }
        urlIn.value = pathOf(items[0].url);   // keeps a folder's trailing /
        if (!titleIn.value.trim()) titleIn.value = items[0].title;
        titleIn.focus();
      });
    }
    if (a === "del") {
      closeModal();
      const snapshot = JSON.stringify(ws);
      b.bookmarks = b.bookmarks.filter(y => y !== x);
      holders().forEach(n => { n.links = (n.links || []).filter(l => l !== x.id); });
      if (ui.bookmark === x.id) ui.bookmark = null;
      save(); render();
      offerUndo(`Deleted link “${esc(x.title)}”.`, snapshot);
    }
  };
}

// ---------- note editor ----------
// Edits apply to the note as you make them (and are saved); Esc or a click
// outside just closes.

// a note opened from the board or a view, ready to edit: changes apply as you make them
// a note's text as one Markdown source, its title as the first-line heading
const noteSource = n => `# ${n.title || ""}${(n.body || "").trim() ? `\n\n${n.body}` : ""}`;
// and back: the first line (its #s dropped) is the title, the rest the body
function parseSource(text) {
  const lines = text.split("\n");
  const title = lines[0].replace(/^\s*#+\s*/, "").trim();
  const rest = lines.slice(1);
  while (rest.length && !rest[0].trim()) rest.shift();
  return { title, body: rest.join("\n") };
}

// tick a "- [ ]" box on a card or row without opening the note
document.addEventListener("click", e => {
  const box = e.target.closest("input.md-task");
  if (!box || box.closest(".overlay")) return;
  e.preventDefault(); e.stopPropagation();
  // in a note it's only ticked: it stays in the text and counts nowhere. Not
  // an edit either, or the card would jump to the top of the Notes view
  const x = info(box.closest("[data-info]")?.dataset.info);
  if (x) { x.body = MD.toggleTask(x.body, +box.dataset.line); save(); renderMain(); return; }
  const n = note(box.closest("[data-note]")?.dataset.note); if (!n) return;
  if (box.dataset.untick != null) untickKept(n, +box.dataset.untick);
  else tickBox(n, +box.dataset.line);
  save(); render();
}, true);

// ---------- Markdown bar (task editor) ----------
const MD_BAR = [
  { k: "task", t: "Checkbox (a subtask)", i: ICON.tasks },
  { k: "ul", t: "Bulleted list", i: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>') },
  { k: "ol", t: "Numbered list", i: svg('<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.5 5 4v4M3.8 13.8c.3-.6.8-.8 1.3-.8.7 0 1.1.5 1.1 1 0 .8-2.4 1.8-2.4 3H6.3"/>') },
  null,
  { k: "h", t: "Heading", i: svg('<path d="M6 4v16M18 4v16M6 12h12"/>') },
  { k: "bold", t: "Bold (Ctrl+B)", i: svg('<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z"/>') },
  { k: "italic", t: "Italic (Ctrl+I)", i: svg('<path d="M14 4h-4M14 20h-4M15 4 9 20"/>') },
  { k: "strike", t: "Strikethrough", i: svg('<path d="M4 12h16M16 6.5C15.3 5 13.8 4 12 4c-2.5 0-4 1.4-4 3.2 0 1.7 1.2 2.4 3 2.8M8 17.5c.7 1.5 2.2 2.5 4 2.5 2.5 0 4-1.4 4-3.2"/>') },
  null,
  { k: "link", t: "Link", i: ICON.link },
  { k: "code", t: "Code", i: svg('<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>') },
  { k: "quote", t: "Quote", i: svg('<path d="M4 6h16M8 12h12M8 18h12M4 11v8"/>') },
];
// replace a range of the textarea through the browser, so Ctrl+Z undoes it,
// then select [s0, s1] (offsets in the new text)
function mdReplace(ta, from, to, text, s0, s1) {
  ta.setSelectionRange(from, to);
  if (!document.execCommand("insertText", false, text)) {
    ta.setRangeText(text, from, to, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  ta.setSelectionRange(s0, s1);
}
const MD_WRAP = { bold: "**", italic: "*", strike: "~~", code: "`" };
const MD_LINE = { task: "- [ ] ", ul: "- ", quote: "> ", h: "## " };
function mdFormat(ta, k) {
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sel = v.slice(a, b);
  if (MD_WRAP[k]) {
    const m = MD_WRAP[k];
    // already wrapped (inside or just outside the selection): unwrap
    if (sel.length >= 2 * m.length && sel.startsWith(m) && sel.endsWith(m)) return mdReplace(ta, a, b, sel.slice(m.length, -m.length), a, b - 2 * m.length);
    if (v.slice(a - m.length, a) === m && v.slice(b, b + m.length) === m && !(m === "*" && (v[a - 2] === "*" || v[b + 1] === "*"))) return mdReplace(ta, a - m.length, b + m.length, sel, a - m.length, b - m.length);
    if (k === "code" && sel.includes("\n")) return mdReplace(ta, a, b, "```\n" + sel + "\n```", a + 4, a + 4 + sel.length);
    return mdReplace(ta, a, b, m + sel + m, a + m.length, b + m.length);
  }
  if (k === "link") {
    if (/^(https?:\/\/|www\.)\S+$/.test(sel)) return mdReplace(ta, a, b, `[](${sel})`, a + 1, a + 1);
    const text = sel || "text";
    return mdReplace(ta, a, b, `[${text}](https://)`, a + text.length + 3, a + text.length + 11);
  }
  // line formats work on every line the selection touches
  const l0 = v.lastIndexOf("\n", a - 1) + 1;
  let l1 = v.indexOf("\n", b > a && v[b - 1] === "\n" ? b - 1 : b); if (l1 < 0) l1 = v.length;
  const lines = v.slice(l0, l1).split("\n");
  const LIST = /^(\s*)(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?|#{1,6}\s+)?/;
  const strip = s => s.replace(LIST, "$1");
  const has = s => k === "ol" ? /^\s*\d+[.)]\s+/.test(s) : k === "task" ? /^\s*[-*+]\s+\[[ xX]\]\s+/.test(s)
    : k === "ul" ? /^\s*[-*+]\s+(?!\[[ xX]\]\s)/.test(s) : k === "quote" ? /^\s*>/.test(s) : /^\s*#{1,6}\s+/.test(s);
  const filled = lines.filter(s => s.trim());
  const off = filled.length > 0 && filled.every(has);   // all have it: take it off
  let i = 0;
  const out = lines.map(s => {
    if (!s.trim() && lines.length > 1) return s;
    const ind = s.match(/^\s*/)[0], rest = strip(s).slice(ind.length);
    if (off) return ind + rest;
    return ind + (k === "ol" ? `${++i}. ` : MD_LINE[k]) + rest;
  }).join("\n");
  // one line and no selection: keep the cursor at the same place in the text
  if (a === b && lines.length === 1) {
    const pos = Math.max(l0, a + out.length - (l1 - l0));
    return mdReplace(ta, l0, l1, out, pos, pos);
  }
  return mdReplace(ta, l0, l1, out, l0, l0 + out.length);
}

// The links panel of a task or a template (n): tick links to add them, paste a
// new address or pick files. New ones are kept on board(); changed() runs
// after every change. Returns the function that redraws the list.
const linkPanelHtml = () => `
      <input type="search" id="nLinkFilter" placeholder="filter links…" style="display:none">
      <div class="link-pick" id="nLinks"></div>
      <div class="row"><input type="text" id="nNewUrl" placeholder="add a new link: https://… or a path" style="flex:1.4"><input type="text" id="nNewName" placeholder="name (optional)" style="flex:1"><button id="nAddUrl">Add & link</button>
        <button id="nAddFile" title="Choose local files to add to this board's Links and link here">${ICON.file} Files…</button><button id="nAddFolder" title="Choose a local folder">${ICON.folder}</button></div>
`;
function linkPanel(n, o, changed, board = () => boardOf(n)) {
  const allBms = () => ws.boards.filter(b => !asleep(b) || b.id === board()?.id).flatMap(b => (b.bookmarks || []).map(x => ({ x, b })));
  const linkFilter = $("#nLinkFilter", o);
  if (allBms().length > 8) linkFilter.style.display = "";
  const renderLinks = () => {
    const q = linkFilter.value.toLowerCase();
    const items = allBms().filter(({ x, b }) => !q || (x.title + " " + x.url + " " + folderPath(b, x.folderId).join(" ")).toLowerCase().includes(q));
    // the board it belongs to first
    const home = board()?.id;
    items.sort((a, b) => (a.b.id === home ? 0 : 1) - (b.b.id === home ? 0 : 1));
    let last = null, html = "";
    for (const { x, b } of items) {
      if (b !== last) { html += `<div class="grp">${esc(group(b.groupId)?.name || "")} › ${esc(b.name)}</div>`; last = b; }
      const fp = folderPath(b, x.folderId).join(" › ");
      html += `<label><input type="checkbox" data-bm="${x.id}" ${(n.links || []).includes(x.id) ? "checked" : ""}>${fav(x.url)}${esc(x.title)} <span class="u">${fp ? `${esc(fp)} · ` : ""}${esc(hostOf(x.url))}</span></label>`;
    }
    $("#nLinks", o).innerHTML = html || `<div class="none">${allBms().length ? "no match" : "No links yet — add one below, or with + in a board's Links."}</div>`;
  };
  renderLinks();
  linkFilter.oninput = renderLinks;
  $("#nLinks", o).onchange = e => {
    const id = e.target.dataset.bm; if (!id) return;
    n.links ||= [];
    n.links = e.target.checked ? [...n.links, id] : n.links.filter(x => x !== id);
    changed();
  };
  const addUrl = () => {
    const url = safeUrl($("#nNewUrl", o).value);
    if (!url) return;
    const b = board(); if (!b) return;
    // the same address already bookmarked (on any board): link that one
    const dup = findBookmarkByUrl(url, b);
    const name = $("#nNewName", o).value.trim();
    const x = dup ? dup.b : { id: uid(), url, title: name || (isLocal(url) ? baseName(url) : hostOf(url)) };
    if (!dup) { b.bookmarks ||= []; b.bookmarks.push(x); }
    n.links ||= [];
    if (!n.links.includes(x.id)) n.links.push(x.id);
    $("#nNewUrl", o).value = "";
    $("#nNewName", o).value = "";
    $("#nNewUrl", o).focus();
    renderLinks(); changed();
    if (dup) toast(`Already in Links (“${esc(x.title)}” in ${bmWhere(dup)}) — linked it.`);
  };
  $("#nAddUrl", o).onclick = addUrl;
  const addPicked = async kind => {
    const items = await pickPaths(kind, kind === "file");
    if (!items.length) return;
    const b = board(); if (!b) return;
    b.bookmarks ||= [];
    n.links ||= [];
    for (const it of items) {
      // reuse a bookmark for the same path (this board's first, then any board's)
      let x = findBookmarkByUrl(it.url, b)?.b;
      if (!x) { x = { id: uid(), url: it.url, title: it.title }; b.bookmarks.push(x); }
      if (!n.links.includes(x.id)) n.links.push(x.id);
    }
    renderLinks(); changed();
  };
  $("#nAddFile", o).onclick = () => addPicked("file");
  $("#nAddFolder", o).onclick = () => addPicked("folder");
  $("#nNewUrl", o).onkeydown = e => { if (e.key === "Enter") addUrl(); };
  $("#nNewName", o).onkeydown = e => { if (e.key === "Enter") addUrl(); };
  return renderLinks;
}

function openNote(n, { panel = null, fresh = false } = {}) {
  if (!n) return;
  n.body ||= "";
  const sectionOptions = () => {
    const b = boardOf(n);
    return `<option value="">— none (top of the board)</option>` + (b?.sections || []).map(s => `<option value="${s.id}" ${s.id === n.sectionId ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  };
  // laid out like the read-only view; the less-used controls open in a panel under the chips
  const o = modal(`
    <button class="check" id="nDone"></button>
    <button class="ne-where" data-open="where" title="Move to another board or section"></button>
    <div class="ne-panel" data-panel="where" hidden><div class="row">
      <label class="f" style="flex:1.3">Board<select id="nBoard">${boardOptions(n.boardId, { allowAsleep: false })}</select></label>
      <label class="f" style="flex:1">Section<select id="nSection">${sectionOptions()}</select></label>
    </div></div>
    <div class="ne-tpl" id="nTpl" hidden></div>
    <div class="md-bar" id="nMdBar">${MD_BAR.map(x => x ? `<button type="button" data-md="${x.k}" title="${x.t}">${x.i}</button>` : `<span class="sep"></span>`).join("")}</div>
    <textarea class="ne-src" id="nSrc" placeholder="# Title" spellcheck="true"></textarea>
    <div class="ne-preview ${settings.previewClosed ? "closed" : ""}" id="nPreview">
      <button class="ne-preview-head" id="nPreviewHead" title="Show or hide the preview"><span class="arrow">${ICON.chevron}</span>Preview</button>
      <div class="ne-view md" id="nView"></div>
    </div>
    <div class="ne-kept" id="nKept"></div>
    <div class="nv-meta ne-meta" id="nMeta"></div>
    <div class="ne-panel" data-panel="tags" hidden><div class="tag-pick" id="nTags"></div></div>
    <div class="ne-panel" data-panel="waiting" hidden>
      <label class="f">Waiting for<input type="text" id="nWaiting" placeholder="a person, a reply, a delivery…" value="${esc(n.waitingFor || "")}"></label>
    </div>
    <div class="ne-panel" data-panel="due" hidden>
      <div class="due-row"><input type="text" id="nDue" placeholder="no due" value="${esc(n.due?.text || "")}" title="Type it the way you'd say it: “3 days”, “next week”, “before the 15th”, “friday”"><span class="due-preview" id="nDuePrev"></span></div>
      <div class="due-chips">${DUE_CHIPS.map(c => `<button data-due="${c}">${c}</button>`).join("")}<button data-due="before ">before day…</button><button data-due-cal class="due-cal-btn">${ICON.calendar} pick a day…</button><button data-due="">clear</button></div>
    </div>
    <div class="ne-panel" data-panel="deadline" hidden>
      <div class="due-row"><input type="text" id="nDl" placeholder="no deadline" value="${esc(n.deadline?.text || "")}" title="The day it must be done by. Type it the way you'd say it: “friday”, “by the 20th”, “15/1”"><span class="due-preview" id="nDlPrev"></span></div>
      <div class="due-chips dl-chips">${DUE_CHIPS.map(c => `<button data-dl="${c}">${c}</button>`).join("")}<button data-dl-cal class="due-cal-btn">${ICON.calendar} pick a day…</button><button data-dl="">clear</button></div>
    </div>
    <div class="ne-panel" data-panel="repeat" hidden>
      <div class="due-row"><input type="text" id="nRep" placeholder="doesn't repeat" value="${esc(n.repeat?.text || "")}" title="Type it the way you'd say it: “every monday”, “every 2 weeks”, “every month on the 15th”, “3 days after done”"><span class="due-preview" id="nRepPrev"></span></div>
      <div class="due-chips rep-chips">${REPEAT_CHIPS.map(c => `<button data-rep="${c}">${c}</button>`).join("")}<button data-rep="1 week after done" title="Counted from the day you finish it, not from its due">1 week after done</button><button data-rep="">clear</button></div>
      <div class="rep-foot"><span class="hint">When you mark it done, it goes to the archive and a new one takes its place with the next due.</span>
        <button id="nSkip" title="Move on to the next one without marking this done">Skip this round</button></div>
    </div>
    <div class="ne-panel" data-panel="links" hidden>
      ${linkPanelHtml()}
    </div>
    <div class="ne-panel" data-panel="contacts" hidden>
      ${contactPanelHtml()}
    </div>
    <div class="ne-panel" data-panel="notes" hidden>
      ${infoPanelHtml()}
    </div>
    <div class="ne-panel" data-panel="deps" hidden>
      <input type="search" id="nDepFilter" placeholder="find the task this one waits on…">
      <div class="link-pick dep-pick" id="nDepPick"></div>
    </div>
    <div class="section-f" id="nLinkSec"><span class="lbl">Links</span><div class="nv-links" id="nLinkChips"></div></div>
    <div class="section-f" id="nCtSec"><span class="lbl ct-lbl">Contacts<button class="ghost ct-mail" id="nCtMail" title="Email everyone on this task">${ICON.mail} Email all…</button></span><div class="nv-links" id="nCtChips"></div></div>
    <div class="section-f" id="nNtSec"><span class="lbl">Notes</span><div class="nv-links" id="nNtChips"></div></div>
    <div class="section-f" id="nDepSec"><span class="lbl">Depends on</span><div class="nv-links" id="nDepChips"></div></div>
    <div class="section-f" id="nBlockSec"><span class="lbl">Needed by</span><div class="nv-links" id="nBlockChips"></div></div>
    <div class="foot">
      <span class="hint">created ${ago(n.created)}${n.updated && n.updated !== n.created ? ` · edited ${ago(n.updated)}` : ""}</span>
      <div class="spacer"></div><button class="danger" id="nDelete">Delete</button><button class="primary" id="nClose">Close</button></div>`, "note-view note-edit");

  // one panel open at a time; the chip that opened it stays lit
  let open = null;
  const showPanel = name => {
    open = open === name ? null : name;
    $$(".ne-panel", o).forEach(p => { p.hidden = p.dataset.panel !== open; });
    $$("[data-open]", o).forEach(b => b.classList.toggle("on", b.dataset.open === open));
    if (open) $(`.ne-panel[data-panel="${open}"]`, o).querySelector("input:not([style*='none']), select")?.focus();
  };
  o.addEventListener("click", e => {
    // the cross on a tag in the header takes the tag off
    const x = e.target.closest("[data-untag]");
    if (x && o.contains(x)) {
      e.preventDefault(); e.stopPropagation();
      n.tags = (n.tags || []).filter(t => t !== x.dataset.untag);
      touch(); renderTags(); renderMeta();
      return;
    }
    const b = e.target.closest("[data-open]");
    if (b && o.contains(b)) { e.preventDefault(); showPanel(b.dataset.open); }
  });
  // Esc closes an open panel first, then the note
  o.addEventListener("keydown", e => {
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); showPanel(open); }
  });

  const renderWhere = () => {
    const b = boardOf(n), sec = section(b, n.sectionId);
    $(".ne-where", o).innerHTML = `<span class="dot" style="background:${b?.color || "var(--faint)"}"></span>${esc(b?.name || "")} › ${esc(sec ? sec.name : "General")}${inArchive(n) ? ` · <span class="ne-arch">${ICON.archive} archived</span>` : ""}${ICON.chevron}`;
  };
  const renderMeta = () => {
    let due = "";
    if (n.due?.target) {
      const s = Due.status(n.due.target);
      due = `<button class="due ${s.cls} ne-chip" data-open="due" title="${esc(Due.describe(n.due))}">${ICON.clock}${esc(s.label)}</button>`;
    }
    const dl = n.deadline?.target ? dlChip(n, "button", ` data-open="deadline"`) : "";
    const rep = n.repeat ? `<button class="rep ne-chip" data-open="repeat" title="Repeats ${esc(n.repeat.text)}">${ICON.repeat}${esc(n.repeat.text)}</button>` : "";
    $("#nMeta", o).innerHTML = dl + due + rep
      + (n.tags || []).map(t => `<button class="pill ne-chip" data-open="${t === WAITING ? "waiting" : "tags"}" style="--tc:${tagInfo(t).color}"${tagTitle(n, t)}>${tagLabel(n, t)}${t === WAITING && !n.waitingFor ? ` <span class="wf">· for what?</span>` : ""}${tagX(t)}</button>`).join("")
      + `<button class="ne-add" data-open="tags">${ICON.plusSm} tag</button>`
      + (due ? "" : `<button class="ne-add" data-open="due">${ICON.plusSm} due</button>`)
      + (dl ? "" : `<button class="ne-add" data-open="deadline">${ICON.plusSm} deadline</button>`)
      + (rep ? "" : `<button class="ne-add" data-open="repeat">${ICON.plusSm} repeat</button>`)
      + `<button class="ne-add" data-open="links">${ICON.plusSm} link</button>`
      + `<button class="ne-add" data-open="contacts">${ICON.plusSm} contact</button>`
      + `<button class="ne-add" data-open="notes">${ICON.plusSm} note</button>`
      + `<button class="ne-add" data-open="deps">${ICON.plusSm} depends on</button>`;
    $$("[data-open]", $("#nMeta", o)).forEach(b => b.classList.toggle("on", b.dataset.open === open));
  };
  const renderLinkChips = () => {
    const html = linkChips(n);
    $("#nLinkChips", o).innerHTML = html;
    $("#nLinkSec", o).hidden = !html;
  };
  const renderDone = () => {
    $("#nDone", o).innerHTML = ICON.check;
    $("#nDone", o).title = isDone(n) ? "not done" : "mark done";
    $(".modal", o).classList.toggle("is-done", isDone(n));
    $("#nView", o).classList.toggle("is-done", isDone(n));
  };
  $("#nDone", o).onclick = () => { toggleDone(n); renderDone(); renderMeta(); renderTags(); renderWhere(); };
  let refreshContacts = null;
  o._refresh = () => { renderMeta(); renderLinkChips(); renderLinks(); renderDeps(); refreshContacts?.(); };
  renderWhere(); renderMeta(); renderLinkChips(); renderDone();

  const touch = () => { n.updated = nowSec(); save(); };

  // the text: one Markdown source whose first line is the "# title", with
  // the rendered note under it in a preview that folds away
  const view = $("#nView", o), src = $("#nSrc", o);
  const renderView = () => {
    view.innerHTML = `<h1 class="nv-title">${esc(n.title || "(untitled)")}</h1>${MD.render(n.body, { tasks: true })}`;
  };
  // the source grows with its text, up to the height the panel allows
  const fit = () => { src.style.height = "auto"; src.style.height = `${src.scrollHeight + 2}px`; };
  src.value = noteSource(n);
  requestAnimationFrame(fit);
  renderView();
  readView(o, { reading: !fresh && !panel, onEdit: () => { fit(); if (!panel) src.focus(); }, ai: !fresh && { kind: "task", id: n.id, label: () => n.title } });
  if (fresh) { src.focus(); src.setSelectionRange(src.value.length, src.value.length); }
  src.oninput = () => { Object.assign(n, parseSource(src.value)); if (n.repeat) keepRound(n); fit(); renderView(); renderTpl(); touch(); };
  // a new task with no text yet can start from a template
  const tpl = $("#nTpl", o);
  const renderTpl = () => { tpl.hidden = !fresh || !ws.templates.length || !!n.body.trim(); };
  tpl.innerHTML = `<span class="lbl">From template</span>${ws.templates.map(t => `<button data-tpl="${t.id}">${esc(t.title)}</button>`).join("")}`;
  renderTpl();
  tpl.addEventListener("mousedown", e => e.preventDefault());   // the text keeps the focus
  tpl.addEventListener("click", e => {
    const t = ws.templates.find(x => x.id === e.target.closest("[data-tpl]")?.dataset.tpl); if (!t) return;
    applyTemplate(n, t);
    src.value = noteSource(n);
    fit(); renderView(); renderTpl(); renderTags(); touch(); o._refresh();
    // the title is the part to change: "# " and then the title, selected
    const at = src.value.indexOf(n.title);
    src.focus(); src.setSelectionRange(at, at + n.title.length);
  });
  // the bar over the text: buttons that add Markdown, without taking the focus
  const bar = $("#nMdBar", o);
  bar.addEventListener("mousedown", e => e.preventDefault());
  bar.addEventListener("click", e => { const k = e.target.closest("[data-md]")?.dataset.md; if (k) { src.focus(); mdFormat(src, k); } });
  src.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const k = { b: "bold", i: "italic" }[e.key.toLowerCase()];
    if (k) { e.preventDefault(); mdFormat(src, k); }
  });
  $("#nPreviewHead", o).onclick = () => {
    settings.previewClosed = !settings.previewClosed;
    $("#nPreview", o).classList.toggle("closed", settings.previewClosed);
    saveSettings();
  };
  // the ticked subtasks kept apart, folded under the preview
  const kept = $("#nKept", o);
  const renderKept = () => {
    const k = (n.doneTicks || []).length, open = doneOpen.has(n.id);
    kept.hidden = !k;
    kept.innerHTML = k ? `<button class="done-fold ${open ? "open" : ""}" data-done-fold="${n.id}" title="${open ? "Hide" : "Show"} the ticked subtasks">${ICON.check}${k} done<span class="arrow">${ICON.chevron}</span></button>${open ? keptList(n, { del: true }) : ""}` : "";
  };
  renderKept();
  const resync = () => {
    const at = Math.min(src.selectionStart, src.value.length);
    src.value = noteSource(n);
    src.setSelectionRange(at, at); fit();
    touch(); renderView(); renderKept();
  };
  view.addEventListener("click", e => {
    const box = e.target.closest("input.md-task"); if (!box) return;
    e.preventDefault();
    tickBox(n, +box.dataset.line);
    resync();
  });
  kept.addEventListener("click", e => {
    const fold = e.target.closest("[data-done-fold]"), box = e.target.closest("[data-untick]"), del = e.target.closest("[data-drop-tick]");
    if (!fold && !box && !del) return;
    e.preventDefault(); e.stopPropagation();
    if (fold) { doneOpen.has(n.id) ? doneOpen.delete(n.id) : doneOpen.add(n.id); renderKept(); return; }
    if (box) untickKept(n, +box.dataset.untick);
    else dropKept(n, +del.dataset.dropTick);
    resync();
  }, true);
  $("#nBoard", o).onchange = e => {
    n.boardId = e.target.value;
    n.sectionId = null;
    placeAtEnd(n);
    $("#nSection", o).innerHTML = sectionOptions();
    renderWhere(); touch();
  };
  $("#nSection", o).onchange = e => { n.sectionId = e.target.value || null; placeAtEnd(n); renderWhere(); touch(); };

  // tags
  const renderTags = () => {
    $("#nTags", o).innerHTML = ws.tags.map(t => `<button class="pill ${(n.tags || []).includes(t.name) ? "on" : ""}" data-tag="${esc(t.name)}" style="--tc:${t.color}">${esc(t.name)}${(n.tags || []).includes(t.name) ? tagX() : ""}</button>`).join("")
      + `<input type="text" id="nNewTag" placeholder="+ new tag">`;
  };
  renderTags();
  $("#nTags", o).addEventListener("click", e => {
    const t = e.target.closest("[data-tag]")?.dataset.tag; if (!t) return;
    n.tags ||= [];
    if (n.tags.includes(t)) n.tags = n.tags.filter(x => x !== t);
    else if (t === "done") markDone(n);
    else n.tags = [...n.tags, t];
    touch(); renderTags(); renderMeta();
    // just tagged waiting: ask what for
    if (t === WAITING && n.tags.includes(WAITING)) showPanel("waiting");
  });
  $("#nWaiting", o).oninput = e => {
    const v = e.target.value.trim();
    if (v) n.waitingFor = v; else delete n.waitingFor;
    touch(); renderMeta();
  };
  $("#nWaiting", o).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); showPanel("waiting"); } };
  $("#nTags", o).addEventListener("keydown", e => {
    if (e.target.id !== "nNewTag" || e.key !== "Enter") return;
    e.preventDefault();
    const t = e.target.value.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
    if (!t) return;
    ensureTags([t]);
    n.tags ||= [];
    if (!n.tags.includes(t)) n.tags.push(t);
    touch(); renderTags(); renderMeta();
    $("#nNewTag", o).focus();
  });

  // due
  const dueIn = $("#nDue", o), prev = $("#nDuePrev", o);
  const showDue = () => {
    const d = Due.parse(dueIn.value);
    if (d === "") { prev.textContent = "no due"; prev.className = "due-preview"; return d; }
    if (!d) { prev.textContent = "don't understand that one yet — try “5 days”, “next week”, “before 20”"; prev.className = "due-preview bad"; return d; }
    const s = Due.status(d.target);
    prev.innerHTML = `→ <span class="due ${s.cls}">${ICON.clock}${esc(s.label)}</span>`;
    prev.className = "due-preview";
    return d;
  };
  const applyDue = () => {
    const d = showDue();
    if (d === "") { n.due = null; touch(); renderMeta(); }
    else if (d && (!n.due || n.due.text !== d.text || n.due.target !== d.target)) { n.due = { ...d, set: Due.todayIso() }; touch(); renderMeta(); }
  };
  if (n.due?.target) {
    const s = Due.status(n.due.target);
    prev.innerHTML = `→ <span class="due ${s.cls}" title="${esc(Due.describe(n.due))}">${ICON.clock}${esc(s.label)}</span>`;
  } else prev.textContent = "no due";
  // only re-resolve when the words change: "next week" set last week keeps its day
  dueIn.oninput = applyDue;
  $(".due-chips", o).onclick = e => {
    const calBtn = e.target.closest("[data-due-cal]");
    if (calBtn) {
      calPopup(calBtn, n.due?.target, day => { dueIn.value = Due.pick(day).text; applyDue(); });
      return;
    }
    const v = e.target.closest("[data-due]")?.dataset.due;
    if (v === undefined) return;
    dueIn.value = v;
    if (v === "before ") { dueIn.focus(); showDue(); prev.textContent = "type a day of the month, e.g. before 15"; return; }
    applyDue();
  };

  // repeat: words into a rule, kept on n.repeat. Picking one can move the due
  // to a day it falls on; dayWas is the due (or deadline) to go back to
  const repIn = $("#nRep", o), repPrev = $("#nRepPrev", o);
  let dayWas;
  $("#nSkip", o).onclick = () => { o._close(); skipRound(n); };
  const showRep = () => {
    $("#nSkip", o).hidden = !n.repeat || isDone(n);
    const r = Repeat.parse(repIn.value);
    repPrev.className = `due-preview${r === null ? " bad" : ""}`;
    if (r === "") repPrev.textContent = "doesn't repeat";
    else if (!r) repPrev.textContent = "don't understand that one yet — try “every monday”, “every 2 weeks”, “every month on the 15th”";
    else {
      const key = repeatDay(n), day = n[key]?.target, nx = Repeat.next(r, day, Due.todayIso()).target;
      repPrev.innerHTML = `→ ${esc(r.text)} · ${day ? `${key} ${esc(Due.pick(day).text)}, ` : ""}then ${esc(Due.pick(nx).text)}${r.after ? " if done today" : ""}`;
    }
    return r;
  };
  const applyRep = () => {
    const r = Repeat.parse(repIn.value);
    if (r !== null && (r ? r.text : "") !== (n.repeat?.text || "")) {
      const { due, deadline } = n;
      setRepeat(n, r || null, dayWas);
      if (n.due !== due) { dueIn.value = n.due?.text || ""; showDue(); }
      if (n.deadline !== deadline) { dlIn.value = n.deadline?.text || ""; showDl(); }
      touch(); renderMeta();
    }
    showRep();
  };
  const startRep = () => { dayWas = n[repeatDay(n)] || null; showRep(); };
  startRep();
  repIn.onfocus = startRep;
  repIn.oninput = applyRep;
  $(".rep-chips", o).onclick = e => {
    const v = e.target.closest("[data-rep]")?.dataset.rep;
    if (v === undefined) return;
    repIn.value = v; applyRep();
  };

  // deadline: the same words as a due, kept on n.deadline
  const dlIn = $("#nDl", o), dlPrev = $("#nDlPrev", o);
  const showDl = () => {
    const d = Due.parse(dlIn.value);
    if (d === "") { dlPrev.textContent = "no deadline"; dlPrev.className = "due-preview"; return d; }
    if (!d) { dlPrev.textContent = "don't understand that one yet — try “friday”, “by the 20th”, “15/1”"; dlPrev.className = "due-preview bad"; return d; }
    const s = Due.deadline(d.target);
    dlPrev.innerHTML = `→ <span class="dl ${s.cls}" title="${esc(Due.describe(d))}">${ICON.flag}${esc(s.label)}</span>`;
    dlPrev.className = "due-preview";
    return d;
  };
  const applyDl = () => {
    const d = showDl();
    if (d === "") { if (n.deadline) { n.deadline = null; touch(); renderMeta(); } }
    else if (d && (!n.deadline || n.deadline.text !== d.text || n.deadline.target !== d.target)) { n.deadline = { ...d, set: Due.todayIso() }; touch(); renderMeta(); }
  };
  showDl();
  dlIn.oninput = applyDl;
  $(".dl-chips", o).onclick = e => {
    const calBtn = e.target.closest("[data-dl-cal]");
    if (calBtn) { calPopup(calBtn, n.deadline?.target, day => { dlIn.value = Due.pick(day).text; applyDl(); }, undefined, "Deadline on"); return; }
    const v = e.target.closest("[data-dl]")?.dataset.dl;
    if (v === undefined) return;
    dlIn.value = v;
    applyDl();
  };

  // links
  const renderLinks = linkPanel(n, o, () => { touch(); renderLinkChips(); });

  // contacts and lists
  refreshContacts = contactPanel(n, o, touch);

  // notes attached to it
  infoPanel(n, o, touch, fresh);

  // dependencies
  const depChip = (d, removable) => {
    const db = boardOf(d);
    return `<span class="dchip ${isDone(d) ? "done" : ""}"><button class="dgo" data-goto="${d.id}" title="Open “${esc(d.title || "(untitled)")}”${db ? ` in ${esc(db.name)}` : ""}">`
      + `<span class="dot" style="background:${db?.color || "var(--faint)"}"></span><span class="dt">${esc(d.title || "(untitled)")}</span>${isDone(d) ? ICON.check : ""}</button>`
      + (removable ? `<button class="dx" data-undep="${d.id}" title="Doesn't depend on this">${ICON.x}</button>` : "") + `</span>`;
  };
  const renderDeps = () => {
    const ds = depsOf(n), bs = dependentsOf(n);
    $("#nDepChips", o).innerHTML = ds.map(d => depChip(d, true)).join("");
    $("#nBlockChips", o).innerHTML = bs.map(d => depChip(d, false)).join("");
    $("#nDepSec", o).hidden = !ds.length;
    $("#nBlockSec", o).hidden = !bs.length;
  };
  const depFilter = $("#nDepFilter", o);
  const renderDepPick = () => {
    const q = depFilter.value.toLowerCase().split(/\s+/).filter(Boolean);
    const mine = new Set(n.deps || []);
    const items = ws.notes.filter(x => x !== n && (mine.has(x.id) || !asleep(boardOf(x))))
      .filter(x => !q.length || q.every(w => `${x.title} ${x.body} ${boardOf(x)?.name || ""}`.toLowerCase().includes(w)))
      // chosen first, then this board's, then open before done
      .map((x, i) => ({ x, k: (mine.has(x.id) ? 0 : 4) + (x.boardId === n.boardId ? 0 : 2) + (isDone(x) ? 1 : 0), i }))
      .sort((a, b) => a.k - b.k || a.i - b.i).slice(0, 150);
    $("#nDepPick", o).innerHTML = items.map(({ x }) => {
      const xb = boardOf(x), xs = section(xb, x.sectionId);
      const loop = !mine.has(x.id) && waitsOn(x, n);
      return `<label class="${loop ? "dis" : ""} ${isDone(x) ? "is-done" : ""}" ${loop ? `title="“${esc(x.title || "(untitled)")}” already waits on this task"` : ""}>`
        + `<input type="checkbox" data-dep="${x.id}" ${mine.has(x.id) ? "checked" : ""} ${loop ? "disabled" : ""}>`
        + `<span class="dot" style="background:${xb?.color || "var(--faint)"}"></span><span class="dt">${esc(x.title || "(untitled)")}</span>`
        + ` <span class="u">${esc(xb?.name || "")}${xs ? ` › ${esc(xs.name)}` : ""}${loop ? " · would make a loop" : ""}</span></label>`;
    }).join("") || `<div class="none">${ws.notes.length > 1 ? "no match" : "No other tasks yet."}</div>`;
  };
  renderDeps(); renderDepPick();
  depFilter.oninput = renderDepPick;
  $("#nDepPick", o).onchange = e => {
    const id = e.target.dataset.dep; if (!id) return;
    n.deps ||= [];
    n.deps = e.target.checked ? [...n.deps.filter(x => x !== id), id] : n.deps.filter(x => x !== id);
    if (!n.deps.length) delete n.deps;
    touch(); renderDeps();
  };
  o.addEventListener("click", e => {
    const go = e.target.closest("[data-goto]"), un = e.target.closest("[data-undep]");
    if (un) {
      n.deps = (n.deps || []).filter(x => x !== un.dataset.undep);
      if (!n.deps.length) delete n.deps;
      touch(); renderDeps(); renderDepPick();
    } else if (go) { render(); openNote(note(go.dataset.goto)); }
  });

  // a new task still counts as empty with only the tags or due it was made with
  const preset = fresh ? JSON.stringify([n.tags || [], n.due || null, n.deadline || null]) : null;
  const isEmpty = () => !n.title.trim() && !(n.body || "").trim() && !(n.links || []).length && !(n.deps || []).length && !infosOf(n).length
    && !n.repeat && JSON.stringify([n.tags || [], n.due || null, n.deadline || null]) === (preset ?? "[[],null,null]");
  o._close = () => {
    closeModal();
    if (takeTicks(n)) { n.updated = nowSec(); save(); }
    if (fresh && isEmpty() && ws.notes.includes(n)) { ws.notes = ws.notes.filter(x => x !== n); save(); }
    render();
  };
  $("#nClose", o).onclick = o._close;
  $("#nDelete", o).onclick = () => { closeModal(); deleteNote(n); };
  if (panel) showPanel(panel);
}

function deleteNote(n) {
  const snapshot = JSON.stringify(ws);
  ws.notes = ws.notes.filter(x => x !== n);
  save(); render();
  offerUndo(`Deleted “${esc(n.title || "task")}”.`, snapshot);
}

// right-click a note on any view: the common changes without opening it.
// Tags stay open so several can be toggled; the rest close the menu.
// "pick a day…": the calendar as a pop-up by `anchor`, opening on the month of
// `picked` (the current due day, if any); onDay gets the day clicked
function calPopup(anchor, picked, onDay, month = (picked || Due.todayIso()).slice(0, 7), label = "Due on") {
  popMenu(anchor, `<div class="menu-label">${label}</div>${calHtml(month, picked)}`, d => {
    if (d.calMonth) calPopup(anchor, picked, onDay, d.calMonth, label);
    else if (d.calDay) onDay(d.calDay);
  });
}
// the ⋯ on a task (card, row, table, graph): the same menu as a right-click
const noteMoreBtn = `<button class="ghost icon note-more" title="Task menu" draggable="false">${ICON.more}</button>`;
document.addEventListener("click", e => {
  const btn = e.target.closest?.(".note-more"); if (!btn) return;
  const n = note(btn.closest("[data-note]")?.dataset.note); if (!n) return;
  e.preventDefault(); e.stopPropagation();
  const r = btn.getBoundingClientRect();
  noteMenu(n, r.left, r.bottom);
}, true);
// the cross a tag shows on hover to take it off; with a name it is its own
// target (the note header), without one it only marks the pill's own toggle
const tagX = t => `<span class="tag-x"${t === undefined ? "" : ` data-untag="${esc(t)}"`} title="Remove tag">${ICON.x}</span>`;
function noteMenu(n, x, y) {
  const at = { getBoundingClientRect: () => ({ left: x, bottom: y }) };
  const b = boardOf(n), secs = b?.sections || [];
  const tags = ws.tags.filter(t => t.name !== "done");
  const due = n.due?.target ? (() => { const s = Due.status(n.due.target); return `<span class="due ${s.cls}">${ICON.clock}${esc(s.label)}</span>`; })() : "";
  popMenu(at, `
    <button data-m="open">${ICON.edit} Open</button>
    ${aiMenuItem()}
    <button data-m="done">${ICON.check} ${isDone(n) ? "Mark not done" : "Mark done"}</button>
    ${n.repeat && !isDone(n) ? `<button data-m="skip" title="Move on to the next one without marking this done">${ICON.repeat} Skip this round<span class="menu-x">next ${esc(Due.pick(skipTo(n)).text)}</span></button>` : ""}
    <button data-m="deps">${ICON.dep} Depends on…</button>
    <button data-m="links">${ICON.link} Add link or file…</button>
    <button data-m="contacts">${ICON.users} Add contact or list…</button>
    <button data-m="notes">${ICON.note} Add note…</button>
    ${taskEmails(n).length ? `<button data-m="email">${ICON.mail} Email contacts…</button>` : ""}
    <button data-m="archive">${ICON.archive} ${inArchive(n) ? "Restore from archive" : "Archive"}</button>
    <button data-m="template" title="Start new tasks with this one's text, subtasks, tags, links and contacts">${ICON.copy} Save as template</button>
    <button data-m="toinfo" title="Move it to the Notes view: its text, tags, links and contacts, without due, deadline or done">${ICON.note} Turn into a note</button>
    ${profileMenuItem()}
    <hr><div class="menu-label">Due ${due}</div>
    <div class="menu-chips">${DUE_CHIPS.map(c => `<button data-due="${c}">${c}</button>`).join("")}<button data-cal-open="">${ICON.calendar} pick a day…</button>${n.due ? `<button data-due="">clear</button>` : ""}</div>
    <div class="menu-label">Deadline ${n.deadline?.target ? dlChip(n) : ""}</div>
    <div class="menu-chips">${DUE_CHIPS.map(c => `<button data-dl="${c}">${c}</button>`).join("")}<button data-dl-cal="">${ICON.calendar} pick a day…</button>${n.deadline ? `<button data-dl="">clear</button>` : ""}</div>
    <div class="menu-label">Repeat ${n.repeat ? `<span class="rep">${ICON.repeat}${esc(n.repeat.text)}</span>` : ""}</div>
    <div class="menu-chips">${REPEAT_CHIPS.map(c => `<button data-rep="${c}">${c}</button>`).join("")}<button data-rep-more="">other…</button>${n.repeat ? `<button data-rep="">clear</button>` : ""}</div>
    ${tags.length ? `<hr><div class="menu-label">Tags</div>
    <div class="menu-chips tag-pick">${tags.map(t => `<button class="pill ${(n.tags || []).includes(t.name) ? "on" : ""}" data-tag="${esc(t.name)}" style="--tc:${t.color}">${esc(t.name)}</button>`).join("")}</div>` : ""}
    ${secs.length ? `<hr><div class="menu-label">Move to section</div>
    ${[{ id: "", name: "General" }, ...secs].filter(s => s.id !== (n.sectionId || "")).map(s => `<button data-sec="${s.id || "-"}">${ICON.chevron} ${esc(s.name)}</button>`).join("")}` : ""}
    <hr><button data-m="delete" class="danger">${ICON.x} Delete</button>`, d => {
    const touch = () => { n.updated = nowSec(); save(); render(); };
    if (d.tag !== undefined) {
      n.tags ||= [];
      n.tags = n.tags.includes(d.tag) ? n.tags.filter(t => t !== d.tag) : [...n.tags, d.tag];
      touch();
      // just tagged waiting: open the note to ask what for
      if (d.tag === WAITING && n.tags.includes(WAITING)) { closeMenu(); openNote(n, { panel: "waiting" }); return; }
      noteMenu(n, x, y); return;
    }
    if (d.calOpen !== undefined) {
      calPopup(at, n.due?.target, day => { n.due = { ...Due.pick(day), set: Due.todayIso() }; touch(); });
      return;
    }
    if (d.repMore !== undefined) { openNote(n, { panel: "repeat" }); return; }
    if (d.rep !== undefined) { setRepeat(n, Repeat.parse(d.rep) || null); touch(); return; }
    if (d.dlCal !== undefined) {
      calPopup(at, n.deadline?.target, day => { n.deadline = { ...Due.pick(day), set: Due.todayIso() }; touch(); }, undefined, "Deadline on");
      return;
    }
    if (d.dl !== undefined) {
      if (d.dl === "") n.deadline = null;
      else { const p = Due.parse(d.dl); if (p) n.deadline = { ...p, set: Due.todayIso() }; }
      touch(); return;
    }
    if (d.due !== undefined) {
      if (d.due === "") n.due = null;
      else { const p = Due.parse(d.due); if (p) n.due = { ...p, set: Due.todayIso() }; }
      touch(); return;
    }
    if (d.sec) { n.sectionId = d.sec === "-" ? null : d.sec; placeAtEnd(n); touch(); return; }
    switch (d.m) {
      case "open": openNote(n); break;
      case "ai": askAI("task", n.id, n.title); break;
      case "deps": openNote(n, { panel: "deps" }); break;
      // the task's Links panel: pick a board link, paste a new one or add files
      case "links": openNote(n, { panel: "links" }); break;
      case "notes": openNote(n, { panel: "notes" }); break;
      case "toinfo": taskToInfo(n); break;
      case "profile": toProfile("task", n.id, n.title || "task", b?.name); break;
      case "archive": {
        const snapshot = JSON.stringify(ws), was = inArchive(n);
        setArchived(n, !was); save(); render();
        offerUndo(was ? `Restored “${esc(n.title || "task")}” to ${esc(sectionName(n))}.` : `Archived “${esc(n.title || "task")}”.`, snapshot);
        break;
      }
      case "done": toggleDone(n); break;
      case "skip": skipRound(n); break;
      case "template": saveTemplate(n); break;
      case "delete": deleteNote(n); break;
      case "email": taskEmailMenu(n, at); break;
      case "contacts": contactPickMenu(n, at); break;
    }
  });
}
document.addEventListener("contextmenu", e => {
  const el = e.target.closest?.("#main .card[data-note], #main .crow[data-note], #main tr.row[data-note]");
  if (!el || e.target.closest("a, input, textarea")) return;
  const n = note(el.dataset.note); if (!n) return;
  e.preventDefault();
  noteMenu(n, e.clientX, e.clientY);
});

function ago(sec) {
  if (!sec) return "";
  const d = Math.floor((Date.now() / 1000 - sec) / 86400);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  if (d < 365) return `${Math.round(d / 30.4)} months ago`;
  return `${Math.round(d / 365)} years ago`;
}

// ---------- table ----------

const COLS = [
  { key: "done", label: "", w: "68px" },
  { key: "title", label: "Task" },
  { key: "section", label: "Section" },
  { key: "board", label: "Board" },
  { key: "tags", label: "Tags" },
  { key: "due", label: "Due" },
  { key: "deadline", label: "Deadline" },
  { key: "links", label: "Links" },
  { key: "updated", label: "Edited" },
  { key: "created", label: "Created" },
];

function sortValue(n, key) {
  switch (key) {
    case "done": return isDone(n) ? 1 : 0;
    case "title": return (n.title || "").toLowerCase();
    case "section": {
      // by section name first, so "Formações" of every board sit together; then board order
      const b = boardOf(n);
      const name = sectionKey(sectionName(n));
      const pos = ws.groups.indexOf(group(b?.groupId)) * 1e6 + ws.boards.indexOf(b) * 1e3;
      return `${name === "general" ? "\uffff" : name}|${String(pos).padStart(12, "0")}`;
    }
    case "board": {
      // group order, then board order, then section order
      const b = boardOf(n);
      return ws.groups.indexOf(group(b?.groupId)) * 1e6 + ws.boards.indexOf(b) * 1e3 + ((b?.sections || []).findIndex(s => s.id === n.sectionId) + 1);
    }
    case "tags": return (n.tags || []).slice().sort().join(" ") || "￿";
    case "due": return n.due?.target || null;
    case "deadline": return n.deadline?.target || null;
    case "links": return (n.links || []).length;
    case "updated": return n.updated || 0;
    case "created": return n.created || 0;
  }
}

function renderTable(main) {
  const { key, dir } = ui.sort;
  const rows = ws.notes.filter(matches).map((n, i) => ({ n, i, v: sortValue(n, key) }));
  rows.sort((a, b) => {
    // notes without a due (or deadline) always go last, whichever way you sort
    if (a.v === null && b.v !== null) return 1;
    if (b.v === null && a.v !== null) return -1;
    if (a.v < b.v) return -dir;
    if (a.v > b.v) return dir;
    return a.i - b.i;
  });
  main.innerHTML = `<div class="table-wrap"><table class="notes-table">
    <thead><tr>${COLS.map(c => `<th data-sort="${c.key}" ${c.w ? `style="width:${c.w}"` : ""}>${c.label} <span class="arr">${key === c.key ? (dir > 0 ? "▲" : "▼") : ""}</span></th>`).join("")}</tr></thead>
    <tbody>${rows.map(({ n }) => {
      const b = boardOf(n), g = group(b?.groupId), s = section(b, n.sectionId);
      return `<tr class="row ${isDone(n) ? "is-done" : ""}" data-note="${n.id}">
        <td class="rowbtns"><button class="check" data-act="done" title="${isDone(n) ? "not done" : "mark done"}">${ICON.check}</button>${noteMoreBtn}</td>
        <td class="t"><div>${esc(n.title || "(untitled)")}</div>${n.body ? `<div class="sub">${esc(MD.plain(n.body.trim().split("\n")[0]))}</div>` : ""}</td>
        <td><span class="sec-cell" style="--pc:${b?.color || "var(--border)"}"><b>${esc(s ? s.name : "General")}</b> — ${esc(b?.name || "?")}</span></td>
        <td><div class="proj" style="--pc:${b?.color || "var(--border)"}"><i></i>${esc(b?.name || "?")}</div>
          <div class="sub">${esc(g?.name || "")}</div></td>
        <td class="tags">${tagPills(n)}</td>
        <td>${dueBadge(n) || `<span class="hint">—</span>`}</td>
        <td>${dlBadge(n) || `<span class="hint">—</span>`}</td>
        <td class="links">${linkChips(n)}${contactChips(n)}${infoChipList(n).join("")}</td>
        <td class="dim">${ago(n.updated)}</td>
        <td class="dim">${ago(n.created)}</td></tr>`;
    }).join("")}</tbody></table>
    ${rows.length ? "" : `<div class="table-empty">${noTasksText()}</div>`}
    ${ws.boards.some(b => !asleep(b)) ? `<button class="ghost table-add" data-act="new-task" title="${esc(typeof newTaskTitle === "function" ? newTaskTitle() : "Add a task")}">${ICON.plusSm} New task</button>` : ""}</div>`;
}

// ---------- settings ----------

$("#settingsBtn").onclick = openSettings;
const setTheme = id => {
  settings.theme = id;
  applyLook(); saveSettings();
  const pick = $("#sTheme"); if (pick) pick.value = id;
};
$("#themeBtn").onclick = e => {
  const cur = themeOf(settings.theme).id;
  popMenu(e.currentTarget, `<div class="menu-label">Theme, dark to light</div>`
    + THEMES.map(t => `<button data-theme-id="${t.id}" class="${t.id === cur ? "on" : ""}"><span class="theme-sw" style="background:${t.swatch}"></span>${t.name}${t.id === cur ? ICON.check : ""}</button>`).join(""),
    d => { if (d.themeId) setTheme(d.themeId); });
};

async function openSettings() {
  const { data: cfg } = await api("GET", "/api/config");
  const o = modal(`<h3>Settings</h3>
    <div class="row">
      <label class="f">Theme<select id="sTheme">${THEMES.map(t => `<option value="${t.id}">${t.name}</option>`).join("")}</select></label>
      <label class="f" style="flex:1">Text size <input type="range" id="sScale" min="0.85" max="1.5" step="0.05"></label>
      <label class="f" style="flex:1" title="Boards are never narrower than this; they stretch to fill the row and wrap onto a new row when they don't fit">Board width (minimum) <input type="range" id="sColMin" min="200" max="480" step="10"></label>
    </div>
    <label class="muted"><input type="checkbox" id="sViewKeys"> Show each view's key next to its name, like Board (1)</label>
    <div class="section-f"><span class="lbl">Email</span>
      <div class="row"><label class="f" style="flex:1">Email with<select id="sEmail">${EMAIL_APPS.map(a => `<option value="${a.id}">${a.name}</option>`).join("")}</select></label></div>
      <div class="muted">Used by <b>New email</b> on contacts, lists and email templates: it opens a new message in this app.</div>
      <div class="email-links" id="sEmailLinks"></div>
    </div>
    <div class="section-f"><span class="lbl">Data folder</span>
      <div class="muted">Everything is saved as <code>${esc(cfg.board_file || "")}</code> (with a <code>.bak</code> of the previous save next to it).</div>
      <div class="row"><input type="text" id="sDir" value="${esc(cfg.data_dir || "")}" style="flex:1"><button id="sSwitch">Switch</button></div>
      <label class="muted"><input type="checkbox" id="sCopy" checked> if that folder has no board.json yet, copy your profiles there (otherwise start empty)</label>
      <div id="sErr" class="due-preview bad"></div>
    </div>
    <div class="section-f"><span class="lbl">Tags</span><div class="tag-manage" id="sTags"></div>
      <div class="row"><input type="text" id="sNewTag" placeholder="new tag" style="flex:1"><button id="sAddTag">Add tag</button></div></div>
    <div class="foot"><div class="spacer"></div><button class="primary" id="sClose">Close</button></div>`);
  $("#sTheme", o).value = themeOf(settings.theme).id;
  $("#sScale", o).value = settings.scale || 1;
  $("#sTheme", o).onchange = e => setTheme(e.target.value);
  $("#sEmail", o).value = settings.emailApp || "";
  // the chosen app's To, CC and BCC links, editable; an edit equal to the
  // default is not kept, so later fixes to the defaults still reach you
  const setEmailLinks = (appId, links) => {
    const all = { ...(settings.emailLinks || {}) };
    if (links && Object.keys(links).length) all[appId] = links;
    else all[appId] = undefined;
    const kept = Object.fromEntries(Object.entries(all).filter(([, v]) => v));
    settings.emailLinks = Object.keys(kept).length ? kept : undefined;
    saveSettings();
  };
  const renderEmailLinks = () => {
    const app = emailApp(), box = $("#sEmailLinks", o);
    if (!app) { box.innerHTML = ""; return; }
    const edited = settings.emailLinks?.[app.id] || {};
    box.innerHTML = ["to", "cc", "bcc"].map(k => `<label class="f el"><span class="el-k">${k === "to" ? "To" : k.toUpperCase()}</span>
        <input type="text" data-el="${k}" spellcheck="false" class="${edited[k] ? "edited" : ""}"></label>`).join("")
      + `<div class="el-foot"><span class="hint">In a link: <code>{addresses}</code> <code>{subject}</code> <code>{mailto}</code> (a whole mailto: address, for apps that take one) <code>{body}</code> (an email template's text)</span>
        <button class="ghost" id="sElReset" ${Object.keys(edited).length ? "" : "disabled"}>Reset to default</button></div>`;
    $$("[data-el]", box).forEach(i => { i.value = emailLink(app, i.dataset.el); });
  };
  renderEmailLinks();
  $("#sEmail", o).onchange = e => { settings.emailApp = e.target.value; saveSettings(); renderEmailLinks(); };
  $("#sEmailLinks", o).addEventListener("input", e => {
    const k = e.target.dataset.el, app = emailApp(); if (!k || !app) return;
    const v = e.target.value.trim();
    const mine = Object.fromEntries(Object.entries(settings.emailLinks?.[app.id] || {}).filter(([kk]) => kk !== k));
    if (v && v !== app.links[k]) mine[k] = v;
    setEmailLinks(app.id, mine);
    e.target.classList.toggle("edited", !!mine[k]);
    $("#sElReset", o).disabled = !Object.keys(mine).length;
  });
  $("#sEmailLinks", o).addEventListener("click", e => {
    if (e.target.closest("#sElReset")) { setEmailLinks(emailApp().id, null); renderEmailLinks(); }
  });
  $("#sScale", o).oninput = e => { settings.scale = +e.target.value; applyLook(); saveSettings(); };
  $("#sViewKeys", o).checked = settings.viewKeys !== false;
  $("#sViewKeys", o).onchange = e => { settings.viewKeys = e.target.checked; applyLook(); saveSettings(); };
  $("#sColMin", o).value = settings.colMin || 280;
  $("#sColMin", o).oninput = e => { settings.colMin = +e.target.value; applyLook(); saveSettings(); };
  o._close = () => { closeModal(); render(); };
  $("#sClose", o).onclick = o._close;

  $("#sSwitch", o).onclick = async () => {
    await flush();
    const { data } = await api("POST", "/api/config", { data_dir: $("#sDir", o).value, copy: $("#sCopy", o).checked });
    if (!data.ok) { $("#sErr", o).textContent = data.error; return; }
    closeModal();
    if (PROFILE !== "main") { location.href = "/"; return; }   // the other folder has its own profiles
    await loadBoard();
    loadProfiles();
    toast(data.found_existing ? `Opened the board in ${esc(data.data_dir)}` : `Now saving to ${esc(data.data_dir)}`);
  };

  const renderTagList = () => {
    $("#sTags", o).innerHTML = ws.tags.map((t, i) => {
      const uses = holders().filter(n => (n.tags || []).includes(t.name)).length;
      return `<div class="tm" data-i="${i}"><input type="color" value="${t.color}"><input type="text" value="${esc(t.name)}">
        <span class="hint" style="width:60px">${uses} use${uses === 1 ? "" : "s"}</span><button class="ghost icon" data-del="${i}" title="delete tag">${ICON.x}</button></div>`;
    }).join("");
  };
  renderTagList();
  $("#sTags", o).addEventListener("input", e => {
    const t = ws.tags[e.target.closest(".tm").dataset.i];
    if (e.target.type === "color") { t.color = e.target.value; save(); }
  });
  $("#sTags", o).addEventListener("change", e => {
    if (e.target.type !== "text") return;
    const t = ws.tags[e.target.closest(".tm").dataset.i];
    const name = e.target.value.trim().toLowerCase().replace(/\s+/g, "-");
    if (!name || name === t.name) { e.target.value = t.name; return; }
    if (ws.tags.some(x => x.name === name)) ws.tags = ws.tags.filter(x => x !== t);   // renaming onto an existing tag merges them
    [...holders(), ...ws.templates].forEach(n => { if ((n.tags || []).includes(t.name)) n.tags = [...new Set(n.tags.map(x => (x === t.name ? name : x)))]; });
    if (ui.tags[t.name]) { ui.tags[name] = ui.tags[t.name]; delete ui.tags[t.name]; }
    t.name = name;
    save(); renderTagList();
  });
  $("#sTags", o).addEventListener("click", e => {
    const i = e.target.closest("[data-del]")?.dataset.del; if (i === undefined) return;
    const t = ws.tags[i];
    ws.tags.splice(i, 1);
    [...holders(), ...ws.templates].forEach(n => { n.tags = (n.tags || []).filter(x => x !== t.name); });
    delete ui.tags[t.name];
    save(); renderTagList();
  });
  const addTag = () => {
    const name = $("#sNewTag", o).value.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
    if (!name) return;
    ensureTags([name]);
    $("#sNewTag", o).value = "";
    save(); renderTagList();
  };
  $("#sAddTag", o).onclick = addTag;
  $("#sNewTag", o).onkeydown = e => { if (e.key === "Enter") addTag(); };
}

// ---------- keep-alive (see /api/alive in main.py) ----------
// One long-lived connection per open page. When taskwise was started from the
// app menu, it stops itself once no page holds one - this also shows a
// notice if taskwise has stopped while the page is still open, and reloads the
// page when it reconnects to an updated taskwise.
(function keepAlive() {
  let offlineTimer = null;
  let version = null;
  const es = new EventSource("/api/alive");
  es.addEventListener("version", async e => {
    if (version === null) { version = e.data; return; }
    if (e.data === version) return;
    await flush();
    location.reload();
  });
  es.onopen = () => {
    clearTimeout(offlineTimer);
    offlineTimer = null;
    document.body.classList.remove("app-offline");
    checkExternal();
    if (dirty) flush();
  };
  es.onerror = () => {
    if (!offlineTimer) offlineTimer = setTimeout(() => document.body.classList.add("app-offline"), 4000);
  };
})();

// ---------- update notice (see /api/update in main.py) ----------
// Asked again soon after load because a server just started by this page's
// own visit is still waiting for GitHub's first answer.
async function checkUpdate() {
  const { data } = await api("GET", "/api/update").catch(() => ({}));
  if (data) $("#updateNotice").hidden = !data.available;
}
checkUpdate();
setTimeout(checkUpdate, 20000);
setInterval(checkUpdate, 3600000);

// re-label dues when the day changes while the page stays open
let lastDay = Due.todayIso();
setInterval(() => { if (Due.todayIso() !== lastDay) { lastDay = Due.todayIso(); render(); } }, 60000);

// ---------- start ----------
(async () => {
  const { data } = await api("GET", "/api/settings");
  settings = data || {};
  ui = { ...structuredClone(DEFAULT_UI), ...((PROFILE === "main" ? settings.ui : settings.uis?.[PROFILE]) || {}), bookmark: null };
  delete ui.tags.done;   // a "done" tag filter from before Show done
  ui.vopt ||= {};
  Object.assign(infoFilter, structuredClone(vopt("inFilter", {})));
  if (ui.view === "tasks" || !$(`#viewSeg [data-view="${ui.view}"]`)) ui.view = "board";
  delete ui.project;
  applyLook();
  if (settings.profile !== PROFILE && (settings.profile || PROFILE !== "main")) { settings.profile = PROFILE; saveSettings(); }   // the one to open next time
  api("GET", "/api/config").then(r => { HOME = r.data.home || ""; });
  await loadBoard();
  // /add: the popup of taskwise --add (add.js, which comes after this script)
  if (document.readyState === "loading") await new Promise(r => document.addEventListener("DOMContentLoaded", r, { once: true }));
  startAdd();
  // ?open=<kind>:<id>: a link that opens one thing
  const open = new URLSearchParams(location.search).get("open");
  if (open) {
    history.replaceState(null, "", location.search.includes("profile=") ? `/?profile=${PROFILE}` : "/");
    openAbout(...splitRef(open));
  }
})();
