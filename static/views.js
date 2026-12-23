// taskwise - more ways to look at the same notes, next to Board and Table:
//
//   agenda     notes in lanes by when they're due; drop a card on a lane to
//              give it that due ("next week", "this month"…)
//   focus      one short list: overdue, due today and tagged urgent
//   tags       one column per tag; dragging a card swaps the tag (Ctrl adds it)
//   sections   same-named sections of every board side by side
//   bookmarks  every board's bookmarks in one tree, with the notes linked to each
//   list       one dense line per note, grouped by board
//   graph      notes that depend on others, drawn left to right
//   activity   a year of squares shaded by what got done each day
//
// All of them use the filter bar like Board and Table do, Show done included. Loaded after
// app.js and uses its state and helpers (ws, ui, matches, cardHtml…).
"use strict";

// per-view options (saved with the other UI settings)
const vopt = (k, d) => (ui.vopt && k in ui.vopt ? ui.vopt[k] : d);
function setVopt(k, v) { ui.vopt ||= {}; ui.vopt[k] = v; saveSettings(); }
// folded lanes / blocks, keyed per view; some start folded
const isFolded = (key, dflt = false) => vopt("fold:" + key, dflt);
const toggleFold = (key, dflt = false) => setVopt("fold:" + key, !isFolded(key, dflt));

// board order: groups top to bottom, then boards within each group
const boardRank = b => ws.groups.indexOf(group(b?.groupId)) * 1e4 + ws.boards.indexOf(b);
const byPlace = (a, b) => boardRank(boardOf(a)) - boardRank(boardOf(b)) || ws.notes.indexOf(a) - ws.notes.indexOf(b);
// Tasks of one day can be put in an order of their own with the arrows, whatever
// board they're on: n.rank.due = { on: that day, i }. It only counts while the
// task is still due that day; tasks without one come after, by place.
// n.rank.deadline does the same for the deadline block in Focus.
const dayOf = (n, kind) => n[kind]?.target || "";
const rankOf = (n, kind) => { const r = n.rank?.[kind]; return r && r.on === dayOf(n, kind) ? r.i : 1e9; };
const byDay = kind => (a, b) => (dayOf(a, kind) || "9999").localeCompare(dayOf(b, kind) || "9999") || rankOf(a, kind) - rankOf(b, kind) || byPlace(a, b);
const byDue = byDay("due"), byDeadline = byDay("deadline");

// "Board › Section", so a card still says where it lives
function whereHtml(n, { showBoard = true, showSection = true } = {}) {
  const b = boardOf(n), s = section(b, n.sectionId);
  const parts = [];
  if (showBoard) parts.push(`<span class="dot" style="background:${b?.color || "var(--faint)"}"></span>${esc(b?.name || "?")}`);
  if (showSection && s) parts.push(esc(s.name));
  return parts.length ? `<div class="where">${parts.join('<span class="sep">›</span>')}</div>` : "";
}
function vCard(n, opts = {}) {
  return `<div class="card ${isDone(n) ? "is-done" : ""} ${opts.big ? "big" : ""}" draggable="${opts.drag === false ? "false" : "true"}" data-note="${n.id}">
    <button class="check" data-act="done" title="${isDone(n) ? "not done" : "mark done"}">${ICON.check}</button>${noteMoreBtn}
    ${whereHtml(n, opts)}
    <div class="title">${esc(n.title || "(untitled)")}</div>
    ${cardBody(n)}
    <div class="meta">${depBadge(n)}${taskBadge(n)}${dlBadge(n)}${dueBadge(n)}${tagPills(n)}</div>
    ${attachRow(n)}
    ${taskBar(n)}
  </div>`;
}
// a one-line note row (List and Bookmarks views)
function rowHtml(n, { showBoard = false, extra = "" } = {}) {
  const b = boardOf(n), s = section(b, n.sectionId), first = MD.plain((n.body || "").trim().split("\n")[0]);
  const nl = (n.links || []).filter(id => bookmark(id)).length;
  const nc = (n.contacts || []).filter(id => ctItem(id)).length, ni = infosOf(n).length;
  return `<div class="crow ${isDone(n) ? "is-done" : ""}" data-note="${n.id}">
    <button class="check" data-vact="done" title="${isDone(n) ? "not done" : "mark done"}">${ICON.check}</button>
    <span class="t"><span class="tt">${esc(n.title || "(untitled)")}</span>${first ? `<span class="sub">${esc(first)}</span>` : ""}</span>
    ${showBoard ? `<span class="where-chip"><span class="dot" style="background:${b?.color || "var(--faint)"}"></span>${esc(b?.name || "?")}</span>` : ""}
    ${s ? `<span class="sec-chip">${esc(s.name)}</span>` : ""}
    <span class="rmeta">${extra}${depBadge(n)}${taskBadge(n)}${tagPills(n)}${dlBadge(n)}${dueBadge(n)}${nl ? `<span class="nlinks" title="${nl} link${nl === 1 ? "" : "s"}">${ICON.link}${nl}</span>` : ""}${nc ? `<span class="nlinks" title="${nc} contact${nc === 1 ? "" : "s"} or list${nc === 1 ? "" : "s"}">${ICON.user}${nc}</span>` : ""}${ni ? `<span class="nlinks" title="${ni} note${ni === 1 ? "" : "s"}">${ICON.note}${ni}</span>` : ""}</span>${noteMoreBtn}
  </div>`;
}

// a column of cards. drop: what dropping a card here does (shown as a hint)
function laneHtml({ key, title, sub = "", color, notes, body, drop, foldKey, foldDefault = false, hint = "", extra = "" }) {
  const folded = foldKey ? isFolded(foldKey, foldDefault) : false;
  return `<section class="lane ${folded ? "folded" : ""}" data-lane="${esc(key)}" ${drop ? `data-drop="1" title="${esc(drop)}"` : ""} style="--pc:${color || "var(--border-strong)"}">
    <div class="lane-head" ${foldKey ? `data-fold="${esc(foldKey)}" data-fold-default="${foldDefault ? 1 : 0}"` : ""}>
      ${foldKey ? `<span class="arrow">${ICON.chevron}</span>` : ""}<span class="dot"></span><h2>${esc(title)}${sub ? `<span class="lane-sub-t">${esc(sub)}</span>` : ""}</h2><span class="n">${notes.length}</span>${extra}
    </div>
    ${folded ? "" : `<div class="lane-body">${body ?? sortNotes(notes).map(n => vCard(n)).join("")}${!notes.length && !body ? `<div class="lane-empty">${hint || "Nothing here"}</div>` : ""}</div>`}
  </section>`;
}

function emptyHtml(title, text) {
  return `<div class="empty-board"><h2>${title}</h2><p>${text}</p></div>`;
}
// these views need a board to put tasks on; with one they show (and can add to) empty lanes
const noBoardsYet = () => !ws.boards.some(b => !asleep(b));
const noBoardsMsg = () => emptyHtml("No boards yet", "Make a board on the <b>Board</b> view first; its tasks show up here too.");

