// Notes: text to keep, apart from the tasks. In the code "note" means a task
// (ws.notes, from before there were notes proper), so these are "infos".
//
// ws.infoNotes = [{ id, title, body, tags, links, contacts, boardId, pinned,
// created, updated }]. boardId is null for a note on no board. A task's
// n.notes holds the ids of the notes attached to it.
//
// Loaded before app.js: only declarations and event listeners here, so the
// globals they use (ws, ui, ICON, popMenu, modal, …) exist by the time
// anything runs.
"use strict";

const info = id => ws.infoNotes.find(x => x.id === id);
// a task or a note, by id: both hold links and contacts
const holder = id => note(id) || info(id);
const holders = () => [...ws.notes, ...ws.infoNotes];
const isInfo = x => ws.infoNotes.includes(x);
const kindOf = x => (isInfo(x) ? "note" : "task");
const openHolder = x => { if (x) isInfo(x) ? openInfo(x) : openNote(x); };
// a note goes out of sight with its board, when that hibernates
const infoAwake = x => !x.boardId || !asleep(boardOf(x));
const infoTitle = x => x.title || "(untitled)";
const infosOf = n => (n.notes || []).map(info).filter(Boolean);
const tasksWithInfo = id => ws.notes.filter(n => (n.notes || []).includes(id));
const infosLinkedTo = bmId => ws.infoNotes.filter(x => infoAwake(x) && (x.links || []).includes(bmId));
const infosWithContact = id => ws.infoNotes.filter(x => infoAwake(x) && (x.contacts || []).includes(id));
// tags that say how a task is going mean nothing on a note
const infoTag = t => t !== "done" && t !== WAITING;
const linkText = x => (x.links || []).map(id => { const l = bookmark(id); return l ? `${l.b.title} ${l.b.url}` : ""; }).join(" ");
const infoText = x => `${x.title} ${x.body} ${(x.tags || []).join(" ")} ${boardOf(x)?.name || ""} ${group(boardOf(x)?.groupId)?.name || ""} ${linkText(x)} ${contactText(x)}`.toLowerCase();
// pinned first; then the order they were dragged into, with notes that have
// none yet (new ones) at the top, newest first
const infoSorted = list => [...list].sort((a, b) => !!b.pinned - !!a.pinned
  || (a.order != null) - (b.order != null) || (a.order ?? 0) - (b.order ?? 0) || (b.updated || 0) - (a.updated || 0));
// the order picked in the Notes bar, pinned still first. Kept apart from the
// tasks' one; "manual" is infoSorted
const INFO_SORTS = ["manual", "title", "newest", "oldest", "edited"];
const infoOrder = () => (INFO_SORTS.includes(vopt("inSort", "manual")) ? vopt("inSort", "manual") : "manual");
function infoInOrder(list) {
  const cmp = SORT_CMP[infoOrder()], base = infoSorted(list);
  return cmp ? base.sort((a, b) => !!b.pinned - !!a.pinned || cmp(a, b)) : base;
}
const infoDot = x => `<span class="dot" style="background:${boardOf(x)?.color || "var(--faint)"}"></span>`;

function makeInfo(preset = {}) {
  const x = { id: uid(), boardId: null, title: "", body: "", tags: [], links: [], contacts: [], created: nowSec(), updated: nowSec(), ...preset };
  ws.infoNotes.push(x);
  return x;
}
function dropInfo(x) {
  ws.infoNotes = ws.infoNotes.filter(y => y.id !== x.id);
  for (const n of tasksWithInfo(x.id)) detachInfo(n, x.id);
}
function attachInfo(n, id) { n.notes = [...(n.notes || []).filter(y => y !== id), id]; }
function detachInfo(n, id) {
  n.notes = (n.notes || []).filter(y => y !== id);
  if (!n.notes.length) delete n.notes;
}
function deleteInfo(x) {
  const snapshot = JSON.stringify(ws), on = tasksWithInfo(x.id).length;
  dropInfo(x);
  save(); render();
  offerUndo(`Deleted the note “${esc(infoTitle(x))}”${on ? `, also taken off ${on} task${on === 1 ? "" : "s"}` : ""}.`, snapshot);
}

// ---------- from one to the other ----------

// a task becomes a note: its text (ticked subtasks put back in it), tags,
// links, contacts and board. What only a task has is dropped, and said.
function taskToInfo(n) {
  const snapshot = JSON.stringify(ws);
  const lost = [n.due && "due", n.deadline && "deadline", n.repeat && "repeat", n.waitingFor && "waiting for",
    (depsOf(n).length || dependentsOf(n).length) && "dependencies", infosOf(n).length && "attached notes"].filter(Boolean);
  makeInfo({ boardId: n.boardId, title: n.title, body: MD.withTicks(n.body, n.doneTicks || []), tags: (n.tags || []).filter(infoTag),
    links: [...(n.links || [])], contacts: [...(n.contacts || [])], created: n.created || nowSec() });
  for (const d of dependentsOf(n)) { d.deps = d.deps.filter(id => id !== n.id); if (!d.deps.length) delete d.deps; }
  ws.notes = ws.notes.filter(y => y !== n);
  save(); render();
  offerUndo(`“${esc(n.title || "Task")}” is now in Notes.${lost.length ? ` Not kept: ${lost.join(", ")}.` : ""}`, snapshot);
}
// a new task with a note's text, tags, links and contacts; the note stays,
// attached to it. Asks which board when the note is on none
function taskFromInfo(x, anchor) {
  const make = b => newNote(b, null, { title: x.title, body: x.body, tags: [...(x.tags || [])], links: [...(x.links || [])], contacts: [...(x.contacts || [])], notes: [x.id] });
  const own = boardOf(x), boards = ws.boards.filter(b => !asleep(b));
  if (own && !asleep(own)) { make(own); return; }
  if (!boards.length) { toast("Make a board on the Board view first."); return; }
  if (boards.length === 1) { make(boards[0]); return; }
  popMenu(anchor, `<div class="menu-label">New task on</div>${boards.map(b =>
    `<button data-board="${b.id}"><span class="gdot" style="background:${b.color}"></span>${esc(b.name)}</button>`).join("")}`,
    d => { const b = boardById(d.board); if (b) make(b); });
}

