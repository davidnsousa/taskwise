// The AI chat: a panel on the right where you talk to Claude (Claude Code,
// run by the server - see /api/chat in main.py and assistant.py). It can
// read the boards and add or change tasks, notes, templates, boards and
// sections; it never deletes. After each change it makes, the board is
// loaded again, and Ctrl+Z takes the whole answer's changes back.
//
// The conversation (what's shown, and Claude Code's session id to carry it
// on) is kept in localStorage, so it survives a reload. New chat starts over.
"use strict";

const CHAT_KEY = "taskwise.chat" + (PROFILE === "main" ? "" : "." + PROFILE);   // each profile has its own conversation
const chat = { open: false, busy: false, abort: null, available: null, session: null, items: [], about: null };
// items: { k: "user"|"ai"|"tool"|"error", text, name?, ref?, about? }
// about: what the next message is about, from "Ask AI…" in a menu:
// { kind, id, label }. The server puts that thing's data in the prompt.

try { Object.assign(chat, JSON.parse(localStorage.getItem(CHAT_KEY)) || {}); } catch {}
chat.busy = false; chat.abort = null; chat.available = null; chat.about = null;
const chatKeep = () => localStorage.setItem(CHAT_KEY, JSON.stringify({ open: chat.open, session: chat.session, items: chat.items.slice(-200) }));

const CHAT_SPARK = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>';
const CHAT_EXAMPLES = [
  "What's due this week?",
  "Add a task to call the printer shop on Monday",
  "Turn my notes on the workshop into a task with subtasks",
  "Make a task template for onboarding a new partner",
  "Write an email template to send an invoice",
  "Add Ana <ana@example.com> to my contacts and put her on the workshop task",
];

// "Ask AI…" in a menu, or a button in a read view: the chat opens with
// that thing attached, and a few questions that fit it
const AI_KIND_NAME = { task: "task", note: "note", template: "task template", mail: "email template", contact: "contact",
  list: "contact list", link: "link", board: "board", section: "section", tag: "tag" };
const AI_SUGGEST = {
  task: ["Break it into subtasks", "What's left to do, and what's blocking it?", "Draft an email to its contacts about it", "Make a note summarizing it"],
  note: ["Turn it into a task with subtasks", "Summarize it in a few lines", "Which tasks is it relevant to?"],
  template: ["Improve the subtasks", "Start a task from it due next Friday", "Add the links and contacts it usually needs"],
  mail: ["Make it shorter and friendlier", "Write it in English too, as a new template", "Which placeholders does it need?"],
  contact: ["What tasks and notes is this person on?", "Draft an email to them about what's open", "Fill in what's missing from the notes"],
  list: ["Who's on it?", "Draft an email to the list", "Which tasks is it on?"],
  link: ["Which tasks use this link?", "Put it on the related tasks", "Give it a clearer title"],
  board: ["Summarize this board", "What's overdue or due this week here?", "Suggest how to organize it into sections"],
  section: ["Summarize this section", "What should I do first here?", "Which tasks here could be archived?"],
  tag: ["List everything with this tag", "Which of these are overdue?", "Suggest tasks that should have this tag"],
};
const aiMenuItem = (label = "Ask AI about it…") => `<button data-m="ai" title="Open the AI chat with this attached (A)">${CHAT_SPARK} ${label}</button>`;
function askAI(kind, id, label) {
  chat.about = { kind, id, label: label || "(untitled)" };
  closeMenu?.();
  if (!chat.open) toggleChat(true); else renderChat();
  paintAbout();
  $("#chatIn")?.focus();
}
function paintAbout() {
  const el = $("#chatAbout"); if (!el) return;
  const a = chat.about;
  el.hidden = !a;
  if (!chat.items.length) paintChat();   // the examples give way to the suggestions
  if (!a) { el.innerHTML = ""; return; }
  el.innerHTML = `<div class="chat-chip">${CHAT_SPARK}<span>About the ${AI_KIND_NAME[a.kind]} <b>${esc(a.label)}</b></span>
      <button type="button" class="ghost icon" id="chatAboutX" title="Don't attach it">${ICON.x}</button></div>
    <div class="chat-sugg">${(AI_SUGGEST[a.kind] || []).map(x => `<button type="button" class="chat-ex" data-sugg="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
  $("#chatAboutX").onclick = () => { chat.about = null; paintAbout(); $("#chatIn").focus(); };
  el.onclick = e => { const b = e.target.closest("[data-sugg]"); if (b && !chat.busy) sendChat(b.dataset.sugg); };
}