// ---------- adding tasks outside the Board view ----------
// Each view's lanes give a new task what they stand for: an Agenda lane its
// due, a Tags column its tag, a Sections block its board and section. The
// board, when the place doesn't say: the one the board filter picks, else
// the one the latest task went to, else the first. The task panel can move it.
function newTaskBoard() {
  const awake = ws.boards.filter(b => !asleep(b));
  const picked = boardById(ui.board);
  if (picked && awake.includes(picked)) return picked;
  let latest = null;
  for (const n of ws.notes) if (awake.includes(boardOf(n)) && (!latest || (n.created || 0) > (latest.created || 0))) latest = n;
  return latest ? boardOf(latest) : awake.sort((a, b) => boardRank(a) - boardRank(b))[0] || null;
}
const newTaskTitle = (what = "") => {
  const b = newTaskBoard();
  return `Add a task${what}${b ? ` on ${b.name}` : ""}`;
};
// the section named key (lowercased) on board b, added when it isn't there
function sectionOn(b, key, name) {
  if (!key || key === "general") return null;
  let s = b.sections.find(x => sectionKey(x.name) === key);
  if (!s && name) { s = { id: uid(), name }; b.sections.push(s); toast(`Added a “${esc(name)}” section to ${esc(b.name)}.`); }
  return s ? s.id : null;
}
// d: data-* of the + that was clicked: board, sec (+ secname), due (words), tag
function newTaskFrom(d) {
  const b = boardById(d.board) || newTaskBoard();
  if (!b) { toast("Make a board on the Board view first."); return; }
  // without a section of its own, the one the section filter picks, if the board has it
  const secId = d.sec !== undefined ? sectionOn(b, d.sec, d.secname) : sectionOn(b, ui.section, null);
  const preset = {};
  if (d.due) { const p = Due.parse(d.due); if (p) preset.due = { ...p, set: Due.todayIso() }; }
  if (d.tag) preset.tags = [d.tag];
  newNote(b, secId, preset);
}
// the small + in a lane or block header; attrs: its data-* (already escaped)
const addBtn = (title, attrs = "") =>
  `<button class="ghost icon lane-add" data-vact="new-task" ${attrs} title="${esc(title)}" aria-label="${esc(title)}">${ICON.plusSm}</button>`;

// keep the scroll position of the view across re-renders (lanes grow with
// their cards, so only the page scrolls)
function keepScroll(main, paint) {
  const top = main.scrollTop, left = main.scrollLeft;
  paint();
  main.scrollTop = top; main.scrollLeft = left;
}
const vbar = html => `<div class="vbar">${html}</div>`;
const optCheck = (k, dflt, label, title = "") =>
  `<label class="vopt" title="${esc(title)}"><input type="checkbox" data-vopt="${k}" ${vopt(k, dflt) ? "checked" : ""}> ${label}</label>`;

// ---------- 1. agenda ----------

const AGENDA = [
  { key: "overdue", label: "Overdue", color: "var(--danger)" },
  { key: "today", label: "Today", set: "today", color: "var(--danger)" },
  { key: "tomorrow", label: "Tomorrow", set: "tomorrow", color: "var(--warn)" },
  { key: "week", label: "Later this week", set: "this week", color: "var(--warn)" },
  { key: "nextweek", label: "Next week", set: "next week", color: "var(--accent)" },
  { key: "month", label: "Later this month", set: "this month", color: "#8b5cf6" },
  { key: "later", label: "Later", set: "next month", color: "#64748b" },
  { key: "none", label: "No due", set: "", color: "var(--border-strong)" },
];
// a lane is only there if some day still falls in it (e.g. no "later this
// week" on a Saturday): its words must land in it today
const agendaLaneLive = l => l.key === "overdue" || l.set === "" || Due.lane(Due.parse(l.set)?.target) === l.key;

function renderAgenda(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const by = {};
  for (const n of ws.notes.filter(matches)) (by[Due.lane(n.due?.target)] ||= []).push(n);
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap">
      <div class="lanes">${AGENDA.filter(l => agendaLaneLive(l) && (l.key !== "overdue" || by.overdue?.length)).map(l => laneHtml({
        key: l.key, title: l.label, sub: Due.laneDates(l.key), color: l.color, notes: (by[l.key] || []).sort(byDue),
        drop: l.key === "overdue" ? "" : l.set ? `Drop here: due “${l.set}”` : "Drop here to clear the due",
        foldKey: l.key === "none" ? "agenda:none" : "",
        extra: l.key === "overdue" ? "" : addBtn(newTaskTitle(l.set ? ` due “${l.set}”` : " with no due"), l.set ? `data-due="${esc(l.set)}"` : ""),
        hint: l.key === "none" ? "Every task has a due" : "Nothing due",
      })).join("")}</div></div>`;
  });
}
function dropAgenda(n, lane) {
  const l = AGENDA.find(x => x.key === lane.dataset.lane);
  if (!l || l.key === "overdue") return false;
  if (l.set === "") n.due = null;
  else { const d = Due.parse(l.set); if (!d) return false; n.due = { ...d, set: Due.todayIso() }; }
  return true;
}

// ---------- 2. focus ----------

function renderFocus(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const tag = vopt("focusTag", "urgent");
  const shown = ws.notes.filter(matches);
  const open = shown.filter(n => !isDone(n));
  const lanes = {};
  const seen = new Set();
  const take = (key, list) => { lanes[key] = list.filter(n => !seen.has(n.id)); lanes[key].forEach(n => seen.add(n.id)); };
  // a deadline missed, today or in the next three days comes first, whatever the due says
  take("deadline", open.filter(n => n.deadline?.target && Due.deadline(n.deadline.target).cls !== "far").sort(byDeadline));
  take("overdue", open.filter(n => Due.lane(n.due?.target) === "overdue").sort(byDue));
  take("today", open.filter(n => Due.lane(n.due?.target) === "today").sort(byDue));
  take("urgent", tag ? open.filter(n => (n.tags || []).includes(tag)).sort(byDue) : []);
  const today = Due.todayIso();
  // done today always shows (archive: true lets done ones through whatever Show done says)
  const doneToday = ws.notes.filter(n => isDone(n) && n.updated && isoDay(n.updated) === today && matches(n, { archive: true })).sort((a, b) => b.updated - a.updated);
  const tomorrow = open.filter(n => !seen.has(n.id) && Due.lane(n.due?.target) === "tomorrow").length;
  const total = seen.size;
  const tagOpts = ws.tags.filter(t => t.name !== "done").map(t => `<option value="${esc(t.name)}" ${t.name === tag ? "selected" : ""}>#${esc(t.name)}</option>`).join("");
  // Today and the tag block stay (empty) while there's anything to drag onto them;
  // dropping a card there makes it due today or gives it the tag
  const block = (key, title, cls, list, add = "", drop = "") => list.length || (drop && total) ? `<div class="focus-block ${cls}" data-lane="${key}" ${drop ? `data-drop="1" title="${esc(drop)}"` : ""}>
      <div class="focus-head"><h2>${title}</h2><span class="n">${list.length}</span>${add}</div>
      <div class="focus-list">${sortNotes(list).map(n => vCard(n, { big: true })).join("") || `<div class="lane-empty">Nothing here</div>`}</div></div>` : "";
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap focus">
      ${vbar(`<span class="focus-sum">${total ? `<b>${total}</b> to do` : "All clear"}${doneToday.length ? ` · <b>${doneToday.length}</b> done today` : ""}</span>
        <button class="ghost vbar-add" data-vact="new-task" data-due="today" title="${esc(newTaskTitle(" due today"))}">${ICON.plusSm} Task for today</button>
        <span class="spacer"></span>
        <label class="vopt" title="Tasks with this tag are in Focus whatever their due">Also tagged <select data-vopt="focusTag"><option value="">(none)</option>${tagOpts}</select></label>`)}
      ${block("deadline", "Deadline close or missed", "is-deadline", lanes.deadline)}
      ${block("overdue", "Overdue", "is-overdue", lanes.overdue)}
      ${block("today", "Today", "is-today", lanes.today, addBtn(newTaskTitle(" due today"), `data-due="today"`), "Drop here: due today")}
      ${tag ? block("urgent", `Tagged #${esc(tag)}`, "is-tag", lanes.urgent, addBtn(newTaskTitle(` tagged #${tag}`), `data-tag="${esc(tag)}"`), `Drop here: tag it #${tag}`) : ""}
      ${total ? "" : `<div class="focus-clear">${ICON.check}<div><b>No deadline close, nothing overdue, due today${tag ? ` or tagged #${esc(tag)}` : ""}.</b>
        <div class="muted">${tomorrow ? `${tomorrow} task${tomorrow === 1 ? " is" : "s are"} due tomorrow — see the Agenda.` : "Enjoy it."}</div></div></div>`}
      ${doneToday.length ? `<div class="focus-block is-done-today"><div class="focus-head"><h2>Done today</h2><span class="n">${doneToday.length}</span></div>
        <div class="focus-done">${doneToday.map(n => rowHtml(n, { showBoard: true })).join("")}</div></div>` : ""}
    </div>`;
  });
}
function dropFocus(n, lane) {
  if (lane.dataset.lane === "today") {
    if (Due.lane(n.due?.target) === "today") return false;
    n.due = { ...Due.parse("today"), set: Due.todayIso() };
    return true;
  }
  const tag = vopt("focusTag", "urgent");
  if (lane.dataset.lane !== "urgent" || !tag || (n.tags || []).includes(tag)) return false;
  (n.tags ||= []).push(tag);
  return true;
}
const isoDay = sec => { const d = new Date(sec * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- 3. tags ----------

function renderTags(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const shown = ws.notes.filter(matches).sort(byPlace);
  const open = shown.filter(n => !isDone(n));
  const filtered = filtersActive();
  const lanes = [];   // [its tasks, the lane]; Done stays last
  for (const t of ws.tags) {
    if (t.name === "done" || ui.tags[t.name] === -1) continue;
    const list = open.filter(n => (n.tags || []).includes(t.name));
    if (!list.length && filtered) continue;
    lanes.push([list, laneHtml({ key: "t:" + t.name, title: "#" + t.name, color: t.color, notes: list,
      drop: `Drop here to tag it #${t.name} (moves it from the column it came from; hold Ctrl to keep that tag too)`, hint: "No open tasks with this tag",
      extra: addBtn(newTaskTitle(` tagged #${t.name}`), `data-tag="${esc(t.name)}"`) })]);
  }
  const untagged = open.filter(n => !(n.tags || []).some(x => x !== "done"));
  lanes.push([untagged, laneHtml({ key: "none", title: "No tag", color: "var(--border-strong)", notes: untagged, drop: "Drop here to remove its tags", hint: "Every open task has a tag",
    extra: addBtn(newTaskTitle(" with no tag")) })]);
  const cols = fullFirst(lanes, l => l[0].length).map(l => l[1]);
  if (ui.showDone) {
    const done = shown.filter(isDone);
    cols.push(laneHtml({ key: "done", title: "Done", color: "var(--ok)", notes: done, drop: "Drop here to mark it done (urgent and waiting tags are removed)",
      foldKey: "tags:done", foldDefault: true, hint: "Nothing done yet" }));
  }
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap"><div class="lanes">${cols.join("")}</div></div>`;
  });
}
// a right-click on a tag's column head: ask the AI about that tag
document.addEventListener("contextmenu", e => {
  const head = e.target.closest?.('#main .lane[data-lane^="t:"] .lane-head'); if (!head) return;
  const name = head.closest(".lane").dataset.lane.slice(2);
  e.preventDefault();
  popMenu({ getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) },
    `<div class="menu-label">#${esc(name)}</div>${aiMenuItem("Ask AI about this tag…")}`, d => { if (d.m === "ai") askAI("tag", name, "#" + name); });
});
function dropTags(n, lane, sub, e) {
  const to = lane.dataset.lane, from = drag.fromLane || "";
  if (to === from) return false;
  n.tags ||= [];
  if (to === "done") { if (!isDone(n)) { markDone(n); placeAtEnd(n); } return true; }
  if (to === "none") { n.tags = n.tags.filter(x => x === "done" && from !== "done"); return true; }
  const name = to.slice(2);
  if (from === "done") n.tags = n.tags.filter(x => x !== "done");
  else if (from.startsWith("t:") && !e.ctrlKey) n.tags = n.tags.filter(x => x !== from.slice(2));
  if (!n.tags.includes(name)) n.tags.push(name);
  return true;
}

