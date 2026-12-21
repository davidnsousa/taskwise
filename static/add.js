// The popup of `taskwise --add` (capture.py): the text selected in some app,
// to add as a task, a note, contacts or a link, or to ask Claude about. What
// it is likely to be is guessed from the text. It talks to the server on its
// own (/api/add, /api/chat): the app needn't be open.
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lineIcon = (d, w = 14) => `<svg class="ic" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { x: lineIcon('<path d="M18 6 6 18M6 6l12 12"/>'), check: lineIcon('<path d="M20 6 9 17l-5-5"/>', 12), chevron: lineIcon('<path d="m9 6 6 6-6 6"/>') };
let PROFILE = "main";

(async () => {
  const KEEP = "taskwise.add";   // where the last ones went: { profile, places: { profile: { board, section, note } } }
  const kept = (() => { try { return JSON.parse(localStorage.getItem(KEEP)) || {}; } catch { return {}; } })();
  kept.places ||= {};
  const keep = () => localStorage.setItem(KEEP, JSON.stringify(kept));
  const get = async url => { const r = await fetch(url), d = await r.json(); if (!r.ok) throw new Error(d.error || `It failed (${r.status}).`); return d; };
  const say = (text = "") => { $("#err").textContent = text; };

  // hold the server up while the popup is open (see /api/alive in main.py)
  new EventSource("/api/alive");
  // the popup is a GTK window (capture.py), or a browser's where GTK is missing
  const host = window.webkit?.messageHandlers?.taskwise;
  const closePopup = () => { if (host) host.postMessage("close"); else window.close(); };
  const openInApp = url => { if (host) host.postMessage(`open ${new URL(url, location.href).href}`); else window.open(url, "_blank"); };
  // a browser that was already running ignores the size it was asked for
  if (!host && history.length === 1) try { window.resizeTo(600, Math.min(840, screen.availHeight - 60)); } catch {}

  let ws = { boards: [], groups: [], tags: [] }, kind = "task", tags = new Set(), people = [], busy = false;
  let text = "", profiles = [];
  try {
    const token = new URLSearchParams(location.search).get("c") || "";
    const [set, cap, prof] = await Promise.all([get("/api/settings"), token ? get(`/api/capture/${encodeURIComponent(token)}`) : { text: "" }, get("/api/profiles")]);
    const light = ["light", "paper", "mist"].includes(set.theme);
    document.documentElement.dataset.theme = light ? "light" : "dark";
    if (["dim", "dusk", "mist", "paper"].includes(set.theme)) document.documentElement.dataset.shade = set.theme;
    document.documentElement.style.setProperty("--ui-scale", set.scale || 1);
    text = cap.text.replace(/\r\n?/g, "\n").trim();
    profiles = prof.profiles;
    PROFILE = [kept.profile, set.profile, "main"].find(id => profiles.some(p => p.id === id));
  } catch (e) { say(e.message); }

  // ---------- what the text looks like ----------

  const one = !/\s/.test(text);
  const urlIn = text.match(/https?:\/\/[^\s<>"']+/i)?.[0].replace(/[).,;:!?\]]+$/, "") || "";
  // in running text what's around an address isn't a name
  const found = parseContacts(text).rows.map(r => ({ ...r, name: r.name.length <= 60 && r.name.split(" ").length <= 6 ? r.name : "" }));
  function guess() {
    if (!text) return "task";
    if (one && (/^(https?:\/\/|www\.)\S+$/i.test(text) || /^(~?\/)\S+/.test(text))) return "link";
    // people: every line is an address with at most a name around it
    const lines = text.split("\n").filter(l => l.trim());
    if (found.length && (/\t/.test(text) || (found.length >= lines.length - 1 && found.every(r => r.email) && text.length < found.length * 90))) return "contact";
    return "task";
  }
  // the first line is the title; a paragraph gets its start, and stays whole in the text
  function split() {
    const [first, ...rest] = text.split("\n");
    const title = first.replace(/^\s*(#+|[-*•]|\d+[.)])\s+/, "").replace(/^\[[ xX]\]\s+/, "").trim();
    if (title.length <= 120) return { title, body: rest.join("\n").trim() };
    return { title: title.slice(0, 80).replace(/\s+\S*$/, "") + "…", body: text };
  }
  {
    const { title, body } = split();
    $("#title").value = title; $("#text").value = body; $("#selText").value = text;
    $("#url").value = urlIn || (one ? text : "");
    people = found.length ? found.map(({ fields, ...p }) => ({ ...p, rows: Object.entries(fields || {}) })) : [{ name: text.length <= 60 && looksLikeName(text) ? text : "", email: "" }];
    const sum = $("#selWrap summary");
    sum.textContent = text ? `Selected text: ${text.slice(0, 200).replace(/\s+/g, " ")}` : "No text was selected. Paste some here, or just ask";
  }

  // ---------- the form ----------

  const asleep = b => !b || b.hibernated || ws.groups.find(g => g.id === b.groupId)?.hibernated;
  const awakeBoards = () => ws.boards.filter(b => !asleep(b));
  const boardById = id => ws.boards.find(b => b.id === id);
  const place = () => (kept.places[PROFILE] ||= {});
  function fillBoards() {
    const awake = awakeBoards();
    const groups = ws.groups.map(g => [g, awake.filter(b => b.groupId === g.id)]).filter(([, bs]) => bs.length);
    const free = kind === "note" ? `<option value="">No board</option>` : awake.length ? "" : `<option value="">New board “Inbox”</option>`;
    $("#board").innerHTML = free + groups.map(([g, bs]) => `<optgroup label="${esc(g.name)}">${bs.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</optgroup>`).join("");
    const last = kind === "note" ? place().note : place().board;
    $("#board").value = awake.some(b => b.id === last) ? last : kind === "note" ? "" : awake[0]?.id || "";
    fillSections();
  }
  function fillSections() {
    const b = ws.boards.find(b => b.id === $("#board").value);
    $("#section").innerHTML = `<option value="">General</option>` + (b?.sections || []).map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
    $("#section").value = b?.sections?.some(s => s.id === place().section) ? place().section : "";
    $("#section").disabled = !b?.sections?.length;
    // the board's link folders, nested ones further in
    const rows = [], fs = b?.bmFolders || [];
    const walk = (up, deep) => fs.filter(f => (f.parentId || null) === up).forEach(f => { rows.push(`<option value="${esc(f.id)}">${"\u2003".repeat(deep)}${esc(f.name)}</option>`); walk(f.id, deep + 1); });
    walk(null, 0);
    $("#folder").innerHTML = `<option value="">Top level</option>` + rows.join("");
    $("#folder").value = fs.some(f => f.id === place().folder) ? place().folder : "";
    $("#folderWrap").hidden = kind !== "link" || !rows.length;
  }
  function paintTags() {
    const list = ws.tags.filter(t => t.name !== "done" && t.name !== "waiting");   // waiting has its own option
    $("#tags").innerHTML = list.map(t => `<button type="button" data-tag="${esc(t.name)}" class="${tags.has(t.name) ? "on" : ""}" style="--tc:${esc(t.color)}" aria-pressed="${tags.has(t.name)}">${esc(t.name)}</button>`).join("")
      + `<input type="text" id="newTag" placeholder="+ new tag" aria-label="New tag">`;
  }
  function addTag() {
    const t = $("#newTag")?.value.trim().replace(/^#+/, "").trim();
    if (!t || /^(done|waiting)$/i.test(t)) return;
    const known = ws.tags.find(x => x.name.toLowerCase() === t.toLowerCase());
    if (!known) ws.tags.push({ name: t, color: "var(--accent)" });   // it gets its colour when it's saved
    tags.add(known?.name || t); paintTags();
  }

  // a due or a deadline: words, quick choices, and a month to pick from
  const days = { due: "", deadline: "" };
  const dayOf = key => Due.parse(days[key]);   // "" none, null not understood
  function dayField(root, key) {
    let month = null;
    root.innerHTML = `<div class="due-line"><input type="text" id="${key}" placeholder="next friday, 15 jan…" aria-label="${key === "due" ? "Due" : "Deadline"}"><span class="hint" data-says></span></div>
      <div class="quick">${DUE_CHIPS.map(d => `<button type="button" data-day="${d}">${d}</button>`).join("")}${key === "due" ? `<button type="button" data-before>before…</button>` : ""}<button type="button" data-cal>pick a day…</button></div><div data-month hidden></div>`;
    const input = $("input", root);
    input.value = days[key];
    const paint = () => {
      const d = dayOf(key);
      $("[data-says]", root).textContent = d ? `${(key === "due" ? Due.status(d.target) : Due.deadline(d.target)).label}, ${Due.pick(d.target).text}` : d === null ? "Not a date I know" : "";
      $$("[data-day]", root).forEach(b => b.classList.toggle("on", b.dataset.day === days[key].trim().toLowerCase()));
      $("[data-cal]", root).classList.toggle("on", !!month);
      $("[data-month]", root).hidden = !month;
      $("[data-month]", root).innerHTML = month ? calHtml(month, d?.target) : "";
      paintOpts();
    };
    const set = v => { input.value = days[key] = v; paint(); };
    input.oninput = () => set(input.value);
    root.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.day) set(b.classList.contains("on") ? "" : b.dataset.day);
      else if ("before" in b.dataset) { set("before "); input.focus(); }
      else if ("cal" in b.dataset) { month = month ? null : (dayOf(key)?.target || Due.todayIso()).slice(0, 7); paint(); $("[data-month]", root).scrollIntoView({ block: "nearest" }); }
      else if (b.dataset.calMonth) { month = b.dataset.calMonth; paint(); }
      else if (b.dataset.calDay) { month = null; set(Due.pick(b.dataset.calDay).text); }
    };
    paint();
  }

  // ---------- the other options, each with a panel ----------
  // what is picked: ids, or for new ones { url, title } and { name, email }

  const picked = { links: [], people: [], notes: [], deps: [], tasks: [] };
  let panel = null, repeat = "", waitingFor = "", pinned = false, linksBoard = "";
  const OPTS = {
    task: [["deadline", "deadline"], ["repeat", "repeat"], ["links", "link or file"], ["people", "contact"], ["notes", "note"], ["deps", "depends on"], ["waiting", "waiting for"]],
    note: [["links", "link or file"], ["people", "contact"], ["tasks", "attach to a task"], ["pin", "pin to the top"]],
  };
  function paintOpts() {
    const state = {
      deadline: () => { const d = dayOf("deadline"); return d ? Due.pick(d.target).text : days.deadline.trim() && "?"; },
      repeat: () => { const r = Repeat.parse(repeat); return r ? r.text : repeat.trim() && "?"; },
      waiting: () => tags.has("waiting") && (waitingFor.trim() || "?"), pin: () => pinned && "yes",
    };
    $("#opts").innerHTML = (OPTS[kind] || []).map(([k, name]) => {
      const v = picked[k] ? picked[k].length || "" : state[k]();
      return `<button type="button" data-opt="${k}" class="${v ? "on" : ""} ${panel === k ? "open" : ""}" ${k === "pin" ? `aria-pressed="${pinned}"` : `aria-expanded="${panel === k}"`}>${v && k !== "pin" ? `${name} · ${esc(v)}` : k === "pin" ? name : `+ ${name}`}</button>`;
    }).join("");
  }
  const siteOf = u => { try { const x = new URL(u); return x.protocol === "file:" ? decodeURIComponent(x.pathname) : x.hostname.replace(/^www\./, ""); } catch { return u; } };
  function choices(key) {
    const home = $("#board").value, near = b => (b?.id === home ? 0 : 1);
    if (key === "links") return awakeBoards().sort((a, b) => near(a) - near(b)).flatMap(b => (b.bookmarks || []).map(x => ({ id: x.id, name: x.title, sub: `${b.name} · ${siteOf(x.url)}` })));
    if (key === "people") return [...(ws.contactLists || []).map(l => ({ id: l.id, name: l.name || "(unnamed list)", sub: `list of ${(l.members || []).length}` })),
      ...[...(ws.contacts || [])].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)).map(c => ({ id: c.id, name: c.name || c.email, sub: c.name ? c.email : "" }))];
    if (key === "notes") return (ws.infoNotes || []).filter(x => !x.boardId || !asleep(boardById(x.boardId))).sort((a, b) => !!b.pinned - !!a.pinned || (b.updated || 0) - (a.updated || 0))
      .map(x => ({ id: x.id, name: x.title || "(untitled)", sub: boardById(x.boardId)?.name || "", more: x.body }));
    const done = n => (n.tags || []).includes("done") ? 1 : 0;
    return (ws.notes || []).filter(n => !asleep(boardById(n.boardId))).map((n, i) => ({ n, i })).sort((a, b) => done(a.n) - done(b.n) || near(boardById(a.n.boardId)) - near(boardById(b.n.boardId)) || a.i - b.i)
      .map(({ n }) => ({ id: n.id, name: n.title || "(untitled)", sub: boardById(n.boardId).name + (done(n) ? " · done" : ""), more: n.body }));
  }
  function paintPick() {
    const mine = picked[panel], q = ($("#pickFilter").value || "").toLowerCase().split(/\s+/).filter(Boolean);
    const all = choices(panel).filter(c => mine.includes(c.id) || q.every(w => `${c.name} ${c.sub} ${c.more || ""}`.toLowerCase().includes(w)));
    const list = [...all.filter(c => mine.includes(c.id)), ...all.filter(c => !mine.includes(c.id))].slice(0, 150);
    $("#pickList").innerHTML = mine.map((x, i) => typeof x === "string" ? "" : `<label><input type="checkbox" data-new="${i}" checked>${esc(x.title || x.name || x.url || x.email)} <span class="u">new${x.email && x.name ? ` · ${esc(x.email)}` : x.url ? ` · ${esc(x.url)}` : ""}</span></label>`).join("")
      + list.map(c => `<label><input type="checkbox" data-id="${esc(c.id)}" ${mine.includes(c.id) ? "checked" : ""}><span>${esc(c.name)}</span> <span class="u">${esc(c.sub)}</span></label>`).join("")
      || `<div class="none">${q.length ? "No match" : "None yet"}</div>`;
    const lb = $("#linksBoardWrap");
    if (lb) lb.hidden = !!$("#board").value || !mine.some(x => typeof x !== "string");
  }
  // an address or a person typed in the panel; false when it's not a good one
  function addNew() {
    if (panel === "links" && $("#newUrl").value.trim()) {
      const url = $("#newUrl").value.trim();
      if (/\s/.test(url) && !/^(~?\/|file:)/.test(url)) { say("That link isn't an address or a path."); return false; }
      picked.links.push({ url, title: $("#newName").value.trim() });
    } else if (panel === "people" && ($("#newEmail").value.trim() || $("#newName").value.trim())) {
      const email = $("#newEmail").value.trim();
      if (email.match(EMAIL_RE)?.[0] !== email) { say("A new contact needs an email address."); return false; }
      picked.people.push({ name: $("#newName").value.trim(), email });
    } else return true;
    $$("#newUrl, #newName, #newEmail").forEach(i => { i.value = ""; });
    say(); paintPick(); paintOpts();
    return true;
  }
  async function pickPaths(what, multiple) {
    host?.postMessage("below");   // so the file dialog isn't under this window
    try {
      const res = await fetch(`/api/pick?kind=${what}&multiple=${multiple}`, { method: "POST" }), d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Couldn't show the file dialog.");
      return d.paths.map(p => ({ url: what === "folder" ? `${p.replace(/\/+$/, "")}/` : p, title: p.replace(/\/+$/, "").split("/").pop() || p }));
    } catch (e) { say(e.message); return []; }
    finally { host?.postMessage("above"); }
  }
  function openPanel(k) {
    panel = k;
    const el = $("#panel");
    el.hidden = !k; el.onclick = null; el.innerHTML = ""; paintOpts();
    if (!k) return;
    if (k === "deadline") dayField(el, "deadline");
    else if (k === "repeat") {
      el.innerHTML = `<div class="due-line"><input type="text" id="repeat" placeholder="every monday, every 2 weeks…" aria-label="Repeat"><span class="hint" id="repSays"></span></div>
        <div class="quick">${[...REPEAT_CHIPS, "1 week after done"].map(c => `<button type="button">${c}</button>`).join("")}</div>`;
      const set = v => {
        $("#repeat").value = repeat = v;
        const r = Repeat.parse(v), at = r && firstDay(r);
        $("#repSays").textContent = r ? `${r.text}, the first ${at.key === "due" ? "due" : "deadline"} ${Due.pick(at.day.target).text}` : r === null ? "Not a repeat I know" : "";
        $$(".quick button", el).forEach(b => b.classList.toggle("on", b.textContent === v.trim().toLowerCase()));
        paintOpts();
      };
      $("#repeat").oninput = e => set(e.target.value);
      el.onclick = e => { const b = e.target.closest(".quick button"); if (b) set(b.classList.contains("on") ? "" : b.textContent); };
      set(repeat);
    } else if (k === "waiting") {
      el.innerHTML = `<input type="text" id="waitingFor" placeholder="a person, a reply, a delivery…" aria-label="Waiting for">`;
      $("#waitingFor").value = waitingFor;
      $("#waitingFor").oninput = e => { waitingFor = e.target.value; if (waitingFor.trim()) tags.add("waiting"); else tags.delete("waiting"); paintOpts(); };
    } else {
      el.innerHTML = `<input type="search" id="pickFilter" placeholder="Search…" aria-label="Search"><div class="link-pick" id="pickList"></div>`
        + (k === "links" ? `<div class="new-row"><input type="text" id="newUrl" placeholder="new: https://… or a path"><input type="text" id="newName" placeholder="name (optional)"><button type="button" data-add>Add</button></div>
          <div class="quick"><button type="button" data-pick="file">Files…</button><button type="button" data-pick="folder">Folder…</button></div>
          <label class="f" id="linksBoardWrap" hidden>Keep new links in the Links of<select id="linksBoard">${awakeBoards().map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select></label>`
        : k === "people" ? `<div class="new-row"><input type="text" id="newName" placeholder="new: name"><input type="text" id="newEmail" placeholder="email"><button type="button" data-add>Add</button></div>` : "");
      if (k === "links") {
        if (awakeBoards().some(b => b.id === linksBoard)) $("#linksBoard").value = linksBoard;
        linksBoard = $("#linksBoard").value;
        $("#linksBoard").onchange = e => { linksBoard = e.target.value; };
      }
      $("#pickFilter").oninput = paintPick;
      $("#pickList").onchange = e => {
        const { id, new: at } = e.target.dataset;
        if (at !== undefined) picked[k].splice(at, 1);
        else if (e.target.checked) picked[k].push(id);
        else picked[k] = picked[k].filter(x => x !== id);
        paintPick(); paintOpts();
      };
      el.onclick = async e => {
        const b = e.target.closest("button"); if (!b) return;
        if ("add" in b.dataset) addNew();
        else if (b.dataset.pick) { picked.links.push(...await pickPaths(b.dataset.pick, b.dataset.pick === "file")); if (panel === "links") paintPick(); paintOpts(); }
      };
      paintPick();
    }
    $("input", el)?.focus();
    el.scrollIntoView({ block: "nearest" });
  }
  $("#opts").onclick = e => {
    const k = e.target.closest("[data-opt]")?.dataset.opt; if (!k) return;
    if (k === "pin") { pinned = !pinned; paintOpts(); return; }
    if (!addNew()) return;
    openPanel(panel === k ? null : k);
  };
  // Enter in the panel adds what was typed there, before it saves the whole
  $("#panel").addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.isComposing || !e.target.matches("#newUrl, #newName, #newEmail, #pickFilter")) return;
    e.preventDefault(); e.stopPropagation(); addNew();
  });
  $("#tags").addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target.value?.trim()) return;
    e.preventDefault(); e.stopPropagation(); addTag(); $("#newTag").focus();
  });
  // a repeating task counts from its due, or its deadline without one: the day
  // it has when the rule falls on it, else the first that fits (as in the app)
  function firstDay(rule) {
    const due = dayOf("due"), dl = dayOf("deadline"), key = !due && dl ? "deadline" : "due", has = due || dl;
    return { key, day: has && Repeat.fits(rule, has.target) ? has : Due.pick(Repeat.first(rule, Due.todayIso())) };
  }

  // a template's text goes above what is there; its tags, links and contacts are added
  let tpl = null, tplText = "";
  function fillTemplates() {
    const list = ws.templates || [];
    $("#template").innerHTML = `<option value="">None</option>` + list.map(t => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join("");
    $("#template").value = tpl?.id || "";
    $("#tplWrap").hidden = kind !== "task" || !list.length;
  }
  function useTemplate(id) {
    // the one picked before goes, unless its text was edited
    if (tpl) {
      const t = $("#text").value;
      if (tplText && t.startsWith(tplText)) $("#text").value = t.slice(tplText.length).replace(/^\n+/, "");
      if ($("#title").value === tpl.title) $("#title").value = "";
      tpl.tags.forEach(x => tags.delete(x));
      picked.links = picked.links.filter(x => !tpl.links.includes(x)); picked.people = picked.people.filter(x => !tpl.contacts.includes(x));
    }
    const t = (ws.templates || []).find(t => t.id === id);
    tpl = null; tplText = "";
    if (t) {
      const known = (list, all) => (list || []).filter(x => all.includes(x));
      // only what it adds is its own to take back
      tpl = { id, title: t.title, tags: known(t.tags, ws.tags.map(x => x.name)).filter(x => !tags.has(x)),
        links: known(t.links, ws.boards.flatMap(b => (b.bookmarks || []).map(x => x.id))).filter(x => !picked.links.includes(x)),
        contacts: known(t.contacts, [...(ws.contacts || []), ...(ws.contactLists || [])].map(x => x.id)).filter(x => !picked.people.includes(x)) };
      tplText = (t.body || "").trimEnd();
      if (!$("#title").value.trim()) $("#title").value = t.title;
      $("#text").value = [tplText, $("#text").value].filter(x => x.trim()).join("\n\n");
      tpl.tags.forEach(x => tags.add(x)); picked.links.push(...tpl.links); picked.people.push(...tpl.contacts);
    }
    paintTags(); openPanel(panel);
  }
  $("#template").onchange = e => useTemplate(e.target.value);

  // ---------- contacts and links ----------

  const lists = new Set();
  function paintPeople(focus = -1, last = false) {
    $("#people").innerHTML = people.map((p, i) => `<div class="person" data-i="${i}"><input type="text" data-k="name" placeholder="Name" aria-label="Name" value="${esc(p.name)}"><input type="text" data-k="email" placeholder="Email" aria-label="Email" value="${esc(p.email)}">
        <button type="button" class="ghost icon" data-drop title="Leave out">${ICON.x}</button>
        ${p.note !== undefined ? `<input type="text" class="wide" data-k="note" placeholder="Note: role, company…" aria-label="Note" value="${esc(p.note)}">` : ""}
        ${(p.rows || []).map(([k, v], f) => `<input type="text" data-f="${f}" data-at="0" list="fieldNames" placeholder="field, like phone" aria-label="Field" value="${esc(k)}"><input type="text" data-f="${f}" data-at="1" placeholder="value" aria-label="Value" value="${esc(v)}">
          <button type="button" class="ghost icon" data-unfield="${f}" title="Remove this field">${ICON.x}</button>`).join("")}
        <div class="quick wide">${p.note === undefined ? `<button type="button" data-note>+ note</button>` : ""}<button type="button" data-field>+ field</button></div></div>`).join("")
      + `<button type="button" class="ghost" data-more>+ Another</button>`;
    if (focus >= 0) (last ? $$(`[data-i="${focus}"] input[data-at="0"]`).at(-1) : $(`[data-i="${focus}"] input`))?.focus();
  }
  function paintLists() {
    const all = ws.contactLists || [];
    $("#listsWrap").hidden = kind !== "contact" || !all.length;
    $("#lists").innerHTML = all.map(l => `<button type="button" data-l="${esc(l.id)}" class="${lists.has(l.id) ? "on" : ""}" aria-pressed="${lists.has(l.id)}">${esc(l.name || "(unnamed list)")}</button>`).join("");
    $("#fieldNames").innerHTML = [...new Set((ws.contacts || []).flatMap(c => Object.keys(c.fields || {})))].sort().map(k => `<option value="${esc(k)}">`).join("");
  }
  $("#lists").onclick = e => { const l = e.target.closest("[data-l]")?.dataset.l; if (l) { lists.has(l) ? lists.delete(l) : lists.add(l); paintLists(); } };
  let files = [];   // several picked at once for the Link tab
  const paintFiles = () => { $("#pickedSays").textContent = files.length > 1 ? `${files.length} files: ${files.map(f => f.title).join(", ")}` : ""; $("#title").disabled = kind === "link" && files.length > 1; };
  $("#url").oninput = () => { files = []; paintFiles(); };
  $("#pickLink").onclick = async e => {
    const what = e.target.closest("[data-pick]")?.dataset.pick; if (!what) return;
    const got = await pickPaths(what, what === "file"); if (!got.length) return;
    files = got; $("#url").value = got[0].url; paintFiles();
  };

  function show(k) {
    kind = k; say();
    $$("#tabs button").forEach(b => { b.classList.toggle("on", b.dataset.kind === k); b.setAttribute("aria-pressed", b.dataset.kind === k); });
    $("#form").hidden = k === "ai"; $("#ai").hidden = k !== "ai"; $("#save").hidden = k === "ai";
    $("#cancel").textContent = k === "ai" ? "Close" : "Cancel";
    $$("[data-for]").forEach(el => { el.hidden = !el.dataset.for.split(" ").includes(k); });
    $("#titleLbl").textContent = k === "link" ? "Name (its site if left empty)" : "Title";
    if (k === "ai") { paintChat(); $("#ask").focus(); return; }
    fillBoards(); fillTemplates(); paintTags(); paintPeople(); paintLists(); paintFiles(); openPanel(null);
    const el = k === "contact" ? $("#people input") : k === "link" && !$("#url").value ? $("#url") : $("#title");
    el.focus();
    if (el.id === "title") el.setSelectionRange(el.value.length, el.value.length);
  }
  async function loadProfile() {
    try { ws = (await get(`/api/board?profile=${encodeURIComponent(PROFILE)}`)).board; } catch (e) { say(e.message); return; }
    ws.tags ||= [];
    tags = new Set([...tags].filter(t => t === "waiting" || ws.tags.some(x => x.name === t)));
    // what was picked belongs to the other profile; new links and people stay
    for (const k of Object.keys(picked)) picked[k] = picked[k].filter(x => typeof x !== "string");
    lists.clear(); tpl = null; tplText = "";
  }

  dayField($("#dueField"), "due");
  $("#tags").onclick = e => { const t = e.target.closest("[data-tag]")?.dataset.tag; if (!t) return; tags.has(t) ? tags.delete(t) : tags.add(t); paintTags(); };
  $("#board").onchange = () => { fillSections(); if (picked[panel]) paintPick(); };
  $("#people").oninput = e => {
    const p = people[e.target.closest("[data-i]")?.dataset.i], { k, f, at } = e.target.dataset;
    if (p && k) p[k] = e.target.value; else if (p) p.rows[f][at] = e.target.value;
  };
  $("#people").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const i = +b.closest("[data-i]")?.dataset.i, p = people[i];
    if ("more" in b.dataset) { people.push({ name: "", email: "" }); paintPeople(people.length - 1); }
    else if ("drop" in b.dataset) { people.splice(i, 1); paintPeople(); }
    else if ("note" in b.dataset) { p.note = ""; paintPeople(); $(`[data-i="${i}"] [data-k="note"]`).focus(); }
    else if ("field" in b.dataset) { (p.rows ||= []).push(["", ""]); paintPeople(i, true); }
    else if (b.dataset.unfield) { p.rows.splice(b.dataset.unfield, 1); paintPeople(); }
  };
  // a link's name isn't its own address
  const tabTo = k => { if (k === "link" && /^(https?:|www\.|~?\/)/i.test($("#title").value)) $("#title").value = ""; show(k); };
  $("#tabs").onclick = e => { const k = e.target.closest("[data-kind]")?.dataset.kind; if (k) tabTo(k); };
  $("#profile").innerHTML = profiles.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  $("#profile").value = PROFILE;
  $("#profile").hidden = profiles.length < 2;
  $("#profile").onchange = async e => {
    if (chat.busy) chat.abort?.abort();
    PROFILE = e.target.value; chat.session = null; chat.items = []; sent = null;   // each profile has its own conversations
    await loadProfile(); show(kind);
  };

  // ---------- adding it ----------

  const appUrl = (k, id) => `/?profile=${encodeURIComponent(PROFILE)}&open=${k}:${encodeURIComponent(id)}`;
  async function save() {
    if (busy || kind === "ai") return;
    if (kind === "task" || kind === "note") { addTag(); if (!addNew()) return; }   // typed but not added yet
    const title = $("#title").value.trim(), body = $("#text").value.trimEnd(), board = $("#board").value;
    let due = dayOf("due"), deadline = dayOf("deadline");
    const rule = Repeat.parse(repeat);
    if (kind === "task" && !title) return say("Give it a title.");
    if (kind === "note" && !title && !body.trim()) return say("Write a title or a text.");
    if (kind === "link" && !$("#url").value.trim()) return say("Give the address.");
    if (kind === "task") {
      if (due === null) return say("That due isn't a date I know.");
      if (deadline === null) return say("That deadline isn't a date I know.");
      if (rule === null) return say("That repeat isn't one I know.");
      if (rule) { const f = firstDay(rule); if (f.key === "due") due = f.day; else deadline = f.day; }
    }
    const extra = kind === "task" ? { section: $("#section").value, due: due || null, deadline: deadline || null, repeat: rule || null, notes: picked.notes, deps: picked.deps, waiting_for: tags.has("waiting") ? waitingFor.trim() : "" }
      : kind === "note" ? { tasks: picked.tasks, pinned, links_board: board || !picked.links.length ? "" : linksBoard }
      : kind === "link" ? { url: $("#url").value.trim(), folder: $("#folder").value, items: files.length > 1 ? files : null }
      : { lists: [...lists], contacts: people.map(({ rows, ...p }) => ({ ...p, fields: Object.fromEntries((rows || []).map(([k, v]) => [k.trim(), v.trim()]).filter(([k, v]) => k && v)) })) };
    busy = true; $("#save").disabled = true; say();
    try {
      const res = await fetch(`/api/add?profile=${encodeURIComponent(PROFILE)}`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, title, text: body, board, tags: [...tags], links: picked.links, people: picked.people, ...extra }) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(r.error || `It failed (${res.status}).`);
      kept.profile = PROFILE;
      if (kind === "note") place().note = board; else if (kind !== "contact") place().board = board;
      if (kind === "task") place().section = $("#section").value;
      if (kind === "link") place().folder = $("#folder").value;
      keep();
      $("#form").hidden = true; $(".add-tabs").hidden = true; $("#cancel").hidden = true; $("#save").hidden = true; $("#profile").hidden = true;
      $("#saved").hidden = false;
      $("#saved").innerHTML = `${ICON.check}<div>${r.exists ? "Already in" : "Added to"} <b>${esc(r.where)}</b><br><span class="muted">${esc(r.title)}</span></div>
        <button id="openIt">Open in Taskwise</button>`;
      $("#openIt").onclick = () => { openInApp(appUrl(r.kind, r.id)); closePopup(); };
      const t = setTimeout(() => closePopup(), 2500);
      $("#openIt").onmouseenter = () => clearTimeout(t);
    } catch (e) { say(e.message === "Failed to fetch" ? "Taskwise isn't running." : e.message); }
    finally { busy = false; $("#save").disabled = false; }
  }
  $("#save").onclick = save;
  $("#form").onsubmit = e => { e.preventDefault(); save(); };
  $("#cancel").onclick = () => closePopup();
  document.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); chat.busy ? chat.abort?.abort() : closePopup(); }
    else if (e.key === "Enter" && kind !== "ai" && (e.ctrlKey || e.metaKey || e.target.matches("input"))) { e.preventDefault(); if ($("#saved").hidden) save(); }
  });

  // ---------- Claude, as in the app's chat ----------

  const chat = { items: [], session: null, abort: null, busy: false, available: null };
  let sent = null;   // the text Claude already has
  const IDEAS = ["Make a task from it, with subtasks", "Save the key points as a note", "Add the people in it to my contacts", "Do I already have something about this?"];
  function paintChat() {
    const log = $("#log");
    log.innerHTML = chat.items.length ? chatItemsHtml(chat.items) + (chat.busy && chat.items.at(-1)?.k !== "ai" ? `<div class="chat-thinking"><span class="chat-spin"></span>thinking…</div>` : "")
      : chat.available === false ? `<div class="chat-empty"><b>Claude Code isn't installed.</b><div class="muted">Install it, run <code>claude</code> once in a terminal to sign in, then come back.</div></div>`
      : `<div class="chat-empty">${CHAT_SPARK}<b>Have Claude do something with it.</b><div class="muted">It can add and change things in ${profiles.length > 1 ? `the profile ${esc(profiles.find(p => p.id === PROFILE)?.name)}` : "your boards"}, as in the app's AI chat.</div>
          ${text ? IDEAS.map(x => `<button type="button" class="chat-ex" data-idea>${esc(x)}</button>`).join("") : ""}</div>`;
    log.scrollTop = log.scrollHeight;
    const b = $("#send");
    b.textContent = chat.busy ? "Stop" : "Send";
    b.classList.toggle("danger", chat.busy); b.classList.toggle("primary", !chat.busy);
  }
  async function ask(message) {
    message = message.trim();
    if (!message || chat.busy) return;
    $("#ask").value = "";
    const sel = $("#selText").value.trim();
    // given once, and again if it was edited
    const board = ws.boards.find(b => b.id === place().board)?.name;
    const about = sel && sel !== sent ? { kind: "selection", text: sel, board } : null;
    chat.items.push({ k: "user", text: message });
    chat.busy = true; chat.abort = new AbortController();
    paintChat();
    const mine = chat.items;
    await chatTurn(chat, { message, about }, { paint: paintChat, changed: () => {} });
    if (about && mine === chat.items && chat.session) sent = sel;
    chat.busy = false; chat.abort = null;
    paintChat();
    $("#ask").focus();
  }
  $("#send").onclick = () => (chat.busy ? chat.abort?.abort() : ask($("#ask").value));
  $("#ask").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(e.target.value); } };
  $("#log").onclick = e => {
    const idea = e.target.closest("[data-idea]"); if (idea) return ask(idea.textContent);
    const ref = e.target.closest("[data-ref]")?.dataset.ref; if (!ref) return;
    const i = ref.indexOf(":");
    openInApp(appUrl(ref.slice(0, i), ref.slice(i + 1)));
  };

  await loadProfile();
  tabTo(guess());
  get("/api/chat").then(d => { chat.available = d.available; if (kind === "ai") paintChat(); }).catch(() => {});
})();