// ---------- the Notes view ----------

const infoFilter = { q: "", board: "", tags: {} };   // board: "" all, "none" on no board
const infoFiltered = () => !!(infoFilter.q.trim() || infoFilter.board || Object.keys(infoFilter.tags).length);
function infoMatches(x) {
  if (infoFilter.board && (infoFilter.board === "none" ? x.boardId : x.boardId !== infoFilter.board)) return false;
  for (const [t, mode] of Object.entries(infoFilter.tags)) if ((x.tags || []).includes(t) !== (mode === 1)) return false;
  const hay = infoText(x);
  return infoFilter.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
}
function renderInfoFilters(shown, all) {
  if ($("#inSearch").value !== infoFilter.q) $("#inSearch").value = infoFilter.q;
  $("#inBoard").innerHTML = `<option value="">All boards</option><option value="none">On no board</option>${boardOptions(infoFilter.board)}`;
  $("#inBoard").value = infoFilter.board;
  const used = new Set(all.flatMap(x => x.tags || []));
  $("#inTags").innerHTML = ws.tags.filter(t => used.has(t.name) || infoFilter.tags[t.name]).map(t => {
    const mode = infoFilter.tags[t.name];
    const title = mode === 1 ? "showing only notes with this tag - click to hide them instead" : mode === -1 ? "hiding notes with this tag - click to clear" : "click: only notes with this tag";
    return `<button class="ftag ${mode === 1 ? "inc" : mode === -1 ? "exc" : ""}" data-tag="${esc(t.name)}" style="--tc:${t.color}" title="${title}"><span class="sw"></span>${esc(t.name)}</button>`;
  }).join("");
  $("#inSort").innerHTML = INFO_SORTS.map(k => `<option value="${k}">Sort: ${SORTS[k]}</option>`).join("");
  $("#inSort").value = infoOrder();
  // remembered, like the tasks' filters
  if (JSON.stringify(infoFilter) !== JSON.stringify(vopt("inFilter", { q: "", board: "", tags: {} }))) setVopt("inFilter", structuredClone(infoFilter));
  renderOutOfSight();
  $("#inClear").hidden = !infoFiltered();
  $("#inLayout").value = infoBoards() ? "boards" : "grid";
  $("#inCols").value = String(vopt("inCols", ""));
  $("#inColsWrap").hidden = infoBoards() && !infoFilter.board;   // the boards have one each
  $("#inCount").textContent = `${shown === all.length ? "" : `${shown} of `}${all.length} note${all.length === 1 ? "" : "s"}`;
}
document.getElementById("inSearch").addEventListener("input", e => { infoFilter.q = e.target.value; renderMain(); });
document.getElementById("inBoard").addEventListener("change", e => { infoFilter.board = e.target.value; renderMain(); });
for (const k of ["inLayout", "inCols", "inSort"]) document.getElementById(k).addEventListener("change", e => { setVopt(k, e.target.value); renderMain(); });
document.getElementById("inClear").addEventListener("click", () => { Object.assign(infoFilter, { q: "", board: "", tags: {} }); renderMain(); });
document.getElementById("inTags").addEventListener("click", e => {
  const t = e.target.closest(".ftag")?.dataset.tag; if (!t) return;
  const m = infoFilter.tags[t];
  if (!m) infoFilter.tags[t] = 1; else if (m === 1) infoFilter.tags[t] = -1; else delete infoFilter.tags[t];
  renderMain();
});