// ---------- 4. sections across boards ----------

function sectionColumns() {
  // every section name on an awake board, in the order you first meet it
  // going through the boards; General first
  const cols = new Map([["general", { key: "general", name: "General", boards: [] }]]);
  const boards = ws.boards.filter(b => !asleep(b) && (!ui.board || b.id === ui.board)).sort((a, b) => boardRank(a) - boardRank(b));
  for (const b of boards) for (const s of orderedSections(b)) {
    const key = s ? sectionKey(s.name) : "general";
    if (!cols.has(key)) cols.set(key, { key, name: s.name, boards: [] });
    cols.get(key).boards.push(b);
  }
  return [...cols.values()];
}
function renderSections(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const shown = ws.notes.filter(matches).sort(byPlace);
  const filtered = filtersActive();
  const lanes = fullFirst(sectionColumns(), c => shown.some(n => sectionKey(sectionName(n)) === c.key)).map(c => {
    if (ui.section && ui.section !== c.key) return "";
    const notes = shown.filter(n => sectionKey(sectionName(n)) === c.key);
    // General is on every board: only list the boards that have notes there
    const boards = c.boards.filter(b => notes.some(n => n.boardId === b.id) || (c.key !== "general" && !filtered));
    if (!notes.length && (filtered || c.key === "general")) return "";
    const body = fullFirst(boards, b => notes.some(n => n.boardId === b.id)).map(b => {
      const list = notes.filter(n => n.boardId === b.id);
      const fk = `sections:${c.key}:${b.id}`;
      const folded = isFolded(fk);
      return `<div class="lane-sub ${folded ? "folded" : ""}" data-sub="${b.id}" style="--pc:${b.color || "var(--border)"}" title="Drop here: move it to “${esc(c.name)}” on ${esc(b.name)}">
        <div class="sub-head" data-fold="${esc(fk)}"><span class="arrow">${ICON.chevron}</span><span class="dot"></span><span class="nm">${esc(b.name)}</span><span class="n">${list.length}</span>${addBtn(`Add a task to “${c.name}” on ${b.name}`, `data-board="${b.id}" data-sec="${esc(c.key)}"`)}</div>
        ${folded ? "" : `<div class="sub-body">${sortNotes(list).map(n => vCard(n, { showBoard: false, showSection: false })).join("") || `<div class="lane-empty">Empty</div>`}</div>`}
      </div>`;
    }).join("");
    return laneHtml({ key: c.key, title: c.name, notes, body, color: "var(--accent)",
      drop: `Drop on a board's block to move it to “${c.name}” there, or anywhere else here to keep its board`,
      extra: `<span class="hint lane-boards">${c.boards.length > 1 && c.key !== "general" ? `${c.boards.length} boards` : ""}</span>`
        + addBtn(newTaskTitle(` to “${c.name}”`), `data-sec="${esc(c.key)}" data-secname="${esc(c.name)}"`) });
  }).join("");
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap"><div class="lanes">${lanes || `<div class="lane-empty">${noTasksText()}</div>`}</div></div>`;
  });
}
function dropSections(n, lane, sub) {
  const key = lane.dataset.lane;
  const col = sectionColumns().find(c => c.key === key);
  if (!col) return false;
  const b = sub ? boardById(sub.dataset.sub) : boardOf(n);
  if (!b) return false;
  let secId = null;
  if (key !== "general") {
    let s = b.sections.find(x => sectionKey(x.name) === key);
    if (!s) { s = { id: uid(), name: col.name }; b.sections.push(s); toast(`Added a “${esc(col.name)}” section to ${esc(b.name)}.`); }
    secId = s.id;
  }
  if (n.boardId === b.id && (n.sectionId || null) === secId) return false;
  n.boardId = b.id; n.sectionId = secId;
  placeAtEnd(n);
  return true;
}

