// What the AI chat (chat.js) is built on: one line per thing Claude did, a
// conversation as HTML, and a turn of it, sent to /api/chat and read as it's written.
"use strict";

const CHAT_SPARK = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>';
const AI_KIND_NAME = { task: "task", note: "note", template: "task template", mail: "email template", contact: "contact",
  list: "contact list", link: "link", board: "board", section: "section", tag: "tag", selection: "selected text" };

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

const chatItemsHtml = items => items.map(it => {
  if (it.k === "user") return (it.about ? `<div class="chat-about-line"${it.about.id ? ` data-about="${it.about.kind}:${esc(it.about.id)}" title="Open it"` : ""}>${CHAT_SPARK}About the ${AI_KIND_NAME[it.about.kind] || it.about.kind} <b>${esc(it.about.label)}</b></div>` : "")
    + `<div class="chat-msg user">${esc(it.text)}</div>`;
  if (it.k === "ai") return `<div class="chat-msg ai md">${MD.render(it.text)}</div>`;
  if (it.k === "error") return `<div class="chat-msg err">${esc(it.text)}</div>`;
  const cls = `chat-tool${it.failed ? " failed" : ""}${it.pending ? " pending" : ""}${it.ref ? " link" : ""}`;
  const ref = it.ref ? ` data-ref="${it.ref.kind}:${it.ref.id || ""}" title="Open it"` : "";
  return `<div class="${cls}"${ref}>${it.failed ? ICON.x : it.pending ? '<span class="chat-spin"></span>' : ICON.check}<span>${it.text}</span></div>`;
}).join("");

// Send a message and add the answer to c.items as it comes. c: { items,
// session, abort }; paint() after each change, changed() when
// Claude has changed the board.
async function chatTurn(c, { message, about }, { paint, changed }) {
  const items = c.items;   // a new chat started meanwhile has its own
  let ai = null;   // the answer being written
  const tools = [];
  const handle = ev => {
    if (ev.t === "session") c.session = ev.id;
    else if (ev.t === "text") {
      if (!ai) { ai = { k: "ai", text: "" }; items.push(ai); }
      ai.text += ev.d;
    } else if (ev.t === "tool") {
      ai = null;
      const it = { k: "tool", name: ev.name, input: ev.input, pending: true, ...toolLine(ev.name, ev.input) };
      items.push(it); tools.push(it);
    } else if (ev.t === "tool_done" || ev.t === "tool_error") {
      const it = tools.find(x => x.pending && x.name === ev.name);
      if (it) {
        it.pending = false;
        if (ev.t === "tool_error") { it.failed = true; it.text += ` <span class="muted">— ${esc(ev.text)}</span>`; }
        else Object.assign(it, toolLine(it.name, it.input, ev.text));
        delete it.input;
      }
    } else if (ev.t === "board") changed();
    else if (ev.t === "done") {
      if (ev.session) c.session = ev.session;
      if (ev.error) {
        // a conversation Claude Code can't find any more: start a new one next time
        if (/no conversation found/i.test(ev.text || "")) c.session = null;
        items.push({ k: "error", text: ev.text || "Something went wrong." });
      }
    }
    paint();
  };
  try {
    const res = await fetch(`/api/chat?profile=${encodeURIComponent(PROFILE)}`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, session: c.session, about }), signal: c.abort.signal });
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
    if (e.name === "AbortError") items.push({ k: "error", text: "Stopped." });
    else items.push({ k: "error", text: e.message || "The chat failed - is taskwise still running?" });
  } finally {
    for (const it of tools) if (it.pending) { it.pending = false; it.failed = true; delete it.input; }
  }
}
