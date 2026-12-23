// Scripts in notes and tasks: a code block marked `run` gets a Run button, and what the
// script prints is shown under it as Markdown.
//
//   ```bash run              bash, python or js
//   ```python run plain      the output as it is, in columns, not as Markdown
//   ```bash run timeout=300  seconds it may take (60 unless said, 1800 at most)
//   ```bash run every=1h     again every 15m, 1h, 2d... while taskwise is open
//
// The server runs them (/api/run in main.py), as you and in your home folder.
// It only runs a script that was OK'd on this computer: a new or changed one
// is shown with its code first, whoever wrote it (the AI, another machine).
//
// The last output is kept on the note or task: x.runs[key] = { out, code, why, at,
// ms, host }, where key stands for the block's language and code, so an edited
// script starts with none. x.paused[key] stops one that repeats.
//
// Loaded before app.js: only declarations and event listeners here.
"use strict";

const SCRIPT_LANGS = { bash: "bash", sh: "bash", shell: "bash", python: "python", py: "python", python3: "python", js: "js", javascript: "js", node: "js" };
const SCRIPT_NAMES = { bash: "Bash", python: "Python", js: "JavaScript" };
// the script in a code block whose first line has `info` after the ```, or null
function scriptOf(info, code) {
  const [lang, run, ...opts] = info.trim().split(/\s+/);
  const l = SCRIPT_LANGS[(lang || "").toLowerCase()];
  if (!l || run !== "run") return null;
  const t = +(opts.find(o => /^timeout=\d+$/.test(o)) || "").slice(8);
  const e = opts.find(o => o.startsWith("every=")), m = /^every=(\d+)([mhd])$/.exec(e || "");
  const every = m ? Math.max(+m[1], 1) * { m: 60, h: 3600, d: 86400 }[m[2]] : 0;   // seconds
  return { lang: l, code, every, everyText: every ? `${Math.max(+m[1], 1)} ${{ m: "min", h: "h", d: +m[1] > 1 ? "days" : "day" }[m[2]]}` : "", badEvery: !!e && !every, plain: opts.includes("plain"), timeout: t || 60, key: scriptKey(l, code) };
}
function scriptKey(lang, code) {   // 53 bits (cyrb53): only tells the scripts of a note apart
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of `${lang}\n${code}`) {
    const c = ch.codePointAt(0);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
// every script in a note's text
function scriptsIn(body) {
  const found = [];
  MD.render(body, { script: (i, c) => { const s = scriptOf(i, c); if (s) found.push(s); return ""; } });
  return found;
}

// the note or task a script is in, and whether repeated ones still run in it:
// not once a task is done or archived, nor on a hibernating board
const scriptHome = id => info(id) || note(id);
const isTask = x => ws.notes.includes(x);
const repeatsIn = x => (isTask(x) ? !inArchive(x) && !asleep(boardOf(x)) : infoAwake(x));

// what's going on now, by "note or task id:script key": { ask } waiting for the OK,
// or { id, ctl, out } running
const scriptNow = new Map();

// for the ones that repeat, by the same key: when one was last tried here, and
// the last run of one that isn't OK'd on this computer (to not ask on and on)
const scriptTried = new Map(), scriptNoOk = new Map();
const nextRun = (at, s, last) => Math.max(last.at, scriptTried.get(at) || 0) + s.every;

// the text of a note or task, with its scripts. card: on a card the code stays out of sight
const noteMd = (x, card = false) => MD.render(x.body, { tasks: true, script: (i, c) => { const s = scriptOf(i, c); return s && scriptHtml(x, s, card); } });

const outText = s => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, "").replace(/\r\n/g, "\n").replace(/^.*\r(?=.)/gm, "").trimEnd();
const clockOf = d => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const isToday = d => d.toDateString() === new Date().toDateString();
const ranAt = t => { const d = new Date(t * 1000); return isToday(d) ? `ran at ${clockOf(d)}` : `ran ${ago(t)}`; };
// what a repeating script does next
function repeatText(x, s, last) {
  const at = `${x.id}:${s.key}`;
  if (s.badEvery) return "every= not understood: use 15m, 1h or 1d";
  if (!s.every) return "";
  if (isTask(x) && inArchive(x)) return `won't repeat: the task is ${isDone(x) ? "done" : "archived"}`;
  if (x.paused?.[s.key]) return "paused";
  if (last?.why === "password") return "";
  if (!last) return "starts once you run it";
  if (scriptNoOk.get(at) === last.at) return "won't repeat until you run and OK it here";
  const t = nextRun(at, s, last), d = new Date(t * 1000);
  return t <= nowSec() ? "again soon" : `again ${isToday(d) ? "" : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " "}at ${clockOf(d)}`;
}
function scriptHtml(x, s, card) {
  const now = scriptNow.get(`${x.id}:${s.key}`), last = x.runs?.[s.key];
  const btn = (act, label, cls = "") => `<button type="button" class="${cls}" data-scr-act="${act}">${label}</button>`;
  const code = `<pre><code>${esc(s.code)}</code></pre>`;
  const out = now && !now.ask ? now.out : last?.out;
  const body = out == null ? "" : outText(out);
  const failed = last && (last.why || last.code);
  const why = { timeout: `stopped after ${s.timeout} s`, output: "stopped: too much output", stopped: "stopped", password: "needs your password: press Run" }[last?.why] || `failed (exit ${last?.code})`;
  const rep = now ? "" : repeatText(x, s, last);
  const state = now?.ask ? "" : now ? "running…" : !last ? "not run yet"
    : `${failed ? `<b>${why}</b> · ` : ""}<span title="${esc(new Date(last.at * 1000).toLocaleString())}">${ranAt(last.at)}</span>${last.host ? ` on ${esc(last.host)}` : ""}`;
  return `<div class="scr ${failed && !now ? "failed" : ""}" data-scr="${x.id}:${s.key}" data-scr-card="${card ? 1 : ""}">
    <div class="scr-head"><span class="scr-lang">${SCRIPT_NAMES[s.lang]}</span>${s.every ? `<span class="scr-rep ${x.paused?.[s.key] || (isTask(x) && inArchive(x)) ? "off" : ""}" title="Runs again by itself every ${s.everyText}, while taskwise is open">${ICON.repeat}repeats every ${s.everyText}</span>` : ""}<span class="scr-state">${state}${rep ? ` · ${rep}` : ""}</span><span class="spacer"></span>
      ${s.every && last && !now ? btn("pause", x.paused?.[s.key] ? "Resume" : "Pause", "ghost") : ""}${now?.ask ? "" : now ? btn("stop", "Stop") : btn("run", last ? "Run again" : "Run")}</div>
    ${now?.ask ? `<div class="scr-ask"><b>This script is new or changed on this computer.</b> It can do anything you can do, deleting files included. Read it before you run it.${s.every ? ` <b>It will run again by itself every ${s.everyText}</b> while taskwise is open.` : ""}${code}
      <div class="scr-acts">${btn("ok", "Run it", "primary")}${btn("no", "Cancel")}</div></div>`
      : card ? "" : `<details${last || now ? "" : " open"}><summary>Script</summary>${code}</details>`}
    ${now?.ask || out == null ? "" : `<div class="scr-out">${!body ? `<p class="muted">${now ? "Nothing printed yet" : "It printed nothing"}</p>` : s.plain ? `<pre><code>${esc(body)}</code></pre>` : MD.render(body)}</div>`}
  </div>`;
}
// "+ script" in the editors: a block for one at the end, with the cursor in it
const addScriptBtn = () => `<button class="ne-add" data-add-script title="A script that runs on this computer, with its output shown here">${ICON.plusSm} script</button>`;
function addScriptTo(src) {
  const text = src.value.trimEnd(), start = "\n\n```bash run\n";
  src.value = `${text}${start}\n\`\`\`\n`;
  src.focus();
  src.setSelectionRange(text.length + start.length, text.length + start.length);
  src.oninput();
}
// draw a script again wherever it shows: its card, the open note
function paintScript(x, s) {
  for (const el of document.querySelectorAll(`[data-scr="${x.id}:${s.key}"]`)) {
    const open = el.querySelector("details")?.open;
    const t = document.createElement("template");
    t.innerHTML = scriptHtml(x, s, !!el.dataset.scrCard).trim();
    const d = t.content.querySelector("details");
    if (d && open != null) d.open = open;
    el.replaceWith(t.content.firstChild);
  }
}