// ---------- 6. bookmarks ----------

function renderBookmarks(main) {
  const onlyLinked = vopt("bmOnlyLinked", false), showNotes = vopt("bmNotes", true);
  const q = ui.q.toLowerCase().split(/\s+/).filter(Boolean);
  // filters other than search (and board) narrow things down to bookmarks with matching notes
  const noteFilters = ui.due !== "all" || ui.section || ui.bookmark || Object.keys(ui.tags).length;
  // with nothing narrowing it down, empty folders and boards show too, so
  // things can be dragged into them
  const showEmpty = !noteFilters && !q.length && !onlyLinked;
  const boards = ws.boards.filter(b => !asleep(b) && (!ui.board || b.id === ui.board)).sort((a, b) => boardRank(a) - boardRank(b));
  let total = 0;

  const bmRow = (b, x, depth) => {
    const linked = notesLinkedTo(x.id).filter(n => !asleep(boardOf(n)));
    const hits = linked.filter(matches).sort(byPlace);
    const selfHit = q.length && q.every(w => `${x.title} ${x.url}`.toLowerCase().includes(w));
    // the notes linked to it; the task filters other than search leave them out
    const infos = infosLinkedTo(x.id), infoHits = noteFilters ? [] : infoSorted(infos.filter(y => selfHit || q.every(w => infoText(y).includes(w))));
    if (onlyLinked && !linked.length && !infos.length) return "";
    if (noteFilters && !hits.length) return "";
    if (q.length && !selfHit && !hits.length && !infoHits.length) return "";
    // when the bookmark itself matched the search, show all its notes
    const list = q.length && selfHit && !noteFilters ? linked.filter(n => !asleep(boardOf(n))).sort(byPlace) : hits;
    total++;
    return `<div class="bmv-item" style="--d:${depth}">
      <div class="bmv-row" draggable="true" data-bm="${x.id}" data-board="${b.id}" title="drag to move it">
        <span class="grip">${ICON.grip}</span>
        <a href="${esc(x.url)}" draggable="false" target="_blank" rel="noopener noreferrer" title="${esc(x.url)}">${fav(x.url)}<span class="bt">${esc(x.title)}</span></a>
        <span class="host">${esc(hostOf(x.url))}</span>
        <span class="spacer"></span>
        ${linked.length + infos.length ? `<span class="lc" title="${linked.length} task(s) and ${infos.length} note(s) linked">${linked.length + infos.length}</span>` : ""}
        <button class="ghost icon lnk-more" data-lnk="${x.id}" title="Link menu" draggable="false">${ICON.more}</button>
      </div>
      ${showNotes && list.length + infoHits.length ? `<div class="bmv-notes">${sortNotes(list).map(n => rowHtml(n, { showBoard: n.boardId !== b.id })).join("")}${infoHits.map(infoRow).join("")}</div>` : ""}
    </div>`;
  };
  const tree = (b, parentId, depth) => {
    let html = "";
    for (const f of bmFolders(b).filter(f => (f.parentId || null) === parentId)) {
      const inner = tree(b, f.id, depth + 1);
      if (!inner && !showEmpty) continue;
      const fk = "bmf:" + f.id, folded = isFolded(fk);
      html += `<div class="bmv-folder ${folded ? "folded" : ""}" style="--d:${depth}" data-fold="${esc(fk)}" draggable="true" data-folder="${f.id}" data-board="${b.id}" title="drag to move the folder with everything in it">
        <span class="grip">${ICON.grip}</span><span class="arrow">${ICON.chevron}</span>${ICON.folder}<span class="fname">${esc(f.name)}</span><span class="n">${bmCountIn(b, f.id)}</span>
          <button class="ghost icon bmv-add" data-vact="bm-add" data-board="${b.id}" data-parent="${f.id}" title="Add a link, files or a subfolder here" aria-label="Add here" draggable="false">${ICON.plusSm}</button>
          <button class="ghost icon bmv-add" data-vact="bmf-menu" data-board="${b.id}" data-parent="${f.id}" title="Folder menu" aria-label="Folder menu" draggable="false">${ICON.more}</button></div>
        ${folded ? "" : inner || `<div class="bmv-empty" style="--d:${depth + 1}">Empty folder</div>`}`;
    }
    for (const x of (b.bookmarks || []).filter(x => (x.folderId || null) === parentId)) html += bmRow(b, x, depth);
    return html;
  };
  const blocks = fullFirst(boards, b => (b.bookmarks || []).length || bmFolders(b).length).map(b => {
    const inner = tree(b, null, 0);
    if (!inner && !showEmpty) return "";
    const fk = "bmb:" + b.id, folded = isFolded(fk);
    return `<section class="bmv-board ${folded ? "folded" : ""}" data-board="${b.id}" style="--pc:${b.color || "var(--border)"}">
      <div class="bmv-head" data-fold="${esc(fk)}"><span class="arrow">${ICON.chevron}</span><span class="dot"></span><h2>${esc(b.name)}</h2>
        <span class="hint">${esc(group(b.groupId)?.name || "")}</span>
        <span class="n">${(b.bookmarks || []).length}</span>
        <button class="ghost icon bmv-add" data-vact="bm-add" data-board="${b.id}" title="Add a link, files or a folder to ${esc(b.name)}" aria-label="Add">${ICON.plusSm}</button></div>
      ${folded ? "" : `<div class="bmv-body">${inner || `<div class="bmv-empty">No links yet</div>`}</div>`}
    </section>`;
  }).join("");
  const any = ws.boards.some(b => !asleep(b) && (b.bookmarks || []).length);
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap bmv">${vbar(`<span class="spacer"></span>
        ${optCheck("bmNotes", true, "Show tasks and notes")}${optCheck("bmOnlyLinked", false, "Only links with tasks or notes")}`)}
      ${blocks || (any ? `<div class="lane-empty">No links match.</div>` : noBoardsMsg())}
    </div>`;
  });
  return total;
}

// ---------- 7. compact list ----------

function renderList(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const shown = ws.notes.filter(matches).sort(byPlace);
  const boards = ws.boards.filter(b => !asleep(b)).sort((a, b) => boardRank(a) - boardRank(b));
  const blocks = fullFirst(boards, b => shown.some(n => n.boardId === b.id)).map(b => {
    const list = shown.filter(n => n.boardId === b.id);
    if (!list.length && (filtersActive() || ui.board)) return "";
    // within a board: its sections in their order
    const order = orderedSections(b).map(s => (s ? s.id : null));
    list.sort((x, y) => order.indexOf(x.sectionId || null) - order.indexOf(y.sectionId || null) || ws.notes.indexOf(x) - ws.notes.indexOf(y));
    const fk = "list:" + b.id, folded = isFolded(fk);
    return `<section class="list-board ${folded ? "folded" : ""}" style="--pc:${b.color || "var(--border)"}">
      <div class="list-head" data-fold="${esc(fk)}"><span class="arrow">${ICON.chevron}</span><span class="dot"></span><h2>${esc(b.name)}</h2>
        <span class="hint">${esc(group(b.groupId)?.name || "")}</span>
        <span class="n">${list.length}</span>${addBtn(`Add a task on ${b.name}`, `data-board="${b.id}"`)}</div>
      ${folded ? "" : `<div class="list-rows">${sortNotes(list).map(n => rowHtml(n)).join("") || `<div class="lane-empty">No tasks yet</div>`}</div>`}
    </section>`;
  }).join("");
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap list">${blocks || `<div class="lane-empty">${noTasksText()}</div>`}</div>`;
  });
}

// ---------- 8. graph ----------
// Every note that depends on another (or that another depends on), left to
// right: what has to happen first is on the left. Each separate cluster is
// drawn on its own; a pair shows when either note passes the filters.