// one line for a tool Claude used: what it did, from its result when there is one
function toolLine(name, input, result) {
  let r = null;
  try { r = result ? JSON.parse(result) : null; } catch {}
  const made = r?.created || r?.updated || r?.exists;
  const verb = r?.created ? "Added" : r?.updated ? "Updated" : "";
  const q = s => `“${esc(s)}”`;
  switch (name) {
    case "overview": return { text: "Looked over the boards" };
    case "find_tasks": return { text: input.query ? `Searched tasks for ${q(input.query)}` : "Looked through the tasks" };
    case "get_task": return { text: `Read the task ${q(made?.title || r?.title || input.task)}` };
    case "find_notes": return { text: input.query ? `Searched notes for ${q(input.query)}` : "Looked through the notes" };
    case "get_note": return { text: `Read the note ${q(r?.title || input.note)}` };
    case "create_task": case "update_task":
      if (!made) return { text: `${name === "create_task" ? "Adding" : "Changing"} the task ${q(input.title || input.task || "")}` };
      return { text: `${made.done && name === "update_task" && input.done ? "Marked done" : verb} the task ${q(made.title)} <span class="muted">${esc([made.board, made.section].filter(Boolean).join(" › "))}</span>`, ref: { kind: "task", id: made.id } };
    case "create_note": case "update_note":
      if (!made) return { text: `${name === "create_note" ? "Adding" : "Changing"} the note ${q(input.title || input.note || "")}` };
      return { text: `${verb} the note ${q(made.title || "(untitled)")}`, ref: { kind: "note", id: made.id } };
    case "save_task_template": return { text: `${verb || "Saving"} the task template ${q(made?.title || input.title)}`, ref: made && { kind: "templates" } };
    case "save_email_template": return { text: `${verb || "Saving"} the email template ${q(made?.name || input.name)}`, ref: made && { kind: "templates" } };
    case "create_board": return { text: `Added the board ${q(made?.name || input.name)}` };
    case "create_section": return { text: `${r?.exists ? "Found" : "Added"} the section ${q(made?.name || input.name)}${made ? ` on ${esc(made.board)}` : ""}` };
    case "find_contacts": return { text: input.query ? `Searched contacts for ${q(input.query)}` : "Looked through the contacts" };
    case "find_links": return { text: input.query ? `Searched links for ${q(input.query)}` : "Looked through the links" };
    case "save_contact": return { text: `${verb || "Saving"} the contact ${q(made?.name || made?.email || input.name || input.contact || input.email || "")}`, ref: made && { kind: "contact", id: made.id } };
    case "save_contact_list": return { text: `${verb || "Saving"} the list ${q(made?.name || input.list || input.name || "")}`, ref: made && { kind: "contact", id: made.id } };
    case "add_link": return { text: `${r?.exists ? "Already had" : "Added"} the link ${q(made?.title || input.title || input.url)}${made ? ` <span class="muted">${esc(made.board)}</span>` : ""}` };
    case "save_tag": return { text: `${verb || "Saving"} the tag ${q(made?.name || input.name)}${input.rename_to ? ` (renamed from ${q(input.name)})` : ""}` };
  }
  return { text: esc(name) };
}