function infoCard(x, { showBoard = true } = {}) {
  const b = boardOf(x), on = tasksWithInfo(x.id).length;
  return `<div class="tpl-card in-card ${x.pinned ? "pinned" : ""}" data-info="${x.id}" tabindex="0" draggable="true" title="Drag to move it">
    <div class="in-head"><div class="title">${esc(infoTitle(x))}</div>
      <button class="ghost icon in-pin ${x.pinned ? "on" : ""}" data-iact="pin" title="${x.pinned ? "Unpin" : "Pin to the top"}">${ICON.pin}</button>
      <button class="ghost icon" data-iact="menu" title="Note menu">${ICON.more}</button></div>
    ${(x.body || "").trim() ? `<div class="body md">${noteMd(x, true)}</div>` : ""}
    ${(x.tags || []).length ? `<div class="meta">${tagPills(x)}</div>` : ""}
    ${attachRow(x)}
    <div class="in-foot">${b && showBoard ? `<span class="in-board">${infoDot(x)}${esc(b.name)}</span>` : ""}${on ? `<span class="nlinks" title="Attached to ${on} task${on === 1 ? "" : "s"}">${ICON.tasks}${on}</span>` : ""}
      <span class="spacer"></span><span title="last edited">${ago(x.updated)}</span></div>
  </div>`;
}
// Two layouts: Boards, the same groups and boards as the tasks', each with its
// notes (and the notes on no board above them), or Grid, all in one grid
const infoBoards = () => vopt("inLayout", "boards") !== "grid";
const infoGrid = (list, opts) => `<div class="tpl-grid in-grid">${list.map(x => infoCard(x, opts)).join("")}</div>`;
// a board with its notes. Shown alone it has the whole width, so its notes
// pack into columns
function infoColumn(b, all, shown, alone) {
  const total = all.filter(x => x.boardId === b.id).length, list = shown.filter(x => x.boardId === b.id);
  return `<section class="column in-col" data-board="${b.id}" style="--pc:${b.color || "var(--border)"}">
    <div class="col-head" ${alone ? "" : `title="drag to move the board"`}>
      <span class="grip">${ICON.grip}</span>
      <span class="dot"></span>
      <h2 title="click to rename">${esc(b.name)}</h2><span class="spacer"></span>
      <span class="n">${list.length === total ? total : `${list.length}/${total}`}</span>
      <button class="ghost icon" data-iact="new" title="Add a note to this board">${ICON.plusSm}</button>
      <button class="ghost icon" data-act="board-menu" title="Board menu">${ICON.more}</button>
      ${alone ? "" : foldBtn}
    </div>
    ${alone && list.length ? infoGrid(list, { showBoard: false })
      : `<div class="in-list">${list.map(x => infoCard(x, { showBoard: false })).join("") || `<div class="lane-empty">${total ? "No notes match" : "No notes yet"}</div>`}</div>`}
  </section>`;
}
function infoBoardsHtml(all, shown) {
  const only = boardById(infoFilter.board) || null;
  const loose = only ? [] : shown.filter(x => !x.boardId);
  const groups = infoFilter.board === "none" ? [] : only ? [group(only.groupId)] : placed(ws.groups.filter(g => !g.hibernated));
  const folded = isFolded("inLoose") && !infoFilter.board;
  return `<div class="canvas ${only ? "in-only" : ""}">
    ${infoFilter.board || !ws.boards.length ? "" : addGroupBtn}
    ${loose.length ? `<section class="in-loose ${folded ? "folded" : ""}">
      <div class="in-loose-head" data-iact="fold-loose" title="Notes on no board · drag one onto a board to put it there">
        <h3>On no board</h3><span class="n">${loose.length}</span><span class="spacer"></span><span class="arrow">${ICON.chevron}</span></div>
      ${folded ? "" : infoGrid(loose)}</section>`
      : infoFilter.board === "none" ? `<div class="lane-empty">${all.some(x => !x.boardId) ? "No notes match." : "Every note is on a board."}</div>` : ""}
    ${groups.map(g => groupHtml(g, only, {
      unit: "notes", column: b => infoColumn(b, all, shown, !!only), count: b => shown.filter(x => x.boardId === b.id).length,
    })).join("")}${infoFilter.board || ws.boards.length ? "" : noBoardsHtml("notes")}</div>`;
}
function renderInfos(main) {
  const gone = boardById(infoFilter.board);
  if (infoFilter.board && infoFilter.board !== "none" && (!gone || asleep(gone))) infoFilter.board = "";
  for (const t of Object.keys(infoFilter.tags)) if (!ws.tags.some(y => y.name === t)) delete infoFilter.tags[t];
  const all = ws.infoNotes.filter(infoAwake), shown = infoInOrder(all.filter(infoMatches));
  renderInfoFilters(shown.length, all);
  const boards = infoBoards();
  keepScroll(main, () => {
    main.innerHTML = boards ? infoBoardsHtml(all, shown) : `<div class="vwrap inv">
      ${shown.length ? infoGrid(shown)
        : all.length ? `<div class="lane-empty">No notes match.</div>`
        : `<div class="tpl-empty"><b>No notes yet.</b><div class="muted">Keep things here that aren't something to do. A note can have tags, links, files and contacts, sit on a board or on none, and be attached to tasks.</div></div>`}
    </div>`;
  });
  packInfos(main.querySelector(".in-grid"));
  $("#addGroupBtn")?.addEventListener("click", addGroup);
  $("#firstBoard")?.addEventListener("click", () => addBoard());
}

// ---- Keep-style packing ----
// The grid has short rows: each card spans as many as its height needs, so
// the next card goes up under the shortest column instead of waiting for
// the row to end. A note whose table or code is wider than a column spans
// as many columns as it needs (all of them at most).
const PACK_ROW = 4, PACK_GAP = 12;
let packObs = null;
function packInfos(grid) {
  packObs?.disconnect();
  if (!grid) return;
  packObs = new ResizeObserver(() => packLayout(grid));
  packObs.observe(grid);
  for (const c of grid.children) packObs.observe(c);
  packLayout(grid);
}
function packLayout(grid) {
  if (!grid.isConnected) return;
  // a chosen number of columns, fewer when the window is too narrow for them
  const want = +vopt("inCols", "") || 0;
  const fit = Math.max(1, Math.min(want, Math.floor((grid.clientWidth + PACK_GAP) / (180 + PACK_GAP))));
  const tpl = want ? `repeat(${fit}, minmax(0, 1fr))` : "";
  if (grid.style.gridTemplateColumns !== tpl) grid.style.gridTemplateColumns = tpl;
  const tracks = getComputedStyle(grid).gridTemplateColumns.split(" ");
  const cols = tracks.length, colW = parseFloat(tracks[0]) || 0;
  const cards = [...grid.children];
  // reads first, then writes, so the layout is worked out once
  const spans = cards.map(c => {
    const body = c.querySelector(".body.md");
    if (!body || cols < 2) return 1;
    let need = 0;
    for (const t of body.querySelectorAll(".md-table table")) {
      const w = t.style.width;
      t.style.width = "max-content";
      need = Math.max(need, t.offsetWidth);
      t.style.width = w;
    }
    for (const code of body.querySelectorAll("pre > code")) {
      const cs = getComputedStyle(code.parentElement);
      need = Math.max(need, code.getBoundingClientRect().width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight));
    }
    if (!need) return 1;
    const cardW = need + c.offsetWidth - body.clientWidth;   // plus the card's padding and border
    return Math.max(1, Math.min(cols, Math.ceil((cardW + PACK_GAP) / (colW + PACK_GAP))));
  });
  cards.forEach((c, i) => { c.style.gridColumnEnd = spans[i] > 1 ? `span ${spans[i]}` : ""; });
  const heights = cards.map(c => c.getBoundingClientRect().height);
  cards.forEach((c, i) => { c.style.gridRowEnd = `span ${Math.ceil((heights[i] + PACK_GAP) / PACK_ROW)}`; });
}
// ---- dragging notes to put them in order ----
// The dragged note moves among the others as it goes, as in Keep; dropping
// keeps that order. Pinned notes stay among the pinned ones.
// On the boards a line shows where it will land instead, as for tasks, and a
// note can go to another board, or to none.
let infoDrag = null;   // { el, grid }; grid is null when it comes from a board's list
document.getElementById("main").addEventListener("dragstart", e => {
  if (ui.view !== "notes" || e.target.closest?.(".lnk-wrap, .ct-wrap, .nt-wrap, a, button, input, select")) return;
  const el = e.target.closest?.(".in-grid > .in-card, .in-list > .in-card");
  if (!el) return;
  infoDrag = { el, grid: el.closest(".in-grid") };
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", el.dataset.info);
  setTimeout(() => {   // the drag image is taken first
    el.classList.add("dragging");
    // a place to take it off its board, in reach wherever the page is scrolled
    if (infoDrag && infoBoards() && info(el.dataset.info)?.boardId)
      document.getElementById("main").insertAdjacentHTML("beforeend", `<div class="in-loose in-off">Drop here to take it off its board</div>`);
  });
});
// where a note dragged on the boards would land: { el, boardId, list, before }.
// null over the grid it came from, which orders itself as it's dragged
function infoDropAt(e) {
  if (!infoBoards()) return null;
  const loose = e.target.closest?.(".in-loose");
  if (loose) return infoDrag.grid && loose.contains(infoDrag.grid) ? null : { el: loose, boardId: null };
  // a collapsed board takes it too, on its chip
  const chip = foldChip(e);
  if (chip) return { el: chip, boardId: chip.dataset.unfold };
  const col = dropCol(e), list = col?.querySelector(".in-list");
  if (!list) return null;
  if (infoOrder() !== "manual") return { el: col, boardId: col.dataset.board };   // the sort says where on the board
  // among the notes pinned like it: pinned ones stay on top
  const pinned = infoDrag.el.classList.contains("pinned");
  const cards = [...list.querySelectorAll(":scope > .in-card:not(.dragging)")];
  const before = cards.find(c => {
    if (c.classList.contains("pinned") !== pinned) return pinned;   // a pinned one goes before the first that isn't
    const r = c.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2;
  }) || null;
  return { el: col, boardId: col.dataset.board, list, before };
}
// put note x on a board (or none), before another note or after that board's last
function moveInfo(x, boardId, before) {
  const all = infoSorted(ws.infoNotes).filter(y => y !== x);
  let at = before ? all.indexOf(before) : all.findLastIndex(y => (y.boardId || null) === boardId) + 1;
  if (at < 0) at = 0;
  all.splice(at, 0, x);
  all.forEach((y, i) => { y.order = i; });
  if ((x.boardId || null) !== boardId) { x.boardId = boardId; x.updated = nowSec(); }
}
// the up and down arrows on a note (views.js), as on tasks: one place among
// the notes shown around it, in manual order
const INFO_LISTS = ".in-grid, .in-list";
const canSwapInfos = (a, b) => !!a && !!b && infoOrder() === "manual" && !!a.pinned === !!b.pinned;
// returns the note's element after the render, or null if it can't move
function stepInfo(el, dir) {
  const list = el.parentElement, els = [...list.querySelectorAll(":scope > .in-card")];
  const x = info(el.dataset.info), y = info(els[els.indexOf(el) + dir]?.dataset.info);
  if (!canSwapInfos(x, y)) return null;
  const all = infoSorted(ws.infoNotes).filter(z => z !== x);
  all.splice(all.indexOf(y) + (dir > 0 ? 1 : 0), 0, x);
  all.forEach((z, i) => { z.order = i; });
  save(); render();
  return document.querySelector(`#main .in-card[data-info="${x.id}"]`);
}
document.getElementById("main").addEventListener("dragover", e => {
  if (!infoDrag) return;
  clearDropMarks();
  openForDrag(e);
  const at = infoDropAt(e);
  if (!at && !infoDrag.grid) return;   // off every board: nowhere to drop it
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  if (at) {
    if (!at.list) { at.el.classList.add("drag-over-col"); return; }
    const line = document.createElement("div");
    line.className = "drop-line";
    at.list.insertBefore(line, at.before);
    return;
  }
  if (infoOrder() !== "manual") return;   // sorted: nothing to put in order by hand
  const over = e.target.closest?.(".in-grid > .in-card");
  const { el, grid } = infoDrag;
  if (!over || over === el || over.parentElement !== grid || over.classList.contains("pinned") !== el.classList.contains("pinned")) return;
  const cards = [...grid.children];
  // moving forward: after the note it's over; back: before it
  grid.insertBefore(el, cards.indexOf(el) < cards.indexOf(over) ? over.nextSibling : over);
  packLayout(grid);
});
document.getElementById("main").addEventListener("drop", e => {
  if (!infoDrag) return;
  e.preventDefault();
  const at = infoDropAt(e);
  clearDropMarks();
  if (at) {
    const x = info(infoDrag.el.dataset.info);
    infoDrag = null;
    if (x && (at.list || (x.boardId || null) !== at.boardId)) { moveInfo(x, at.boardId, info(at.before?.dataset.info)); save(); }
    render();
    return;
  }
  if (!infoDrag.grid || infoOrder() !== "manual") { infoDrag = null; renderMain(); return; }
  // the shown notes take the places they had in the whole order, in their new order
  const shown = [...infoDrag.grid.children].map(c => info(c.dataset.info)).filter(Boolean);
  const all = infoSorted(ws.infoNotes), slots = new Set(shown);
  let k = 0;
  all.map(x => (slots.has(x) ? shown[k++] : x)).forEach((x, i) => { x.order = i; });
  infoDrag = null;
  save(); renderMain();
});
document.getElementById("main").addEventListener("dragend", () => {
  if (!infoDrag) return;
  infoDrag = null;   // let go somewhere else: back as it was
  clearDropMarks();
  renderMain();
});

// a new note takes what the filters show, so it doesn't vanish from them, and
// the board it was added on
function newInfo(b = null) {
  const x = makeInfo({ boardId: (b || boardById(infoFilter.board))?.id || null, tags: Object.keys(infoFilter.tags).filter(t => infoFilter.tags[t] === 1) });
  save(); render();
  openInfo(x, { fresh: true });
}
function pinInfo(x) { if (x.pinned) delete x.pinned; else x.pinned = true; save(); }

// one line, under a link in the Links view
const infoRow = x => `<div class="crow in-row" data-info="${x.id}" title="Open this note">
    ${ICON.note}<span class="t"><span class="tt">${esc(infoTitle(x))}</span></span>
    ${boardOf(x) ? `<span class="where-chip">${infoDot(x)}${esc(boardOf(x).name)}</span>` : ""}
    <span class="rmeta">${tagPills(x)}</span></div>`;

document.addEventListener("click", e => {
  const act = e.target.closest?.("#main [data-iact]");
  if (act?.dataset.iact === "new") { newInfo(boardById(act.closest(".column")?.dataset.board)); return; }
  if (act?.dataset.iact === "fold-loose") { toggleFold("inLoose"); renderMain(); return; }
  const x = info(e.target.closest?.("#main [data-info]")?.dataset.info);
  if (!x || e.target.closest("a, input")) return;
  if (act?.dataset.iact === "pin") { pinInfo(x); renderMain(); }
  else if (act) infoMenu(x, act);
  else openInfo(x);
});
document.addEventListener("contextmenu", e => {
  const x = info(e.target.closest?.("#main [data-info]")?.dataset.info);
  if (!x || e.target.closest("a, input, textarea")) return;
  e.preventDefault();
  infoMenu(x, { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) });
});

function infoMenu(x, anchor) {
  // the card is drawn again while the menu is open: keep the place
  const r = anchor.getBoundingClientRect(), at = { getBoundingClientRect: () => ({ left: r.left, bottom: r.bottom }) };
  const tags = ws.tags.filter(t => infoTag(t.name));
  popMenu(at, `
    <button data-m="open">${ICON.edit} Open</button>
    ${aiMenuItem()}
    <button data-m="pin">${ICON.pin} ${x.pinned ? "Unpin" : "Pin to the top"}</button>
    <button data-m="task" title="A new task with this note's text, tags, links and contacts. The note stays, attached to it">${ICON.tasks} Make a task from it</button>
    <button data-m="where">${ICON.chevron} Move to board…</button>
    ${profileMenuItem()}
    <button data-m="links">${ICON.link} Add link or file…</button>
    <button data-m="contacts">${ICON.users} Add contact or list…</button>
    ${taskEmails(x).length ? `<button data-m="email">${ICON.mail} Email contacts…</button>` : ""}
    ${tags.length ? `<hr><div class="menu-label">Tags</div>
    <div class="menu-chips tag-pick">${tags.map(t => `<button class="pill ${(x.tags || []).includes(t.name) ? "on" : ""}" data-tag="${esc(t.name)}" style="--tc:${t.color}">${esc(t.name)}</button>`).join("")}</div>` : ""}
    <hr><button data-m="delete" class="danger">${ICON.x} Delete</button>`, d => {
    if (d.tag !== undefined) {
      x.tags = (x.tags || []).includes(d.tag) ? x.tags.filter(t => t !== d.tag) : [...(x.tags || []), d.tag];
      x.updated = nowSec(); save(); render();
      infoMenu(x, at);
      return;
    }
    switch (d.m) {
      case "open": openInfo(x); break;
      case "ai": askAI("note", x.id, infoTitle(x)); break;
      case "pin": pinInfo(x); render(); break;
      case "task": taskFromInfo(x, at); break;
      case "where": case "links": openInfo(x, { panel: d.m }); break;
      case "contacts": contactPickMenu(x, at); break;
      case "email": taskEmailMenu(x, at); break;
      case "delete": deleteInfo(x); break;
      case "profile": toProfile("note", x.id, infoTitle(x), boardOf(x)?.name); break;
    }
  });
}

// ---------- a note opened ----------
// Laid out and saved like a task (openNote), with what a note has.
// back: what to open again once it's closed (the task it was opened from)
function openInfo(x, { panel = null, fresh = false, back = null } = {}) {
  if (!x) return;
  x.body ||= ""; x.tags ||= []; x.links ||= []; x.contacts ||= [];
  const o = modal(`
    <button class="ghost icon in-pin" id="iPin"></button>
    <button class="ne-where" data-open="where" title="Move to a board, or to none"></button>
    <div class="ne-panel" data-panel="where" hidden><label class="f">Board<select id="iBoard"><option value="">— none</option>${boardOptions(x.boardId)}</select></label></div>
    <div class="md-bar" id="iBar">${MD_BAR.map(k => k ? `<button type="button" data-md="${k.k}" title="${k.k === "task" ? "Checkbox" : k.t}">${k.i}</button>` : `<span class="sep"></span>`).join("")}</div>
    <textarea class="ne-src" id="iSrc" placeholder="# Title" spellcheck="true"></textarea>
    <div class="ne-preview ${settings.previewClosed ? "closed" : ""}" id="iPreview">
      <button class="ne-preview-head" id="iPreviewHead" title="Show or hide the preview"><span class="arrow">${ICON.chevron}</span>Preview</button>
      <div class="ne-view md" id="iView"></div>
    </div>
    <div class="nv-meta ne-meta" id="iMeta"></div>
    <div class="ne-panel" data-panel="tags" hidden><div class="tag-pick" id="nTags"></div></div>
    <div class="ne-panel" data-panel="links" hidden>${linkPanelHtml()}
      <label class="tpl-home" id="iHome">New links and files are kept in the Links of <select id="iHomeBoard">${boardOptions(newTaskBoard()?.id)}</select></label>
    </div>
    <div class="ne-panel" data-panel="contacts" hidden>${contactPanelHtml()}</div>
    <div class="section-f" id="iLinkSec"><span class="lbl">Links</span><div class="nv-links" id="iLinkChips"></div></div>
    <div class="section-f" id="nCtSec"><span class="lbl ct-lbl">Contacts<button class="ghost ct-mail" id="nCtMail" title="Email everyone on this note">${ICON.mail} Email all…</button></span><div class="nv-links" id="nCtChips"></div></div>
    <div class="section-f" id="iTaskSec"><span class="lbl">Attached to</span><div class="nv-links" id="iTasks"></div></div>
    <div class="foot">
      <span class="hint">created ${ago(x.created)}${x.updated && x.updated !== x.created ? ` · edited ${ago(x.updated)}` : ""}</span>
      <div class="spacer"></div><button class="danger" id="iDelete">Delete</button><button id="iTask" title="A new task with this note's text, tags, links and contacts. The note stays, attached to it">${ICON.tasks} Make a task</button><button class="primary" id="iClose">${back ? "Back to the task" : "Close"}</button></div>`, "note-view note-edit");
  const touch = () => { x.updated = nowSec(); save(); };

  // one panel open at a time; the chip that opened it stays lit
  let open = null;
  const showPanel = name => {
    open = open === name ? null : name;
    $$(".ne-panel", o).forEach(p => { p.hidden = p.dataset.panel !== open; });
    $$("[data-open]", o).forEach(b => b.classList.toggle("on", b.dataset.open === open));
    if (open) $(`.ne-panel[data-panel="${open}"]`, o).querySelector("input:not([style*='none']), select")?.focus();
  };
  o.addEventListener("keydown", e => {
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); showPanel(open); }
  });

  const renderPin = () => {
    $("#iPin", o).innerHTML = ICON.pin;
    $("#iPin", o).title = x.pinned ? "Unpin" : "Pin to the top";
    $("#iPin", o).classList.toggle("on", !!x.pinned);
  };
  const renderWhere = () => {
    $(".ne-where", o).innerHTML = `${infoDot(x)}${esc(boardOf(x)?.name || "On no board")}${ICON.chevron}`;
    $("#iHome", o).hidden = !!boardOf(x);
  };
  const renderMeta = () => {
    $("#iMeta", o).innerHTML = x.tags.map(t => `<button class="pill ne-chip" data-open="tags" style="--tc:${tagInfo(t).color}">${esc(t)}${tagX(t)}</button>`).join("")
      + `<button class="ne-add" data-open="tags">${ICON.plusSm} tag</button><button class="ne-add" data-open="links">${ICON.plusSm} link</button><button class="ne-add" data-open="contacts">${ICON.plusSm} contact</button>`
      + `<button class="ne-add" data-add-script title="A script that runs on this computer, with its output shown in the note">${ICON.plusSm} script</button>`;
    $$("[data-open]", $("#iMeta", o)).forEach(b => b.classList.toggle("on", b.dataset.open === open));
  };
  const renderTags = () => {
    $("#nTags", o).innerHTML = ws.tags.filter(t => infoTag(t.name)).map(t => `<button class="pill ${x.tags.includes(t.name) ? "on" : ""}" data-tag="${esc(t.name)}" style="--tc:${t.color}">${esc(t.name)}${x.tags.includes(t.name) ? tagX() : ""}</button>`).join("")
      + `<input type="text" id="nNewTag" placeholder="+ new tag">`;
  };
  const renderLinkChips = () => {
    const html = linkChips(x);
    $("#iLinkChips", o).innerHTML = html;
    $("#iLinkSec", o).hidden = !html;
  };
  const renderTasks = () => {
    const on = tasksWithInfo(x.id);
    $("#iTasks", o).innerHTML = on.map(n => `<span class="dchip ${isDone(n) ? "done" : ""}"><button class="dgo" data-goto="${n.id}" title="Open this task">${infoDot(n)}<span class="dt">${esc(n.title || "(untitled)")}</span>${isDone(n) ? ICON.check : ""}</button>`
      + `<button class="dx" data-unnote="${n.id}" title="Take the note off this task">${ICON.x}</button></span>`).join("");
    $("#iTaskSec", o).hidden = !on.length;
  };
  renderPin(); renderWhere(); renderMeta(); renderTags(); renderLinkChips(); renderTasks();

  // the text, first line the title, and its preview
  const view = $("#iView", o), src = $("#iSrc", o);
  const renderView = () => { view.innerHTML = `<h1 class="nv-title">${esc(infoTitle(x))}</h1>${noteMd(x)}`; };
  const fit = () => { src.style.height = "auto"; src.style.height = `${src.scrollHeight + 2}px`; };
  src.value = noteSource(x);
  requestAnimationFrame(fit);
  renderView();
  readView(o, { reading: !fresh && !panel, onEdit: () => { fit(); if (!panel) src.focus(); }, ai: !fresh && { kind: "note", id: x.id, label: () => infoTitle(x) } });
  if (fresh) { src.focus(); src.setSelectionRange(src.value.length, src.value.length); }
  src.oninput = () => { Object.assign(x, parseSource(src.value)); fit(); renderView(); touch(); };
  const bar = $("#iBar", o);
  bar.addEventListener("mousedown", e => e.preventDefault());
  bar.addEventListener("click", e => { const k = e.target.closest("[data-md]")?.dataset.md; if (k) { src.focus(); mdFormat(src, k); } });
  src.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const k = { b: "bold", i: "italic" }[e.key.toLowerCase()];
    if (k) { e.preventDefault(); mdFormat(src, k); }
  });
  $("#iPreviewHead", o).onclick = () => {
    settings.previewClosed = !settings.previewClosed;
    $("#iPreview", o).classList.toggle("closed", settings.previewClosed);
    saveSettings();
  };
  // a box in a note is only ticked: it stays in the text and counts nowhere
  view.addEventListener("click", e => {
    const box = e.target.closest("input.md-task"); if (!box) return;
    e.preventDefault();
    x.body = MD.toggleTask(x.body, +box.dataset.line);
    const at = src.selectionStart;
    src.value = noteSource(x);
    src.setSelectionRange(at, at);
    touch(); renderView();
  });

  $("#iPin", o).onclick = () => { pinInfo(x); renderPin(); };
  const drawLinks = linkPanel(x, o, () => { touch(); renderLinkChips(); }, () => boardOf(x) || (o.isConnected ? boardById($("#iHomeBoard", o)?.value) : null));
  if (!ws.boards.some(b => !asleep(b))) $("#iHome", o).textContent = "Links and files are kept on boards: make a board first to add new ones.";
  $("#iHomeBoard", o)?.addEventListener("change", drawLinks);
  $("#iBoard", o).onchange = e => { x.boardId = e.target.value || null; renderWhere(); drawLinks(); touch(); };
  const drawContacts = contactPanel(x, o, touch);
  o._refresh = () => { renderLinkChips(); drawLinks(); drawContacts(); };

  const setTags = tags => { x.tags = tags; touch(); renderTags(); renderMeta(); };
  $("#nTags", o).addEventListener("click", e => {
    const t = e.target.closest("[data-tag]")?.dataset.tag; if (!t) return;
    setTags(x.tags.includes(t) ? x.tags.filter(y => y !== t) : [...x.tags, t]);
  });
  $("#nTags", o).addEventListener("keydown", e => {
    if (e.target.id !== "nNewTag" || e.key !== "Enter") return;
    e.preventDefault();
    const t = e.target.value.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
    if (!t) return;
    if (!infoTag(t)) { toast(`“${esc(t)}” is a tag for tasks only.`); return; }
    ensureTags([t]);
    setTags([...new Set([...x.tags, t])]);
    $("#nNewTag", o).focus();
  });

  // a block for a script, at the end, with the cursor in it
  const addScript = () => {
    const text = src.value.trimEnd(), start = "\n\n```bash run\n";
    src.value = `${text}${start}\n\`\`\`\n`;
    src.focus();
    src.setSelectionRange(text.length + start.length, text.length + start.length);
    src.oninput();
  };
  o.addEventListener("click", e => {
    if (e.target.closest("[data-add-script]")) { addScript(); return; }
    const un = e.target.closest("[data-untag]"), off = e.target.closest("[data-unnote]"), go = e.target.closest("[data-goto]"), b = e.target.closest("[data-open]");
    if (un) setTags(x.tags.filter(t => t !== un.dataset.untag));
    else if (off) { const n = note(off.dataset.unnote); if (n) { detachInfo(n, x.id); n.updated = nowSec(); save(); renderTasks(); } }
    else if (go) { const n = note(go.dataset.goto); leave(); openNote(n); }
    else if (b) showPanel(b.dataset.open);
  });

  // closed while still empty, a new note is dropped again
  const leave = () => {
    closeModal();
    if (fresh && !x.title.trim() && !x.body.trim() && !x.links.length && !x.contacts.length && isInfo(x)) { dropInfo(x); save(); }
    render();
  };
  o._close = () => { leave(); back?.(); };
  $("#iClose", o).onclick = o._close;
  $("#iDelete", o).onclick = () => { closeModal(); deleteInfo(x); };
  $("#iTask", o).hidden = fresh;   // a new note doesn't need turning into a task yet
  $("#iTask", o).onclick = e => {
    // the board menu, if it asks, opens where the button was
    const r = e.currentTarget.getBoundingClientRect();
    leave();
    if (isInfo(x)) taskFromInfo(x, { getBoundingClientRect: () => r });
  };
  if (panel) showPanel(panel);
}