function renderGraph(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const live = n => !asleep(boardOf(n)) && (ui.showDone || !isDone(n));
  const all = [];
  for (const n of ws.notes) if (live(n)) for (const d of depsOf(n)) if (live(d)) all.push([d, n]);
  const edges = all.filter(([a, b]) => matches(a) || matches(b));

  // clusters: notes joined by any dependency
  const adj = new Map();
  const link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (const [a, b] of edges) { link(a, b); link(b, a); }
  const seen = new Set(), comps = [];
  for (const start of [...adj.keys()].sort(byPlace)) {
    if (seen.has(start)) continue;
    const comp = [], stack = [start];
    seen.add(start);
    while (stack.length) {
      const x = stack.pop(); comp.push(x);
      for (const y of adj.get(x)) if (!seen.has(y)) { seen.add(y); stack.push(y); }
    }
    comps.push(comp);
  }
  comps.sort((a, b) => b.length - a.length);

  const html = comps.map((comp, ci) => {
    const inComp = new Set(comp);
    const before = x => depsOf(x).filter(d => inComp.has(d) && edges.some(([a, b]) => a === d && b === x));
    const after = x => comp.filter(y => before(y).includes(x));
    // column = the longest chain of prerequisites in front of it
    const col = new Map();
    const colOf = (x, path = new Set()) => {
      if (col.has(x)) return col.get(x);
      if (path.has(x)) return 0;   // a loop from older data: stop there
      path.add(x);
      const c = Math.max(-1, ...before(x).map(d => colOf(d, path))) + 1;
      path.delete(x);
      col.set(x, c);
      return c;
    };
    comp.forEach(x => colOf(x));
    // a note nothing has to come before sits just left of the first note that needs it
    for (const x of comp) if (!before(x).length && after(x).length) col.set(x, Math.min(...after(x).map(y => col.get(y))) - 1);
    const cols = [];
    for (const x of comp.sort(byPlace)) (cols[col.get(x)] ||= []).push(x);
    // a few sweeps that put each note near the ones it's joined to, so fewer lines cross
    const pos = new Map();
    const index = () => cols.forEach(c => c.forEach((x, i) => pos.set(x, i)));
    const avg = (xs, own) => xs.length ? xs.reduce((s, y) => s + pos.get(y), 0) / xs.length : own;
    index();
    for (let k = 0; k < 4; k++) {
      for (let c = 1; c < cols.length; c++) { const w = new Map(cols[c].map(x => [x, avg(before(x), pos.get(x))])); cols[c].sort((a, b) => w.get(a) - w.get(b)); index(); }
      for (let c = cols.length - 2; c >= 0; c--) { const w = new Map(cols[c].map(x => [x, avg(after(x), pos.get(x))])); cols[c].sort((a, b) => w.get(a) - w.get(b)); index(); }
    }
    const compEdges = edges.filter(([a]) => inComp.has(a));
    return `<div class="gscroll"><div class="gcomp" data-comp="${ci}" data-edges="${compEdges.map(([a, b]) => `${a.id}>${b.id}`).join(" ")}">
      <svg class="gedges"></svg>
      ${cols.map(c => `<div class="gcol">${c.map(graphNode).join("")}</div>`).join("")}
    </div></div>`;
  }).join("");

  const empty = !all.length
    ? `<div class="lane-empty">No dependencies yet. Open a task and use <b>+ depends on</b>, or right-click a task › Depends on…</div>`
    : `<div class="lane-empty">No dependencies match the filters.</div>`;
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap graph">${html || empty}</div>`;
  });
  drawGraphEdges(main);
}

function graphNode(n) {
  const blocked = !isDone(n) && openDeps(n).length;
  return `<div class="card gnode ${isDone(n) ? "is-done" : ""} ${blocked ? "blocked" : ""}" data-note="${n.id}">
    <button class="check" data-act="done" title="${isDone(n) ? "not done" : "mark done"}">${ICON.check}</button>${noteMoreBtn}
    ${whereHtml(n)}
    <div class="title">${esc(n.title || "(untitled)")}</div>
    <div class="meta">${depBadge(n)}${taskBadge(n)}${dlBadge(n)}${dueBadge(n)}${tagPills(n)}</div>
    ${attachRow(n)}
    ${taskBar(n)}
  </div>`;
}

// the arrows, drawn once the cards have their sizes
function drawGraphEdges(main) {
  for (const comp of $$(".gcomp", main)) {
    const svg = $(".gedges", comp), box = comp.getBoundingClientRect();
    svg.setAttribute("width", comp.scrollWidth);
    svg.setAttribute("height", comp.scrollHeight);
    const ci = comp.dataset.comp;
    let paths = "";
    for (const pair of comp.dataset.edges.split(" ").filter(Boolean)) {
      const [aid, bid] = pair.split(">");
      const a = $(`.gnode[data-note="${aid}"]`, comp)?.getBoundingClientRect();
      const b = $(`.gnode[data-note="${bid}"]`, comp)?.getBoundingClientRect();
      if (!a || !b) continue;
      const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top;
      const x2 = b.left - box.left - 6, y2 = b.top + b.height / 2 - box.top;
      const dx = Math.max(30, (x2 - x1) / 2);
      const done = isDone(note(aid));
      paths += `<path class="${done ? "done" : "open"}" data-from="${aid}" data-to="${bid}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" marker-end="url(#ga-${done ? "d" : "o"}-${ci})"/>`;
    }
    svg.innerHTML = `<defs>
      <marker id="ga-o-${ci}" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah open"/></marker>
      <marker id="ga-d-${ci}" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah done"/></marker>
    </defs>${paths}`;
  }
}
window.addEventListener("resize", () => { if (ui.view === "graph") drawGraphEdges($("#main")); });
document.fonts?.ready.then(() => { if (ui.view === "graph") drawGraphEdges($("#main")); });
// hovering a note lights up its own arrows
$("#main").addEventListener("mouseover", e => {
  if (ui.view !== "graph") return;
  const id = e.target.closest?.(".gnode")?.dataset.note || null;
  $$(".gcomp", $("#main")).forEach(c => c.classList.toggle("focus", !!id && !!$(`.gnode[data-note="${id}"]`, c)));
  $$(".gedges path[data-from]", $("#main")).forEach(p => p.classList.toggle("hl", !!id && (p.dataset.from === id || p.dataset.to === id)));
});

// ---------- 10. activity ----------
// Like a contributions chart: one square per day, Monday at the top, shaded by
// the notes marked done that day (n.doneAt) plus the boxes ticked (ws.activity).
// Click a square for that day's list. The filter bar applies; done notes count
// although they sit in the Archive. Deleted notes drop out.

let actDay = null;   // the picked day, "YYYY-MM-DD" (not saved)
const keyDate = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const plural = (c, w) => `${c} ${w}${c === 1 ? "" : "s"}`;

function activityByDay() {
  const days = {};
  const at = k => days[k] ||= { done: [], ticks: [], score: 0 };
  for (const n of ws.notes) {
    if (!isDone(n) || !n.doneAt || n.doneAt === 1 || !matches(n, { archive: true })) continue;
    const d = at(dayKey(new Date(n.doneAt * 1000)));
    d.done.push(n); d.score++;
  }
  for (const [k, per] of Object.entries(ws.activity || {}))
    for (const [id, c] of Object.entries(per)) {
      const n = note(id);
      if (!n || !(c > 0) || !matches(n, { archive: true })) continue;
      const d = at(k);
      d.ticks.push({ n, c }); d.score += c;
    }
  return days;
}
// the years there's anything for (filters aside), newest first
function activityYears() {
  let min = new Date().getFullYear();
  for (const n of ws.notes) if (isDone(n) && n.doneAt > 1) min = Math.min(min, new Date(n.doneAt * 1000).getFullYear());
  for (const k of Object.keys(ws.activity || {})) min = Math.min(min, +k.slice(0, 4));
  const ys = [];
  for (let y = new Date().getFullYear(); y >= min; y--) ys.push(y);
  return ys;
}