function renderChat() {
  const el = $("#chat");
  el.hidden = !chat.open;
  $("#chatBtn").classList.toggle("on", chat.open);
  document.body.classList.toggle("chat-open", chat.open);
  if (!chat.open) return;
  if (!el.firstChild) {
    el.innerHTML = `<div class="chat-head">${CHAT_SPARK}<b>Claude</b><span class="muted chat-sub">changes your boards; Ctrl+Z undoes</span><div class="spacer"></div>
        <button class="ghost" id="chatNew" title="Start a new conversation">New chat</button><button class="ghost icon" id="chatClose" title="Close (Esc)">${ICON.x}</button></div>
      <div class="chat-log" id="chatLog"></div>
      <form class="chat-form" id="chatForm"><div class="chat-about" id="chatAbout" hidden></div>
        <div class="chat-row"><textarea id="chatIn" rows="2" placeholder="Ask, or tell it what to add…  (Enter sends, Shift+Enter: new line)"></textarea>
        <button class="primary" id="chatSend" type="submit">Send</button></div></form>`;
    $("#chatClose").onclick = () => toggleChat(false);
    $("#chatNew").onclick = () => { if (chat.busy) chat.abort?.abort(); chat.items = []; chat.session = null; chatKeep(); paintChat(); paintAbout(); $("#chatIn").focus(); };
    $("#chatForm").onsubmit = e => { e.preventDefault(); chat.busy ? chat.abort?.abort() : sendChat($("#chatIn").value); };
    $("#chatIn").onkeydown = e => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!chat.busy) sendChat(e.target.value); }
      if (e.key === "Escape") { e.preventDefault(); toggleChat(false); }
      e.stopPropagation();
    };
    $("#chatLog").onclick = e => {
      const ex = e.target.closest("[data-ex]");
      if (ex) { $("#chatIn").value = ex.dataset.ex; $("#chatIn").focus(); return; }
      const ab = e.target.closest("[data-about]");
      if (ab) { openAbout(...splitRef(ab.dataset.about)); return; }
      const go = e.target.closest("[data-ref]");
      if (!go) return;
      const [kind, id] = splitRef(go.dataset.ref);
      if (kind === "task") { const n = note(id); n ? openNote(n) : toast("That task isn't on the board any more."); }
      else if (kind === "note") { const x = info(id); x ? openInfo(x) : toast("That note isn't there any more."); }
      else if (kind === "templates") { ui.view = "templates"; saveSettings(); render(); }
      else if (kind === "contact") { ctItem(id) ? showContact(id) : toast("That contact isn't there any more."); }
    };
  }
  paintChat();
  paintAbout();
  if (chat.available === null) {
    api("GET", "/api/chat").then(({ data }) => { chat.available = !!data.available; paintChat(); }).catch(() => {});
  }
}