// ---------- notes on tasks ----------

// on a card: a click opens the note, a right-click can take it off the task
const infoChipList = n => infosOf(n).map(x =>
  `<span class="nt-wrap" draggable="true" data-nt="${x.id}" data-nt-task="${n.id}" title="Open this note · drag onto another task to add it there too">${ICON.note}<span class="nt-n">${esc(infoTitle(x))}</span></span>`);
document.addEventListener("click", e => {
  const x = info(e.target.closest?.(".nt-wrap")?.dataset.nt); if (!x) return;
  e.preventDefault(); e.stopPropagation();
  openInfo(x);
}, true);
document.addEventListener("contextmenu", e => {
  const el = e.target.closest?.(".nt-wrap"), x = info(el?.dataset.nt), n = note(el?.dataset.ntTask);
  if (!x || !n) return;
  e.preventDefault(); e.stopPropagation();
  popMenu(el, `<div class="menu-label">${esc(infoTitle(x))}</div><button data-m="open">${ICON.edit} Open</button>
    <hr><button data-m="remove" class="danger">${ICON.x} Remove from task</button>`, d => {
    if (d.m === "open") { openInfo(x); return; }
    const snapshot = JSON.stringify(ws);
    detachInfo(n, x.id); n.updated = nowSec();
    save(); render();
    offerUndo(`Took “${esc(infoTitle(x))}” off “${esc(n.title || "task")}”. It's still in Notes.`, snapshot);
  });
}, true);