function renderActivity(main) {
  if (noBoardsYet()) { main.innerHTML = noBoardsMsg(); return; }
  const days = activityByDay(), today = dayKey();
  const years = activityYears();
  let yr = vopt("actYear", "");
  if (yr && !years.includes(+yr)) yr = "";
  let first, last;
  if (yr) { first = new Date(+yr, 0, 1); last = new Date(+yr, 11, 31); }
  else { last = keyDate(today); first = new Date(last); first.setDate(first.getDate() - 364); }
  const fk = dayKey(first), lk = dayKey(last);
  const inRange = k => k >= fk && k <= lk && k <= today;

  // the squares: columns are weeks starting on the Monday on or before `first`
  const d = new Date(first); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  const cells = [], months = [];
  let weeks = 0;
  for (; dayKey(d) <= lk; weeks++) {
    for (let r = 0; r < 7; r++, d.setDate(d.getDate() + 1)) {
      const k = dayKey(d);
      cells.push({ k, w: weeks, r, on: inRange(k), future: k > today && k <= lk && k >= fk });
      if (d.getDate() === 1 && k >= fk && k <= lk) months.push({ w: weeks + (r ? 1 : 0), m: d.getMonth() });
    }
  }
  // the first, partial month gets a label too when there's room before the next one
  if (first.getDate() !== 1 && (!months.length || months[0].w >= 3)) months.unshift({ w: 0, m: first.getMonth() });

  // totals, streaks and the shade scale, over the days shown
  let max = 0, done = 0, ticked = 0, active = 0, run = 0, best = 0, bestDay = null;
  for (const c of cells) {
    if (!c.on) continue;
    const x = days[c.k];
    if (x?.score) {
      active++; done += x.done.length; ticked += x.score - x.done.length;
      run++; best = Math.max(best, run);
      if (x.score > max) { max = x.score; bestDay = c.k; }
    } else if (c.k !== today) run = 0;   // today with nothing yet doesn't break a streak
  }
  const level = s => !s ? 0 : s <= max * 0.25 ? 1 : s <= max * 0.5 ? 2 : s <= max * 0.75 ? 3 : 4;
  const longDate = k => keyDate(k).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortDate = k => keyDate(k).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  if (!actDay || !inRange(actDay)) {
    const shown = cells.filter(c => c.on);
    actDay = inRange(today) ? today : [...shown].reverse().find(c => days[c.k]?.score)?.k || shown.at(-1)?.k || today;
  }

  const MON = [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: "short" }));
  const grid = `<div class="act-grid" style="--weeks:${weeks}">
    ${months.map(m => `<span class="act-m" style="grid-column:${m.w + 2}">${MON[m.m]}</span>`).join("")}
    ${["Mon", "Wed", "Fri"].map((t, i) => `<span class="act-wd" style="grid-row:${i * 2 + 2}">${t}</span>`).join("")}
    ${cells.map(c => {
      const pos = `grid-column:${c.w + 2};grid-row:${c.r + 2}`;
      if (!c.on) return c.future ? `<span class="act-c future" style="${pos}"></span>` : "";
      const x = days[c.k], nd = x?.done.length || 0, nt = (x?.score || 0) - nd;
      const what = x?.score ? [nd && plural(nd, "task"), nt && plural(nt, "subtask")].filter(Boolean).join(", ") : "Nothing done";
      return `<button class="act-c l${level(x?.score)} ${c.k === actDay ? "on" : ""} ${c.k === today ? "today" : ""}" style="${pos}" data-day="${c.k}" title="${what} on ${esc(longDate(c.k))}"></button>`;
    }).join("")}
  </div>`;

  // the picked day
  const x = days[actDay] || { done: [], ticks: [], score: 0 };
  const doneIds = new Set(x.done.map(n => n.id));
  const tickOf = id => x.ticks.find(t => t.n.id === id)?.c;
  const chip = c => c ? `<span class="act-tick" title="${plural(c, "subtask")} done this day">${ICON.tasks}${plural(c, "subtask")}</span>` : "";
  const nt = x.score - x.done.length;
  const rows = [...sortNotes(x.done).map(n => rowHtml(n, { showBoard: true, extra: chip(tickOf(n.id)) })),
    ...x.ticks.filter(t => !doneIds.has(t.n.id)).sort((a, b) => b.c - a.c).map(t => rowHtml(t.n, { showBoard: true, extra: chip(t.c) }))];
  const dayHtml = `<div class="act-day">
    <div class="act-day-head"><h2>${esc(longDate(actDay))}${actDay === today ? ` <span class="hint">today</span>` : ""}</h2>
      <span class="hint">${x.score ? [x.done.length && plural(x.done.length, "task"), nt && plural(nt, "subtask")].filter(Boolean).join(" · ") : ""}</span></div>
    ${rows.length ? `<div class="act-rows">${rows.join("")}</div>` : `<div class="lane-empty">No tasks or subtasks done${actDay === today ? " yet today" : " this day"}.</div>`}
  </div>`;

  const span = yr ? `in ${yr}` : "in the past year";
  keepScroll(main, () => {
    main.innerHTML = `<div class="vwrap activity">${vbar(`
      <select data-vopt="actYear" title="Which year to show">
        <option value="">Past year</option>${years.map(y => `<option value="${y}" ${String(y) === String(yr) ? "selected" : ""}>${y}</option>`).join("")}
      </select>
      <span class="act-sum"><b>${done}</b> task${done === 1 ? "" : "s"} · <b>${ticked}</b> subtask${ticked === 1 ? "" : "s"} done ${span}</span>
      <span class="spacer"></span>
      <span class="hint">${plural(active, "active day")}${best > 1 ? ` · longest streak ${best} days` : ""}${bestDay ? ` · best ${shortDate(bestDay)} (${max})` : ""}</span>`)}
      <div class="act-card">${grid}
        <div class="act-foot"><span class="spacer"></span>
          <span class="act-legend">Less${[0, 1, 2, 3, 4].map(l => `<span class="act-c l${l}"></span>`).join("")}More</span></div>
      </div>
      ${dayHtml}
    </div>`;
  });
}
$("#main").addEventListener("click", e => {
  if (ui.view !== "activity") return;
  const c = e.target.closest("[data-day]");
  if (!c) return;
  actDay = c.dataset.day;
  renderMain();
});

const VIEWS = {
  activity: { render: renderActivity },
  graph: { render: renderGraph },
  agenda: { render: renderAgenda, drop: dropAgenda },
  focus: { render: renderFocus, drop: dropFocus },
  tags: { render: renderTags, drop: dropTags },
  sections: { render: renderSections, drop: dropSections },
  bookmarks: { render: renderBookmarks },
  list: { render: renderList },
  notes: { render: renderInfos },
  contacts: { render: renderContacts },
  templates: { render: renderTemplates },
};

// ---------- events shared by these views ----------