// auto: started by the clock, so it never asks
async function runScript(id, s, { approve = false, auto = false } = {}) {
  const at = `${id}:${s.key}`, was = scriptNow.get(at);
  if (was && (auto || !was.ask)) return;   // running already, or asking
  scriptTried.set(at, nowSec());
  const now = { id: uid(), out: "" };
  const paint = () => { const x = scriptHome(id); if (x) paintScript(x, s); };
  scriptNow.set(at, now); paint();
  let end = null, error = "";
  try {
    const res = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: now.id, lang: s.lang, code: s.code, timeout: s.timeout, every: s.every, approve, auto, title: scriptHome(id)?.title || "" }) });
    if (auto && (res.status === 409 || res.status === 423)) {
      if (res.status === 409) scriptNoOk.set(at, scriptHome(id)?.runs?.[s.key]?.at);
      scriptNow.delete(at); paint(); return;
    }
    if (res.status === 409) { scriptNow.set(at, { ask: true }); paint(); return; }
    if (!res.ok) error = (await res.json().catch(() => ({}))).error || "Couldn't run it.";
    else {
      // one JSON object a line; empty ones only keep the connection alive
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "", drawn = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (rest + value).split("\n");
        rest = lines.pop();
        for (const l of lines) {
          if (!l) continue;
          const ev = JSON.parse(l);
          if (ev.t === "out") now.out += ev.d; else if (ev.t === "end") end = ev;
        }
        if (Date.now() - drawn > 200) { drawn = Date.now(); paint(); }
      }
    }
  } catch { error = "Lost the connection to taskwise."; }
  scriptNow.delete(at);
  const x = scriptHome(id);   // the board may have been loaded again meanwhile
  if (!x) return;
  if (end?.why === "password" && x.runs?.[s.key]) {   // a repeated one stops there, and keeps what it printed last
    x.runs = { ...x.runs, [s.key]: { ...x.runs[s.key], why: "password" } };
    saveRuns();
  } else if (end) {
    x.runs = { ...x.runs, [s.key]: { out: now.out, code: end.code, why: end.why, at: nowSec(), ms: end.ms, host: end.host } };
    const keys = new Set(scriptsIn(x.body).map(y => y.key));
    for (const k of Object.keys(x.runs)) if (!keys.has(k)) delete x.runs[k];   // of scripts changed since
    if (!Object.keys(x.runs).length) delete x.runs;
    for (const k of Object.keys(x.paused || {})) if (!keys.has(k)) delete x.paused[k];
    saveRuns();
  } else toast(esc(error || "The script was cut off."), 7000);
  paintScript(x, s);
}