// the "notes" panel of an open task, and its Notes section
const infoPanelHtml = () => `
      <input type="search" id="nNtFilter" placeholder="filter notes…">
      <div class="link-pick" id="nNtPick"></div>
      <div class="row"><input type="text" id="nNtTitle" placeholder="new note: title" style="flex:1"><button id="nNtAdd">Add & open</button></div>
`;
function infoPanel(n, o, touch, fresh) {
  const filter = $("#nNtFilter", o), pick = $("#nNtPick", o), chips = $("#nNtChips", o);
  const renderChips = () => {
    const mine = infosOf(n);
    chips.innerHTML = mine.map(x => `<span class="dchip in-chip"><button class="dgo" data-open-info="${x.id}" title="Open this note">${ICON.note}<span class="dt">${esc(infoTitle(x))}</span></button>`
      + `<button class="dx" data-off-info="${x.id}" title="Take it off this task">${ICON.x}</button></span>`).join("");
    $("#nNtSec", o).hidden = !mine.length;
  };
  const renderPick = () => {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean), mine = new Set(n.notes || []);
    // this board's first
    const items = infoSorted(ws.infoNotes.filter(x => (mine.has(x.id) || infoAwake(x)) && words.every(w => infoText(x).includes(w))))
      .sort((a, b) => (b.boardId === n.boardId) - (a.boardId === n.boardId));
    pick.innerHTML = items.map(x => `<label><input type="checkbox" data-nt-pick="${x.id}" ${mine.has(x.id) ? "checked" : ""}>${ICON.note}${esc(infoTitle(x))} <span class="u">${esc(boardOf(x)?.name || "")}</span></label>`).join("")
      || `<div class="none">${ws.infoNotes.length ? "no match" : "No notes yet — add one below."}</div>`;
  };
  filter.style.display = ws.infoNotes.length > 8 ? "" : "none";
  filter.oninput = renderPick;
  pick.onchange = e => {
    const id = e.target.dataset.ntPick; if (!id) return;
    e.target.checked ? attachInfo(n, id) : detachInfo(n, id);
    touch(); renderChips();
  };
  const go = (x, opts) => { o._close(); openInfo(x, { ...opts, back: () => openNote(note(n.id), { fresh }) }); };
  const add = () => {
    const x = makeInfo({ title: $("#nNtTitle", o).value.trim(), boardId: n.boardId });
    attachInfo(n, x.id); touch();
    go(x, { fresh: true });
  };
  $("#nNtAdd", o).onclick = add;
  $("#nNtTitle", o).onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } };
  chips.addEventListener("click", e => {
    const op = e.target.closest("[data-open-info]"), off = e.target.closest("[data-off-info]");
    if (op) go(info(op.dataset.openInfo));
    else if (off) { detachInfo(n, off.dataset.offInfo); touch(); renderChips(); renderPick(); }
  });
  renderChips(); renderPick();
}