$("#main").addEventListener("click", e => {
  if (!VIEWS[ui.view]) return;
  const act = e.target.closest("[data-vact]");
  if (act) {
    e.stopPropagation();
    switch (act.dataset.vact) {
      case "done": toggleDone(note(act.closest("[data-note]").dataset.note)); return;
      case "bm-add": addBmMenu(boardById(act.dataset.board), act.dataset.parent || null, act); return;
      case "bmf-menu": { const b = boardById(act.dataset.board); folderMenu(b, bmFolder(b, act.dataset.parent), act); return; }
      case "new-task": newTaskFrom(act.dataset); return;
    }
    return;
  }
  if (e.target.closest("a, input, select, label.vopt")) return;
  const fold = e.target.closest("[data-fold]");
  if (fold) { toggleFold(fold.dataset.fold, fold.dataset.foldDefault === "1"); renderMain(); return; }
  const row = e.target.closest(".crow");
  if (row) openNote(note(row.dataset.note));
});
// Links view: double-click a folder's name to rename it, as on a board
$("#main").addEventListener("dblclick", e => {
  if (ui.view !== "bookmarks") return;
  const fl = e.target.closest(".bmv-folder[data-folder]");
  if (!fl || !e.target.closest(".fname")) return;
  const b = boardById(fl.dataset.board), f = bmFolder(b, fl.dataset.folder);
  if (f) renameBmFolder(b, f);
});
$("#main").addEventListener("change", e => {
  const k = e.target.dataset?.vopt;
  if (!k) return;
  setVopt(k, e.target.type === "checkbox" ? e.target.checked : e.target.value);
  renderMain();
});

// dragging cards between lanes (the card drag itself starts in app.js)
$("#main").addEventListener("dragstart", e => {
  // List rows aren't cards, so app.js leaves them to here
  const row = ui.view === "list" && e.target.closest?.(".list-rows > .crow");
  if (row) {
    drag = { kind: "note", id: row.dataset.note };
    row.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", drag.id);
  }
  if (drag?.kind === "note" && VIEWS[ui.view]) {
    drag.fromLane = e.target.closest?.("[data-lane]")?.dataset.lane || "";
    drag.el = e.target.closest?.("[data-note]");
    drag.list = drag.el?.closest(MOVE_LISTS);
  }
});
// Is a dragged task still over the list it came from? Then dropping it only
// changes its place there (and never its due, tag or section).
function overOwnList(e) {
  if (drag?.kind !== "note" || !drag.list?.isConnected) return false;
  const over = e.target.closest(MOVE_LISTS);
  if (over) return over === drag.list;
  const t = laneTarget(e);
  return t ? (t.sub || t.lane).contains(drag.list) : nearestEl([drag.list], e.clientX, e.clientY) === drag.list;
}
// where in its own list it would land: next to which task, kept among the
// ones it can trade places with; null when it would stay where it is
function ownListSlot(y) {
  const els = $$(":scope > [data-note]", drag.list), n = note(drag.id), kind = moveKind(drag.list), from = els.indexOf(drag.el);
  let lo = from, hi = from;
  while (canSwap(n, note(els[lo - 1]?.dataset.note), kind)) lo--;
  while (canSwap(n, note(els[hi + 1]?.dataset.note), kind)) hi++;
  if (lo === hi) return null;
  let at = els.findIndex(x => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; });
  if (at < 0) at = els.length;
  at = Math.max(lo, Math.min(hi + 1, at));   // it goes before els[at]
  if (at === from || at === from + 1) return null;
  return at > from ? { el: els[at - 1], after: true } : { el: els[at], after: false };
}
// the lane (and in Sections, the board block) a card would land in: the one
// under the pointer, or the nearest one when the pointer is in a gap
function laneTarget(e) {
  if (!drag || drag.kind !== "note" || !VIEWS[ui.view]?.drop) return null;
  const lane = e.target.closest("[data-lane][data-drop]") || nearestEl($$("#main [data-lane][data-drop]"), e.clientX, e.clientY);
  if (!lane) return null;
  let sub = e.target.closest(".lane-sub");
  if (sub && !lane.contains(sub)) sub = null;
  if (!sub && ui.view === "sections" && !e.target.closest(".lane-head")) {
    const subs = $$(".lane-sub", lane);
    sub = subs.find(x => { const r = x.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; })
      || nearestEl(subs, e.clientX, e.clientY, 24);
  }
  return { lane, sub };
}
$("#main").addEventListener("dragover", e => {
  if (overOwnList(e)) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    clearDropMarks();
    const slot = ownListSlot(e.clientY);
    if (slot) {
      const line = document.createElement("div");
      line.className = "drop-line";
      slot.el.insertAdjacentElement(slot.after ? "afterend" : "beforebegin", line);
    }
    return;
  }
  const t = laneTarget(e);
  if (!t) { if (drag?.list) clearDropMarks(); return; }
  e.preventDefault();
  e.dataTransfer.dropEffect = ui.view === "tags" && e.ctrlKey ? "copy" : "move";
  clearDropMarks();
  if (t.lane.dataset.lane !== drag.fromLane || t.sub) (t.sub || t.lane).classList.add("drag-over-col");
});
$("#main").addEventListener("drop", e => {
  if (overOwnList(e)) {
    e.preventDefault();
    clearDropMarks();   // the line takes room: measure without it, as dragover does
    const slot = ownListSlot(e.clientY), { list, id } = drag;
    drag = null;
    if (slot) placeBeside(list, note(id), note(slot.el.dataset.note), slot.after);
    else {
      $$(".dragging").forEach(x => x.classList.remove("dragging"));
      if (SORT_CMP[ui.order] && list.children.length > 1) toast(`Sorted by “${esc(SORTS[ui.order])}”. Pick Manual order to drag tasks freely.`);
    }
    return;
  }
  const t = laneTarget(e);
  if (!t) return;
  e.preventDefault();
  const n = note(drag.id);
  const changed = n && VIEWS[ui.view].drop(n, t.lane, t.sub, e);
  drag = null;
  clearDropMarks();
  if (changed) { n.updated = nowSec(); save(); }
  render();
  if (changed && !matches(n)) toast("Moved — but now hidden by the current filters.");
});

// ---------- ordering tasks: up and down arrows, and dragging in a list ----------
// The arrows swap a task with the one above or below it in the list it's shown
// in; dragging it there (see ownListSlot) moves it any number of places.
// Agenda and Focus keep an order per day (n.rank, see byDue); the other views
// use the order of ws.notes, the one dragging on a board sets. Only tasks the
// view's own sorting leaves tied can swap, so the rest get no arrow.

const MOVE_LISTS = ".notes:not([data-archive]), .lane-body, .sub-body, .focus-list, .list-rows";
const moveKind = list => ui.view === "agenda" ? "due"
  : ui.view === "focus" ? (list.closest("[data-lane]")?.dataset.lane === "deadline" ? "deadline" : "due") : "place";