const splitRef = r => { const i = r.indexOf(":"); return [r.slice(0, i), r.slice(i + 1)]; };
// open the thing a message was about, from the line above it
function openAbout(kind, id) {
  const gone = () => toast(`That ${AI_KIND_NAME[kind] || kind} isn't there any more.`);
  switch (kind) {
    case "task": { const n = note(id); return n ? openNote(n) : gone(); }
    case "note": { const x = info(id); return x ? openInfo(x) : gone(); }
    case "template": { const t = ws.templates.find(t => t.id === id); return t ? showTemplate(t) : gone(); }
    case "mail": { const t = ws.mailTemplates.find(t => t.id === id); return t ? showMailTemplate(t) : gone(); }
    case "contact": case "list": return ctItem(id) ? showContact(id) : gone();
    case "link": { const x = bookmark(id); return x ? linkMenu(x, $("#chatLog")) : gone(); }
    case "board": case "section": {
      const b = kind === "board" ? ws.boards.find(b => b.id === id) : ws.boards.find(b => (b.sections || []).some(s => s.id === id));
      if (!b) return gone();
      ui.view = "board"; saveSettings(); render();
      $(`.column[data-board="${b.id}"]`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
      return;
    }
    case "tag": ui.view = "tags"; saveSettings(); render(); return;
  }
}

function paintChat() {
  const log = $("#chatLog");
  if (!log) return;
  let html = chat.items.map(it => {
    if (it.k === "user") return (it.about ? `<div class="chat-about-line" data-about="${it.about.kind}:${esc(it.about.id)}" title="Open it">${CHAT_SPARK}About the ${AI_KIND_NAME[it.about.kind] || it.about.kind} <b>${esc(it.about.label)}</b></div>` : "")
      + `<div class="chat-msg user">${esc(it.text)}</div>`;
    if (it.k === "ai") return `<div class="chat-msg ai md">${MD.render(it.text)}</div>`;
    if (it.k === "error") return `<div class="chat-msg err">${esc(it.text)}</div>`;
    const cls = `chat-tool${it.failed ? " failed" : ""}${it.pending ? " pending" : ""}${it.ref ? " link" : ""}`;
    const ref = it.ref ? ` data-ref="${it.ref.kind}:${it.ref.id || ""}" title="Open it"` : "";
    return `<div class="${cls}"${ref}>${it.failed ? ICON.x : it.pending ? '<span class="chat-spin"></span>' : ICON.check}<span>${it.text}</span></div>`;
  }).join("");
  if (!chat.items.length) {
    html = chat.available === false
      ? `<div class="chat-empty"><b>Claude Code isn't installed.</b><div class="muted">The chat runs Claude Code with your own login. Install it, run <code>claude</code> once in a terminal to sign in, then come back.</div></div>`
      : `<div class="chat-empty">${CHAT_SPARK}<b>Ask about your boards, or have Claude add things.</b>
          <div class="muted">It can find and change tasks, notes, templates, contacts, lists, links, files and tags, and put links, files and contacts on them. It doesn't delete anything.</div>
          ${chat.about ? "" : CHAT_EXAMPLES.map(x => `<button class="chat-ex" data-ex="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
  }
  if (chat.busy && chat.items.at(-1)?.k !== "ai") html += `<div class="chat-thinking"><span class="chat-spin"></span>thinking…</div>`;
  log.innerHTML = html;
  log.scrollTop = log.scrollHeight;
  const send = $("#chatSend");
  send.textContent = chat.busy ? "Stop" : "Send";
  send.classList.toggle("danger", chat.busy);
  send.classList.toggle("primary", !chat.busy);
}

function toggleChat(open = !chat.open) {
  chat.open = open;
  chatKeep();
  renderChat();
  if (open) $("#chatIn")?.focus();
}

// the board was changed by the chat: load it, unless something here is in
// the way (unsaved edits, an open task or dialog), then try again shortly
let chatReloadTimer = null, chatTurnStep = false;
function chatReload() {
  clearTimeout(chatReloadTimer);
  if (dirty || saving || $(".overlay")) { chatReloadTimer = setTimeout(chatReload, 1000); return; }
  const first = !chatTurnStep;
  chatTurnStep = true;
  loadBoard({ undoStep: first ? true : "same" });
}

async function sendChat(text) {
  text = (text || "").trim();
  if (!text || chat.busy) return;
  $("#chatIn").value = "";
  const about = chat.about;
  chat.about = null;
  paintAbout();
  chat.items.push(about ? { k: "user", text, about } : { k: "user", text });
  chat.busy = true;
  chatTurnStep = false;
  paintChat();
  await flush();   // so Claude reads the board as it is here
  chat.abort = new AbortController();
  let ai = null;   // the answer being written
  const tools = [];
  const handle = ev => {
    if (ev.t === "session") chat.session = ev.id;
    else if (ev.t === "text") {
      if (!ai) { ai = { k: "ai", text: "" }; chat.items.push(ai); }
      ai.text += ev.d;
    } else if (ev.t === "tool") {
      ai = null;
      const it = { k: "tool", name: ev.name, input: ev.input, pending: true, ...toolLine(ev.name, ev.input) };
      chat.items.push(it); tools.push(it);
    } else if (ev.t === "tool_done" || ev.t === "tool_error") {
      const it = tools.find(x => x.pending && x.name === ev.name);
      if (it) {
        it.pending = false;
        if (ev.t === "tool_error") { it.failed = true; it.text += ` <span class="muted">— ${esc(ev.text)}</span>`; }
        else Object.assign(it, toolLine(it.name, it.input, ev.text));
        delete it.input;
      }
    } else if (ev.t === "board") chatReload();
    else if (ev.t === "done") {
      if (ev.session) chat.session = ev.session;
      if (ev.error) {
        // a conversation Claude Code can't find any more: start a new one next time
        if (/no conversation found/i.test(ev.text || "")) chat.session = null;
        chat.items.push({ k: "error", text: ev.text || "Something went wrong." });
      }
    }
    paintChat();
  };
  try {
    const res = await fetch(forProfile("/api/chat"), { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, session: chat.session, about: about && { kind: about.kind, id: about.id } }), signal: chat.abort.signal });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `The chat failed (${res.status}).`);
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = chunk.split("\n").find(l => l.startsWith("data: "));
        if (line) { try { handle(JSON.parse(line.slice(6))); } catch {} }
      }
    }
  } catch (e) {
    if (e.name === "AbortError") chat.items.push({ k: "error", text: "Stopped." });
    else chat.items.push({ k: "error", text: e.message || "The chat failed - is taskwise still running?" });
  } finally {
    for (const it of tools) if (it.pending) { it.pending = false; it.failed = true; delete it.input; }
    chat.busy = false; chat.abort = null;
    chatKeep();
    paintChat();
  }
}

$("#chatBtn").onclick = () => toggleChat();
document.addEventListener("keydown", e => {
  if (e.key.toLowerCase() !== "a" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches("input, textarea, select, [contenteditable]") || $(".overlay")) return;
  e.preventDefault();
  toggleChat();
});
renderChat();