// before the card's own click, which opens the note
document.addEventListener("click", e => {
  const el = e.target.closest?.("[data-scr]"); if (!el) return;
  const act = e.target.closest("[data-scr-act]")?.dataset.scrAct;
  if (!act) { if (e.target.closest(".scr-ask")) e.stopPropagation(); return; }   // reading the code
  e.preventDefault(); e.stopPropagation();
  const [id, key] = el.dataset.scr.split(":"), x = scriptHome(id), s = x && scriptsIn(x.body).find(y => y.key === key);
  if (!s) return;
  if (act === "run") runScript(id, s);
  else if (act === "ok") runScript(id, s, { approve: true });
  else if (act === "no") { scriptNow.delete(el.dataset.scr); paintScript(x, s); }
  else if (act === "pause") {
    const p = { ...x.paused };
    if (p[s.key]) delete p[s.key]; else p[s.key] = true;
    if (Object.keys(p).length) x.paused = p; else delete x.paused;
    saveRuns(); paintScript(x, s);
  }
  else if (act === "stop") fetch("/api/run/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: scriptNow.get(el.dataset.scr)?.id }) }).catch(() => {});
}, true);

// ---------- repeating ----------
// The tab used last runs the ones that are due: it takes the lock when it gets
// the focus, so what they print is saved from where you're working, and two
// tabs never run the same one.
let scriptClock = false;
function takeClock(steal) {
  navigator.locks?.request(`taskwise-scripts:${PROFILE}`, steal ? { steal: true } : {}, () => {
    scriptClock = true;
    return new Promise(() => {});   // until another tab takes it or this one closes
  }).catch(() => { scriptClock = false; });
}
function runDue() {
  if (!scriptClock || !ws || $("#conflict").classList.contains("show")) return;
  for (const x of [...ws.infoNotes, ...ws.notes]) {
    if (!x.runs || !repeatsIn(x)) continue;
    for (const s of scriptsIn(x.body)) {
      const last = x.runs[s.key], at = `${x.id}:${s.key}`;
      if (!s.every || !last || last.why === "password" || x.paused?.[s.key] || scriptNoOk.get(at) === last.at) continue;
      if (nowSec() >= nextRun(at, s, last)) runScript(x.id, s, { auto: true });
    }
  }
}
// once app.js is there; the popup of taskwise --add runs nothing
window.addEventListener("load", () => {
  if (POPUP) return;
  takeClock(document.hasFocus());
  window.addEventListener("focus", () => { if (!scriptClock) takeClock(true); });
  setInterval(runDue, 15000);
});