function canSwap(a, b, kind) {
  if (!a || !b) return false;
  const cmp = SORT_CMP[ui.order];
  if (cmp && (isDone(a) !== isDone(b) || cmp(a, b) !== 0)) return false;
  if (kind !== "place") return dayOf(a, kind) === dayOf(b, kind);
  return a.boardId === b.boardId && isDone(a) === isDone(b)
    && (ui.view === "tags" || (a.sectionId || null) === (b.sectionId || null));
}
// run after each render of the main area
function addMoveArrows() {
  const btn = (dir, on) => `<button class="ghost icon" data-move="${dir}" draggable="false" ${on ? "" : "disabled"} title="Move ${dir < 0 ? "up" : "down"}" aria-label="Move ${dir < 0 ? "up" : "down"}">${dir < 0 ? ICON.up : ICON.down}</button>`;
  if (ui.view === "notes") {
    for (const list of $$(INFO_LISTS, $("#main"))) {
      const els = $$(":scope > .in-card", list), xs = els.map(el => info(el.dataset.info));
      els.forEach((el, i) => {
        const up = canSwapInfos(xs[i], xs[i - 1]), down = canSwapInfos(xs[i], xs[i + 1]);
        if (up || down) el.insertAdjacentHTML("beforeend", `<span class="move-arrows">${btn(-1, up)}${btn(1, down)}</span>`);
      });
    }
    return;
  }
  if (!SORT_VIEWS.includes(ui.view)) return;
  const byId = new Map(ws.notes.map(n => [n.id, n]));
  for (const list of $$(MOVE_LISTS, $("#main"))) {
    const els = $$(":scope > [data-note]", list), notes = els.map(el => byId.get(el.dataset.note)), kind = moveKind(list);
    els.forEach((el, i) => {
      const up = canSwap(notes[i], notes[i - 1], kind), down = canSwap(notes[i], notes[i + 1], kind);
      if ((up || down) && ui.view === "list") el.draggable = true;
      if (up || down) $(".note-more", el).insertAdjacentHTML("beforebegin", `<span class="move-arrows">${btn(-1, up)}${btn(1, down)}</span>`);
    });
  }
}
// returns the element of the moved task after the render, or null if it can't move
function moveNote(el, dir) {
  if (el.dataset.info) return stepInfo(el, dir);   // a note, in the Notes view
  const list = el.parentElement, els = $$(":scope > [data-note]", list);
  const n = note(el.dataset.note), m = note(els[els.indexOf(el) + dir]?.dataset.note);
  return canSwap(n, m, moveKind(list)) ? placeBeside(list, n, m, dir > 0) : null;
}
// puts n right before or after m, both shown in list; returns n's new element
function placeBeside(list, n, m, after) {
  const els = $$(":scope > [data-note]", list), kind = moveKind(list);
  const put = arr => { arr.splice(arr.indexOf(n), 1); arr.splice(arr.indexOf(m) + (after ? 1 : 0), 0, n); };
  if (kind === "place") put(ws.notes);
  else {
    // the whole day gets numbered, tasks the filters hide included
    const on = dayOf(n, kind), shown = new Set(els.map(x => x.dataset.note));
    const day = ws.notes.filter(x => dayOf(x, kind) === on && (!isDone(x) || shown.has(x.id))).sort(byDay(kind));
    put(day);
    day.forEach((x, i) => { x.rank = { ...x.rank, [kind]: { on, i } }; });
  }
  // the same task can be in several lists (Tags): find it again in this one
  const at = $$(MOVE_LISTS, $("#main")).indexOf(list);
  save(); render();
  const now = $$(MOVE_LISTS, $("#main"))[at];
  return now ? $$(":scope > [data-note]", now).find(x => x.dataset.note === n.id) || null : null;
}
// After a move another task is under the pointer. Until the pointer moves,
// more clicks go on moving the same task instead of that one.
let moving = null;   // { el, dir, x, y, t }
function stopMoving() { moving?.el.classList.remove("moving"); moving = null; }
document.addEventListener("pointermove", e => {
  if (moving && Math.hypot(e.clientX - moving.x, e.clientY - moving.y) > 5) stopMoving();
});
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-move]"), mouse = e.detail > 0;
  const again = mouse && moving?.el.isConnected && Date.now() - moving.t < 3000
    && Math.hypot(e.clientX - moving.x, e.clientY - moving.y) <= 5;
  if (!b && !again && !e.target.closest?.(".move-arrows")) { stopMoving(); return; }
  e.preventDefault(); e.stopPropagation();
  if (!b && !again) return;   // between the arrows
  const from = again ? moving : { el: b.closest("[data-note], [data-info]"), dir: +b.dataset.move, x: e.clientX, y: e.clientY };
  const el = moveNote(from.el, from.dir);
  if (!el) { if (again) moving.t = Date.now(); return; }   // already at the end
  stopMoving();
  if (mouse) { moving = { ...from, el, t: Date.now() }; el.classList.add("moving"); }
  else ($(`[data-move="${from.dir}"]:not(:disabled)`, el) || $("[data-move]:not(:disabled)", el))?.focus();
}, true);

// ---------- organizing bookmarks by dragging (Bookmarks view) ----------
// A bookmark goes before or after another one (taking its folder) or into a
// folder; a folder goes before another folder (top quarter of its row) or
// into it. Dropping on a board's header or empty space puts it at that
// board's top level. Boards can differ: links from notes keep working.

$("#main").addEventListener("dragstart", e => {
  if (ui.view !== "bookmarks") return;
  const row = e.target.closest?.(".bmv-row[data-bm]"), fl = e.target.closest?.(".bmv-folder[data-folder]");
  if (fl) drag = { kind: "bmf", id: fl.dataset.folder, from: fl.dataset.board };
  else if (row) drag = { kind: "bm", id: row.dataset.bm, from: row.dataset.board };
  else return;
  (fl || row.closest(".bmv-item")).classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", drag.id);
});

// where a dragged bookmark/folder would land: { el, mark, board, t } or null
function bmvTarget(e) {
  if (ui.view !== "bookmarks" || !drag || (drag.kind !== "bm" && drag.kind !== "bmf") || taskDropEl(e)) return null;
  const boardEl = e.target.closest(".bmv-board") || nearestEl($$("#main .bmv-board"), e.clientX, e.clientY);
  if (!boardEl) return null;
  const dst = boardById(boardEl.dataset.board);
  // a folder can't go inside itself
  const insideSelf = fid => drag.kind === "bmf" && drag.from === dst.id && fid && folderDescendants(dst, drag.id).has(fid);
  const fl = e.target.closest(".bmv-folder");
  if (fl && boardEl.contains(fl)) {
    const f = bmFolder(dst, fl.dataset.folder);
    if (!f || f.id === drag.id) return null;
    const r = fl.getBoundingClientRect();
    if (drag.kind === "bmf" && e.clientY < r.top + r.height / 4) {
      if (insideSelf(f.parentId)) return null;
      return { el: fl, mark: "bm-drop-before", board: dst, t: { folderId: f.parentId || null, beforeFolder: f.id } };
    }
    if (insideSelf(f.id)) return null;
    return { el: fl, mark: "bm-drop-into", board: dst, t: { into: f.id } };
  }
  const row = e.target.closest(".bmv-row");
  if (row && boardEl.contains(row)) {
    const x = (dst.bookmarks || []).find(y => y.id === row.dataset.bm);
    if (!x || insideSelf(x.folderId)) return null;
    const fid = x.folderId || null;
    if (drag.kind === "bmf") return { el: row, mark: "bm-drop-before", board: dst, t: { folderId: fid } };
    if (x.id === drag.id) return null;
    const r = row.getBoundingClientRect();
    if (e.clientY < r.top + r.height / 2) return { el: row, mark: "bm-drop-before", board: dst, t: { folderId: fid, before: { dataset: { bm: x.id } } } };
    // after it = before the next bookmark in the same folder (or at its end)
    const sibs = dst.bookmarks.filter(y => (y.folderId || null) === fid && y.id !== drag.id);
    const next = sibs[sibs.indexOf(x) + 1];
    return { el: row, mark: "bm-drop-after", board: dst, t: { folderId: fid, before: next ? { dataset: { bm: next.id } } : null } };
  }
  return { el: boardEl, mark: "drag-over-col", board: dst, t: { folderId: null } };
}
$("#main").addEventListener("dragover", e => {
  const tg = bmvTarget(e);
  if (!tg) { if (ui.view === "bookmarks" && drag) clearDropMarks(); return; }
  e.preventDefault();
  clearDropMarks();
  tg.el.classList.add(tg.mark);
});
$("#main").addEventListener("drop", e => {
  const tg = bmvTarget(e);
  if (!tg) return;
  e.preventDefault();
  const src = boardById(drag.from), wasOpen = !!tg.board.bookmarksOpen;
  moveBmOrFolder(src, tg.board, tg.t);
  tg.board.bookmarksOpen = wasOpen;   // don't unfold anything on the Board view
  if (tg.t.into) setVopt("fold:bmf:" + tg.t.into, false);
  drag = null;
  clearDropMarks();
  save(); render();
});
