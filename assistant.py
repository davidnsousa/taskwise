"""The board tools the AI chat uses, served to Claude Code over MCP.

taskwise's chat runs Claude Code (`claude -p`, see /api/chat in main.py) with
this file as its only MCP server: `python assistant.py` speaks MCP (JSON-RPC,
one message per line) on stdin/stdout. Claude Code gets no other tools - no
shell, no files - so all it can do is read and change the board through
these. Nothing is deleted from here: removing things stays in the app, where
it can be undone.

Every change reads board.json, changes it and writes it back under the same
lock the app's own saves take, so the two never overwrite each other. The
page notices the new version and loads it; Ctrl+Z there takes the chat's
changes back.
"""

import json
import os
import urllib.parse
import random
import re
import string
import sys
import time
from datetime import date

import main as tw

PALETTE = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#64748b", "#84cc16", "#f97316"]
OPEN_ONLY_TAGS = ("urgent", "waiting")
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


class ToolError(Exception):
    """A mistake in what was asked: told to the model, which can try again."""


def uid() -> str:
    # the page's ids: 8 random base-36 characters and 4 from the clock
    chars = string.ascii_lowercase + string.digits
    return "".join(random.choice(chars) for _ in range(8)) + _b36(int(time.time() * 1000))[-4:]


def _b36(n: int) -> str:
    chars = string.digits + string.ascii_lowercase
    out = ""
    while n:
        n, r = divmod(n, 36)
        out = chars[r] + out
    return out or "0"


def now() -> int:
    return int(time.time())


# ---------- reading and saving the board ----------

def read_board() -> dict:
    if tw.board_path() is None:
        raise ToolError("taskwise has no data folder yet - open taskwise once to choose one.")
    board = tw.load_board()
    for k in ("contacts", "contactLists", "templates", "mailTemplates", "infoNotes"):
        board.setdefault(k, [])
    return board


def change_board(fn):
    """Run fn(board) on the board as it is on disk and save the result."""
    p = tw.board_path()
    if p is None:
        raise ToolError("taskwise has no data folder yet - open taskwise once to choose one.")
    with tw.board_lock():
        board = read_board()
        result = fn(board)
        board["saved"] = now()
        tw.back_up(p)
        tw.write_json_atomic(p, board)
    return result


# ---------- finding things by id or name ----------

def _find(items, ref, what, label="name"):
    if not ref:
        raise ToolError(f"Say which {what}.")
    ref = str(ref).strip()
    for x in items:
        if x.get("id") == ref:
            return x
    named = [x for x in items if (x.get(label) or "").strip().lower() == ref.lower()]
    if len(named) == 1:
        return named[0]
    if len(named) > 1:
        raise ToolError(f"More than one {what} is called “{ref}”; use its id: " + ", ".join(x["id"] for x in named))
    names = ", ".join(f"“{x.get(label)}” ({x['id']})" for x in items[:40])
    raise ToolError(f"No {what} “{ref}”." + (f" There are: {names}" if names else ""))


def find_board(board, ref):
    return _find(board["boards"], ref, "board")


def find_section(board_, b, ref, create=True):
    """A section of board b by id or name; None for the board's general
    (unnamed) part. A name that isn't there yet becomes a new section."""
    if ref is None or str(ref).strip() == "":
        return None, False
    ref = str(ref).strip()
    for s in b.get("sections", []):
        if s["id"] == ref or s["name"].strip().lower() == ref.lower():
            return s, False
    if not create:
        raise ToolError(f"Board “{b['name']}” has no section “{ref}”.")
    s = {"id": uid(), "name": ref}
    b.setdefault("sections", []).append(s)
    return s, True


def find_task(board, ref):
    return _find(board["notes"], ref, "task", "title")


def find_note(board, ref):
    return _find(board["infoNotes"], ref, "note", "title")


def ensure_tags(board, names):
    """The tag names, tidied, each one added to the board's tags if new."""
    out = []
    for t in names or []:
        t = str(t).strip().lstrip("#").strip()
        if not t:
            continue
        known = next((x for x in board["tags"] if x["name"].lower() == t.lower()), None)
        if known is None:
            known = {"name": t, "color": PALETTE[len(board["tags"]) % len(PALETTE)]}
            board["tags"].append(known)
        if known["name"] not in out:
            out.append(known["name"])
    return out


def day_value(day, words=None):
    """A due or deadline as the page keeps it: { text, target, set }."""
    if day in (None, ""):
        return None
    try:
        d = date.fromisoformat(str(day).strip())
    except ValueError:
        raise ToolError(f"“{day}” is not a date: give it as YYYY-MM-DD.")
    today = date.today()
    text = (words or "").strip() or (f"{d.day} {MONTHS[d.month - 1]}" + (f" {d.year}" if d.year != today.year or d < today else ""))
    return {"text": text, "target": d.isoformat(), "set": today.isoformat()}


def place_at_start(board, n):
    """Put task n first in its board and section, as a new task in the app goes."""
    notes = board["notes"]
    if n in notes:
        notes.remove(n)
    same = lambda x: x.get("boardId") == n.get("boardId") and (x.get("sectionId") or None) == (n.get("sectionId") or None)
    at = next((i for i, x in enumerate(notes) if same(x)), -1)
    if at < 0:
        at = next((i for i, x in enumerate(notes) if x.get("boardId") == n.get("boardId")), -1)
    notes.insert(len(notes) if at < 0 else at, n)


# ---------- links and files ----------
# A link on a task, note or template is the id of a bookmark kept in some
# board's Links (board.bookmarks). A local file or folder is a file:// link.

def bookmarks(board):
    for b in board["boards"]:
        for x in b.get("bookmarks") or []:
            yield b, x


def bookmark(board, bid):
    return next((x for _, x in bookmarks(board) if x["id"] == bid), None)


def as_url(ref):
    """What the page would make of a typed address: a path becomes a file://
    link (as the page's fileUrl does), a bare domain an https:// one."""
    u = str(ref or "").strip()
    if not u:
        raise ToolError("A link needs an address or a file path.")
    if u.startswith("~/"):
        u = os.path.expanduser(u)
    if u.startswith("/"):
        folder = u.endswith("/") or os.path.isdir(u)
        return "file://" + "/".join(urllib.parse.quote(part, safe="") for part in u.rstrip("/").split("/")) + ("/" if folder else "")
    if re.match(r"^(https?|file|mailto|ftp):", u, re.I):
        return u
    if re.match(r"^[a-z][a-z0-9+.-]*:", u, re.I):
        raise ToolError(f"“{u}” is not a web address or a file path.")
    return "https://" + u


def link_title(url):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme == "file":
        return urllib.parse.unquote(parts.path).rstrip("/").split("/")[-1] or "/"
    return (parts.hostname or url).removeprefix("www.")


def resolve_link(board, ref, home):
    """A bookmark for ref: an existing one by id, exact title or address, or
    a new one in the Links of board `home`. ref: a string, or {url, title}."""
    title = None
    if isinstance(ref, dict):
        title = (ref.get("title") or "").strip() or None
        ref = ref.get("url") or ref.get("path") or ""
    ref = str(ref).strip()
    for _, x in bookmarks(board):
        if x["id"] == ref or (not title and (x.get("title") or "").strip().lower() == ref.lower()):
            return x, False
    url = as_url(ref)
    for _, x in bookmarks(board):
        if x.get("url") == url:
            return x, False
    if home is None:
        raise ToolError("Say which board's Links to keep the new link in (links_board).")
    x = {"id": uid(), "url": url, "title": title or link_title(url), "folderId": None}
    home.setdefault("bookmarks", []).append(x)
    return x, True


def link_summary(board, ids):
    out = []
    for i in ids or []:
        x = bookmark(board, i)
        if x:
            out.append({"id": x["id"], "title": x.get("title", ""), "url": x.get("url", "")})
    return out


# ---------- contacts and lists ----------

def contact_item(board, cid):
    c = next((x for x in board["contacts"] if x["id"] == cid), None)
    if c:
        return "contact", c
    l = next((x for x in board["contactLists"] if x["id"] == cid), None)
    return ("list", l) if l else (None, None)


def contact_label(c):
    return c.get("name") or c.get("email") or "(no name)"


def resolve_contact(board, ref, create=True, lists=True):
    """A contact (or list) by id, email or name; "Name <email>" or {name,
    email} for one that isn't there yet makes it. Returns (id, kind, new)."""
    name = email = None
    if isinstance(ref, dict):
        name, email = (ref.get("name") or "").strip(), (ref.get("email") or "").strip()
        ref = email or name
    ref = str(ref or "").strip()
    m = re.match(r"^(.*?)\s*<([^>]+@[^>]+)>$", ref)
    if m:
        name, email = m.group(1).strip().strip('"'), m.group(2).strip()
        ref = email
    elif "@" in ref and not email:
        email = ref
    low = ref.lower()
    for c in board["contacts"]:
        if c["id"] == ref or (c.get("email") or "").lower() == low:
            return c["id"], "contact", False
    if lists:
        for l in board["contactLists"]:
            if l["id"] == ref or (l.get("name") or "").strip().lower() == low:
                return l["id"], "list", False
    named = [c for c in board["contacts"] if (c.get("name") or "").strip().lower() == (name or ref).lower()]
    if len(named) == 1:
        return named[0]["id"], "contact", False
    if len(named) > 1:
        raise ToolError(f"More than one contact is called “{name or ref}”: " + ", ".join(f"{c.get('email') or c['id']}" for c in named))
    if create and email:
        c = {"id": uid(), "name": name or "", "email": email}
        board["contacts"].append(c)
        return c["id"], "contact", True
    raise ToolError(f"No contact{' or list' if lists else ''} “{ref}”. To add one, give the email too, as \"Name <email>\".")


def contacts_summary(board, ids):
    out = []
    for i in ids or []:
        kind, x = contact_item(board, i)
        if kind == "contact":
            out.append({"id": i, "contact": contact_label(x), "email": x.get("email", "")})
        elif kind == "list":
            out.append({"id": i, "list": x.get("name", "")})
    return out


def apply_attachments(board, x, args, home):
    """add_links / remove_links and add_contacts / remove_contacts on a task,
    a note or a template. Returns notes on what was made along the way."""
    made = []
    if args.get("links_board"):
        home = find_board(board, args["links_board"])
    for ref in args.get("add_links") or []:
        bm, new = resolve_link(board, ref, home)
        x["links"] = list(dict.fromkeys((x.get("links") or []) + [bm["id"]]))
        if new:
            made.append(f"Saved the link “{bm['title']}” in the Links of {home['name']}.")
    for ref in args.get("remove_links") or []:
        r = str(ref.get("url") if isinstance(ref, dict) else ref).strip()
        keep = []
        for i in x.get("links") or []:
            bm = bookmark(board, i)
            if bm and r in (bm["id"], bm.get("url"), (bm.get("title") or "")) or (bm and r.lower() == (bm.get("title") or "").lower()):
                continue
            keep.append(i)
        x["links"] = keep
    for ref in args.get("add_contacts") or []:
        cid, kind, new = resolve_contact(board, ref)
        x["contacts"] = list(dict.fromkeys((x.get("contacts") or []) + [cid]))
        if new:
            made.append(f"Added the contact {ref if isinstance(ref, str) else ref.get('email')} to the address book.")
    for ref in args.get("remove_contacts") or []:
        cid, _, _ = resolve_contact(board, ref, create=False)
        x["contacts"] = [i for i in x.get("contacts") or [] if i != cid]
    return made


# ---------- repeating ----------
WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def repeat_rule(r):
    """A repeat rule as the page keeps it ({text, unit, n, days, day, month,
    after}, see repeat.js), from {unit, every, weekdays, day, month,
    after_done, words}. None or {} stops it repeating."""
    if not r:
        return None
    unit = str(r.get("unit") or "").lower().rstrip("s")
    if unit not in ("day", "week", "month", "year"):
        raise ToolError("repeat.unit must be day, week, month or year.")
    n = max(1, int(r.get("every") or 1))
    rule = {"unit": unit, "n": n}
    days = sorted({int(d) % 7 for d in r.get("weekdays") or []}, key=lambda d: (d + 6) % 7)
    if days and unit == "week":
        rule["days"] = days
    if r.get("day") and unit in ("month", "year"):
        rule["day"] = max(1, min(31, int(r["day"])))
    if unit == "year" and r.get("month"):
        rule["month"] = max(1, min(12, int(r["month"]))) - 1
    if r.get("after_done"):
        rule["after"] = True
    text = (r.get("words") or "").strip()
    if not text:
        every = "every" if n == 1 else f"every {n}"
        if rule.get("after"):
            text = f"{n} {unit}{'s' if n > 1 else ''} after done"
        elif days:
            names = [WEEKDAYS[d] for d in days]
            text = "every weekday" if days == [1, 2, 3, 4, 5] and n == 1 else f"{every} {' and '.join(names) if n == 1 else unit + 's on ' + ' and '.join(names)}"
        elif unit == "month" and rule.get("day"):
            text = f"{every} month{'s' if n > 1 else ''} on the {ordinal(rule['day'])}"
        elif unit == "year" and rule.get("day") and "month" in rule:
            text = f"every {rule['day']} {['january','february','march','april','may','june','july','august','september','october','november','december'][rule['month']]}"
        else:
            text = f"{every} {unit}{'s' if n > 1 else ''}"
    rule["text"] = text
    return rule


# ---------- describing things back to the model ----------

def is_done(n):
    return "done" in (n.get("tags") or [])


def day_of(ts):
    """A saved time (seconds) as the local day, YYYY-MM-DD."""
    try:
        return date.fromtimestamp(int(ts)).isoformat()
    except (TypeError, ValueError, OverflowError, OSError):
        return None


def tick_text(t):
    """A ticked subtask's text: its Markdown is kept as "- [x] text"."""
    md = (t.get("md") or "").strip()
    return re.sub(r"^[-*+]\s+\[[xX]\]\s*", "", md)


def ticks(n):
    """The task's ticked subtasks, each with the day it was ticked."""
    return [{"subtask": tick_text(t), "ticked_on": day_of(t.get("at"))} for t in n.get("doneTicks") or []]


def task_summary(board, n, full=False):
    b = next((x for x in board["boards"] if x["id"] == n.get("boardId")), None)
    s = next((x for x in (b or {}).get("sections", []) if x["id"] == n.get("sectionId")), None)
    out = {
        "id": n["id"], "title": n.get("title", ""), "board": b["name"] if b else None,
        "section": s["name"] if s else None, "tags": n.get("tags", []), "done": is_done(n),
    }
    if is_done(n) and n.get("doneAt"):
        out["done_on"] = day_of(n["doneAt"])
    if n.get("due"):
        out["due"] = n["due"].get("target")
    if n.get("deadline"):
        out["deadline"] = n["deadline"].get("target")
    if n.get("archived"):
        out["archived"] = True
    if full:
        out["text"] = n.get("body", "")
        if n.get("doneTicks"):
            out["ticked_subtasks"] = ticks(n)
        if n.get("waitingFor") and not is_done(n):
            out["waiting_for"] = n["waitingFor"]
        if n.get("repeat"):
            out["repeats"] = n["repeat"].get("text") if isinstance(n["repeat"], dict) else n["repeat"]
        notes = [x for x in board["infoNotes"] if x["id"] in (n.get("notes") or [])]
        if notes:
            out["notes"] = [{"id": x["id"], "title": x.get("title", "")} for x in notes]
        if n.get("links"):
            out["links"] = link_summary(board, n["links"])
        if n.get("contacts"):
            out["contacts"] = contacts_summary(board, n["contacts"])
        deps = [x for x in board["notes"] if x["id"] in (n.get("deps") or [])]
        if deps:
            out["depends_on"] = [{"id": x["id"], "title": x.get("title", ""), "done": is_done(x)} for x in deps]
        needed = [x for x in board["notes"] if n["id"] in (x.get("deps") or [])]
        if needed:
            out["needed_by"] = [{"id": x["id"], "title": x.get("title", "")} for x in needed]
    elif n.get("body"):
        out["text_start"] = n["body"][:160]
    return out


def note_summary(board, x, full=False):
    b = next((y for y in board["boards"] if y["id"] == x.get("boardId")), None)
    out = {"id": x["id"], "title": x.get("title", ""), "board": b["name"] if b else None, "tags": x.get("tags", [])}
    if full:
        out["text"] = x.get("body", "")
        out["on_tasks"] = [{"id": n["id"], "title": n.get("title", "")} for n in board["notes"] if x["id"] in (n.get("notes") or [])]
        if x.get("links"):
            out["links"] = link_summary(board, x["links"])
        if x.get("contacts"):
            out["contacts"] = contacts_summary(board, x["contacts"])
    elif x.get("body"):
        out["text_start"] = x["body"][:160]
    return out


def holders_of(board, key, ref_id):
    """The tasks and notes that carry ref_id in their `key` list (links, contacts)."""
    return [{"id": n["id"], "title": n.get("title", ""), "kind": "task" if kind == "notes" else "note"}
            for kind in ("notes", "infoNotes") for n in board[kind] if ref_id in (n.get(key) or [])]


def describe(kind, ref):
    """One thing on the board, in full: what the chat is told when it's
    opened from that thing's menu ("Ask AI…"), and what get_item gives."""
    board = read_board()
    if kind == "task":
        return {"task": task_summary(board, find_task(board, ref), True)}
    if kind == "note":
        return {"note": note_summary(board, find_note(board, ref), True)}
    if kind == "template":
        t = _find(board["templates"], ref, "task template", "title")
        return {"task_template": {"id": t["id"], "title": t["title"], "text": t.get("body", ""), "tags": t.get("tags", []),
                                  "links": link_summary(board, t.get("links")), "contacts": contacts_summary(board, t.get("contacts"))}}
    if kind == "mail":
        t = _find(board["mailTemplates"], ref, "email template", "title")
        return {"email_template": {"id": t["id"], "name": t["title"], "subject": t.get("subject", ""), "text": t.get("body", ""),
                                   "goes_to": contacts_summary(board, t.get("contacts"))}}
    if kind in ("contact", "list"):
        c = next((x for x in board["contacts"] if x["id"] == ref), None)
        if c:
            item = {"id": c["id"], "name": c.get("name", ""), "email": c.get("email", "")}
            if c.get("note"):
                item["note"] = c["note"]
            if c.get("fields"):
                item["fields"] = c["fields"]
            item["lists"] = [l["name"] for l in board["contactLists"] if c["id"] in (l.get("members") or [])]
            item["on"] = holders_of(board, "contacts", c["id"])
            return {"contact": item}
        l = _find(board["contactLists"], ref, "contact list")
        return {"contact_list": {"id": l["id"], "name": l["name"], "members": contacts_summary(board, l.get("members")),
                                 "on": holders_of(board, "contacts", l["id"])}}
    if kind == "link":
        for bd, x in bookmarks(board):
            if x["id"] == ref:
                folder = next((f["name"] for f in bd.get("bmFolders") or [] if f["id"] == x.get("folderId")), None)
                return {"link": {"id": x["id"], "title": x.get("title", ""), "url": x.get("url", ""), "board": bd["name"],
                                 "folder": folder, "on": holders_of(board, "links", x["id"])}}
        raise ToolError(f"No link with the id {ref}.")
    if kind == "board":
        b = find_board(board, ref)
        tasks = [n for n in board["notes"] if n.get("boardId") == b["id"] and not n.get("archived")]
        secs = [{"id": None, "name": "(no section)"}] + b.get("sections", [])
        return {"board": {"id": b["id"], "name": b["name"], "sections": [{
            "name": s["name"],
            "open_tasks": [task_summary(board, n) for n in tasks if n.get("sectionId") == s["id"] and not is_done(n)],
            "done_tasks": sum(1 for n in tasks if n.get("sectionId") == s["id"] and is_done(n)),
        } for s in secs],
            "notes": [{"id": x["id"], "title": x.get("title", "")} for x in board["infoNotes"] if x.get("boardId") == b["id"]],
            "links": len(b.get("bookmarks") or [])}}
    if kind == "section":
        for b in board["boards"]:
            s = next((x for x in b.get("sections", []) if x["id"] == ref), None)
            if s:
                tasks = [n for n in board["notes"] if n.get("sectionId") == s["id"] and not n.get("archived")]
                return {"section": {"id": s["id"], "name": s["name"], "board": b["name"],
                                    "open_tasks": [task_summary(board, n) for n in tasks if not is_done(n)],
                                    "done_tasks": [task_summary(board, n) for n in tasks if is_done(n)][-20:]}}
        raise ToolError(f"No section with the id {ref}.")
    if kind == "tag":
        t = _find(board["tags"], ref, "tag")
        return {"tag": {"name": t["name"], "color": t.get("color"),
                        "tasks": [task_summary(board, n) for n in board["notes"] if t["name"] in (n.get("tags") or []) and not n.get("archived")][:80],
                        "notes": [{"id": x["id"], "title": x.get("title", "")} for x in board["infoNotes"] if t["name"] in (x.get("tags") or [])]}}
    raise ToolError(f"Unknown kind {kind}: one of task, note, template, mail, contact, list, link, board, section, tag.")


def t_get_item(args):
    return describe(args.get("kind") or "", args.get("id") or "")


# ---------- the tools ----------

def t_overview(args):
    board = read_board()
    groups = {g["id"]: g for g in board["groups"]}
    tasks = board["notes"]
    return {
        "today": date.today().isoformat() + " (" + date.today().strftime("%A") + ")",
        "groups": [g["name"] + (" (hibernating)" if g.get("hibernated") else "") for g in board["groups"]],
        "boards": [{
            "id": b["id"], "name": b["name"], "group": groups.get(b.get("groupId"), {}).get("name"),
            "hibernating": bool(b.get("hibernated") or groups.get(b.get("groupId"), {}).get("hibernated")),
            "sections": [{"id": s["id"], "name": s["name"]} for s in b.get("sections", [])],
            "open_tasks": sum(1 for n in tasks if n.get("boardId") == b["id"] and not is_done(n) and not n.get("archived")),
        } for b in board["boards"]],
        "tags": [t["name"] for t in board["tags"]],
        "task_templates": [{"id": t["id"], "title": t["title"]} for t in board["templates"]],
        "email_templates": [{"id": t["id"], "name": t["title"], "subject": t.get("subject", "")} for t in board["mailTemplates"]],
        "notes": len(board["infoNotes"]),
    }


def t_find_tasks(args):
    board = read_board()
    q = (args.get("query") or "").strip().lower()
    b = find_board(board, args["board"]) if args.get("board") else None
    tag = (args.get("tag") or "").strip().lower()
    due_by = args.get("due_by")
    done = args.get("done", "open")
    out = []
    for n in board["notes"]:
        if b and n.get("boardId") != b["id"]:
            continue
        if done == "open" and (is_done(n) or n.get("archived")):
            continue
        if done == "done" and not is_done(n):
            continue
        if tag and tag not in [t.lower() for t in n.get("tags") or []]:
            continue
        if due_by and not ((n.get("due") or {}).get("target", "9999") <= due_by or (n.get("deadline") or {}).get("target", "9999") <= due_by):
            continue
        if q and q not in f"{n.get('title', '')} {n.get('body', '')}".lower():
            continue
        out.append(task_summary(board, n))
    limit = int(args.get("limit") or 50)
    return {"count": len(out), "tasks": out[:limit]}


def t_find_done(args):
    board = read_board()
    since = (args.get("since") or "").strip()
    until = (args.get("until") or date.today().isoformat()).strip()
    for d in (since, until):
        try:
            date.fromisoformat(d)
        except ValueError:
            raise ToolError(f"“{d}” is not a date: give it as YYYY-MM-DD.")
    b = find_board(board, args["board"]) if args.get("board") else None
    inside = lambda d: d is not None and since <= d <= until
    done, ticked = [], []
    for n in board["notes"]:
        if b and n.get("boardId") != b["id"]:
            continue
        if is_done(n) and inside(day_of(n.get("doneAt"))):
            done.append(task_summary(board, n))
        for t in ticks(n):
            if inside(t["ticked_on"]):
                ticked.append({"task": n.get("title", ""), "task_id": n["id"], "task_done": is_done(n),
                               "board": task_summary(board, n)["board"], **t})
    return {"from": since, "to": until, "tasks_done": done, "subtasks_ticked": ticked}


def t_get_task(args):
    board = read_board()
    return task_summary(board, find_task(board, args["task"]), full=True)


def _apply_task_fields(board, n, args):
    if "title" in args and args["title"] is not None:
        n["title"] = str(args["title"]).strip()
    if "text" in args and args["text"] is not None:
        n["body"] = str(args["text"]).rstrip()
    if args.get("tags") is not None:
        n["tags"] = ensure_tags(board, args["tags"]) + (["done"] if is_done(n) and "done" not in [t.lower() for t in args["tags"]] else [])
    if args.get("add_tags"):
        n["tags"] = list(dict.fromkeys((n.get("tags") or []) + ensure_tags(board, args["add_tags"])))
    if args.get("remove_tags"):
        gone = {str(t).strip().lower() for t in args["remove_tags"]}
        n["tags"] = [t for t in n.get("tags") or [] if t.lower() not in gone]
    if "due" in args:
        n["due"] = day_value(args["due"], args.get("due_words"))
    if "deadline" in args:
        if args["deadline"] in (None, ""):
            n.pop("deadline", None)
        else:
            n["deadline"] = day_value(args["deadline"], args.get("deadline_words"))
    if args.get("waiting_for"):
        n["waitingFor"] = str(args["waiting_for"]).strip()
        n["tags"] = list(dict.fromkeys((n.get("tags") or []) + ensure_tags(board, ["waiting"])))
    for ref in args.get("add_depends_on") or []:
        d = find_task(board, ref)
        if d is n:
            raise ToolError("A task can't depend on itself.")
        n["deps"] = list(dict.fromkeys((n.get("deps") or []) + [d["id"]]))
    for ref in args.get("attach_notes") or []:
        x = find_note(board, ref)
        n["notes"] = [y for y in n.get("notes") or [] if y != x["id"]] + [x["id"]]
    for ref in args.get("remove_depends_on") or []:
        d = find_task(board, ref)
        n["deps"] = [i for i in n.get("deps") or [] if i != d["id"]]
    if "deps" in n and not n["deps"]:
        del n["deps"]
    if "repeat" in args:
        rule = repeat_rule(args["repeat"])
        if rule:
            if not (n.get("due") or {}).get("target") and not (n.get("deadline") or {}).get("target"):
                raise ToolError("A repeating task needs a due (or a deadline) to count from: give one too.")
            n["repeat"] = rule
        else:
            n.pop("repeat", None)
            n.pop("round", None)
    if args.get("archived") is True:
        n["archived"] = True
    elif args.get("archived") is False:
        n.pop("archived", None)


def t_create_task(args):
    title = (args.get("title") or "").strip()
    if not title:
        raise ToolError("A task needs a title.")

    def go(board):
        b = find_board(board, args.get("board"))
        s, new_section = find_section(board, b, args.get("section"))
        n = {"id": uid(), "boardId": b["id"], "sectionId": s["id"] if s else None, "title": title, "body": "",
             "tags": [], "due": None, "links": [], "created": now(), "updated": now()}
        tpl = None
        if args.get("template"):
            tpl = _find(board["templates"], args["template"], "task template", "title")
            n["body"] = tpl.get("body", "")
            n["tags"] = [t for t in tpl.get("tags", []) if any(x["name"] == t for x in board["tags"])]
            n["links"] = list(tpl.get("links", []))
            if tpl.get("contacts"):
                n["contacts"] = list(tpl["contacts"])
        _apply_task_fields(board, n, {k: v for k, v in args.items() if k != "title"})
        if tpl and args.get("tags") is None:
            n["tags"] = list(dict.fromkeys(n["tags"] + ensure_tags(board, args.get("add_tags") or [])))
        made = apply_attachments(board, n, args, b)
        place_at_start(board, n)
        out = {"created": task_summary(board, n, full=True)}
        if new_section:
            made.insert(0, f"Added a new section “{s['name']}” to {b['name']}.")
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_update_task(args):
    def go(board):
        n = find_task(board, args.get("task"))
        if args.get("board") or args.get("section") is not None:
            b = find_board(board, args["board"]) if args.get("board") else next(x for x in board["boards"] if x["id"] == n["boardId"])
            s, _ = find_section(board, b, args.get("section"))
            n["boardId"], n["sectionId"] = b["id"], s["id"] if s else None
            place_at_start(board, n)
        _apply_task_fields(board, n, args)
        made = apply_attachments(board, n, args, next((x for x in board["boards"] if x["id"] == n.get("boardId")), None))
        if args.get("done") is True and not is_done(n):
            n["tags"] = [t for t in n.get("tags") or [] if t not in OPEN_ONLY_TAGS] + ensure_tags(board, ["done"])
            # doneAt is left to the page: when it sees a done task without one
            # it stamps it, and adds the next round of a repeating task
        elif args.get("done") is False and is_done(n):
            n["tags"] = [t for t in n["tags"] if t != "done"]
            n.pop("archived", None)
        n["updated"] = now()
        out = {"updated": task_summary(board, n, full=True)}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_find_notes(args):
    board = read_board()
    q = (args.get("query") or "").strip().lower()
    out = [note_summary(board, x) for x in board["infoNotes"] if not q or q in f"{x.get('title', '')} {x.get('body', '')}".lower()]
    return {"count": len(out), "notes": out[: int(args.get("limit") or 50)]}


def t_get_note(args):
    board = read_board()
    return note_summary(board, find_note(board, args["note"]), full=True)


def t_create_note(args):
    title = (args.get("title") or "").strip()
    if not title and not (args.get("text") or "").strip():
        raise ToolError("A note needs a title or a text.")

    def go(board):
        x = {"id": uid(), "boardId": None, "title": title, "body": (args.get("text") or "").rstrip(),
             "tags": [t for t in ensure_tags(board, args.get("tags")) if t not in ("done", "waiting")],
             "links": [], "contacts": [], "created": now(), "updated": now()}
        if args.get("board"):
            x["boardId"] = find_board(board, args["board"])["id"]
        if args.get("pinned"):
            x["pinned"] = True
        on = [find_task(board, t) for t in args.get("attach_to_tasks") or [args.get("attach_to_task")] if t]
        home = find_board(board, x["boardId"]) if x["boardId"] else (find_board(board, on[0]["boardId"]) if on else None)
        made = apply_attachments(board, x, args, home)
        board["infoNotes"].append(x)
        for n in on:
            n["notes"] = [y for y in n.get("notes") or [] if y != x["id"]] + [x["id"]]
        out = {"created": note_summary(board, x, full=True)}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_update_note(args):
    def go(board):
        x = find_note(board, args.get("note"))
        if args.get("title") is not None:
            x["title"] = str(args["title"]).strip()
        if args.get("text") is not None:
            x["body"] = str(args["text"]).rstrip()
        if args.get("tags") is not None:
            x["tags"] = [t for t in ensure_tags(board, args["tags"]) if t not in ("done", "waiting")]
        if args.get("board") is not None:
            x["boardId"] = find_board(board, args["board"])["id"] if args["board"] else None
        if args.get("attach_to_task"):
            n = find_task(board, args["attach_to_task"])
            n["notes"] = [y for y in n.get("notes") or [] if y != x["id"]] + [x["id"]]
        made = apply_attachments(board, x, args, find_board(board, x["boardId"]) if x.get("boardId") else None)
        x["updated"] = now()
        out = {"updated": note_summary(board, x, full=True)}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_save_task_template(args):
    title = (args.get("title") or "").strip()
    if not title:
        raise ToolError("A task template needs a title: new tasks are offered it by that name.")

    def go(board):
        old = next((t for t in board["templates"] if t["title"].lower() == title.lower() or t["id"] == title), None)
        t = old or {"id": uid(), "title": title, "body": "", "tags": [], "links": [], "contacts": []}
        if args.get("new_title"):
            t["title"] = str(args["new_title"]).strip()
        if args.get("text") is not None:
            t["body"] = str(args["text"]).rstrip()
        if args.get("tags") is not None:
            t["tags"] = [x for x in ensure_tags(board, args["tags"]) if x not in ("done", "waiting")]
        made = apply_attachments(board, t, args, None)
        if not old:
            board["templates"].append(t)
        out = {"updated" if old else "created": {"id": t["id"], "title": t["title"], "tags": t["tags"],
               "links": link_summary(board, t["links"]), "contacts": contacts_summary(board, t["contacts"])}}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_save_email_template(args):
    name = (args.get("name") or args.get("subject") or "").strip()
    if not name:
        raise ToolError("An email template needs a name or a subject.")

    def go(board):
        old = next((t for t in board["mailTemplates"] if t["title"].lower() == name.lower()), None)
        t = old or {"id": uid(), "title": name, "contacts": []}
        t["subject"] = (args.get("subject") or "").strip() if args.get("subject") is not None else t.get("subject", "")
        t["body"] = (args.get("text") or "").rstrip() if args.get("text") is not None else t.get("body", "")
        if args.get("new_name"):
            t["title"] = str(args["new_name"]).strip()
        made = []
        for ref in args.get("add_contacts") or []:
            cid, _, new = resolve_contact(board, ref)
            t["contacts"] = list(dict.fromkeys((t.get("contacts") or []) + [cid]))
            if new:
                made.append(f"Added the contact {ref if isinstance(ref, str) else ref.get('email')} to the address book.")
        for ref in args.get("remove_contacts") or []:
            cid, _, _ = resolve_contact(board, ref, create=False)
            t["contacts"] = [i for i in t.get("contacts") or [] if i != cid]
        if not old:
            board["mailTemplates"].append(t)
        out = {"updated" if old else "created": {"id": t["id"], "name": t["title"], "subject": t["subject"], "goes_to": contacts_summary(board, t.get("contacts"))}}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_create_board(args):
    name = (args.get("name") or "").strip()
    if not name:
        raise ToolError("A board needs a name.")

    def go(board):
        if args.get("group"):
            g = _find(board["groups"], args["group"], "group")
        elif board["groups"]:
            g = board["groups"][0]
        else:
            g = {"id": uid(), "name": "General", "color": "#64748b"}
            board["groups"].append(g)
        b = {"id": uid(), "groupId": g["id"], "name": name, "color": PALETTE[len(board["boards"]) % len(PALETTE)],
             "bookmarks": [], "sections": [], "bookmarksOpen": False}
        for s in args.get("sections") or []:
            if str(s).strip():
                b["sections"].append({"id": uid(), "name": str(s).strip()})
        board["boards"].append(b)
        return {"created": {"id": b["id"], "name": name, "group": g["name"], "sections": [s["name"] for s in b["sections"]]}}
    return change_board(go)


def t_create_section(args):
    def go(board):
        b = find_board(board, args.get("board"))
        s, new = find_section(board, b, args.get("name"))
        if s is None:
            raise ToolError("A section needs a name.")
        return {"created" if new else "exists": {"id": s["id"], "name": s["name"], "board": b["name"]}}
    return change_board(go)


def t_find_contacts(args):
    board = read_board()
    q = (args.get("query") or "").strip().lower()
    lst = _find(board["contactLists"], args["list"], "contact list") if args.get("list") else None
    out = []
    for c in board["contacts"]:
        if lst and c["id"] not in (lst.get("members") or []):
            continue
        hay = " ".join([c.get("name", ""), c.get("email", ""), c.get("note", ""), *map(str, (c.get("fields") or {}).values())]).lower()
        if q and q not in hay:
            continue
        item = {"id": c["id"], "name": c.get("name", ""), "email": c.get("email", "")}
        if c.get("note"):
            item["note"] = c["note"]
        if c.get("fields"):
            item["fields"] = c["fields"]
        item["lists"] = [l["name"] for l in board["contactLists"] if c["id"] in (l.get("members") or [])]
        out.append(item)
    lists = [{"id": l["id"], "name": l["name"], "members": len(l.get("members") or [])}
             for l in board["contactLists"] if not q or q in l["name"].lower()]
    on = []
    if len(out) == 1:
        on = [{"id": n["id"], "title": n.get("title", ""), "kind": "task" if n in board["notes"] else "note"}
              for n in board["notes"] + board["infoNotes"] if out[0]["id"] in (n.get("contacts") or [])]
    names = {}
    for c in board["contacts"]:
        for k in c.get("fields") or {}:
            names[k] = names.get(k, 0) + 1
    res = {"count": len(out), "contacts": out[: int(args.get("limit") or 50)], "lists": lists,
           "field_names_in_use": sorted(names, key=lambda k: -names[k])}
    if on:
        res["first_contact_is_on"] = on
    return res


def t_save_contact(args):
    def go(board):
        c = None
        if args.get("contact"):
            cid, kind, _ = resolve_contact(board, args["contact"], create=False, lists=False)
            c = contact_item(board, cid)[1]
        elif args.get("email"):
            c = next((x for x in board["contacts"] if (x.get("email") or "").lower() == args["email"].strip().lower()), None)
        new = c is None
        if new:
            if not (args.get("name") or args.get("email")):
                raise ToolError("A new contact needs a name or an email.")
            c = {"id": uid(), "name": "", "email": ""}
            board["contacts"].append(c)
        for k in ("name", "email", "note"):
            if args.get(k) is not None:
                v = str(args[k]).strip()
                if v or k != "note":
                    c[k] = v
                else:
                    c.pop(k, None)
        if args.get("fields"):
            fields = c.setdefault("fields", {})
            for k, v in args["fields"].items():
                if v in (None, ""):
                    fields.pop(k, None)
                else:
                    fields[str(k)] = str(v)
            if not fields:
                c.pop("fields")
        for ref in args.get("add_to_lists") or []:
            l = _find(board["contactLists"], ref, "contact list")
            l["members"] = list(dict.fromkeys((l.get("members") or []) + [c["id"]]))
        for ref in args.get("remove_from_lists") or []:
            l = _find(board["contactLists"], ref, "contact list")
            l["members"] = [m for m in l.get("members") or [] if m != c["id"]]
        lists = [l["name"] for l in board["contactLists"] if c["id"] in (l.get("members") or [])]
        return {"created" if new else "updated": {**{k: v for k, v in c.items()}, "lists": lists}}
    return change_board(go)


def t_save_contact_list(args):
    def go(board):
        l = None
        ref = args.get("list") or args.get("name")
        if ref:
            l = next((x for x in board["contactLists"] if x["id"] == ref or x["name"].strip().lower() == str(ref).strip().lower()), None)
        new = l is None
        if new:
            if not (args.get("name") or args.get("list")):
                raise ToolError("A new list needs a name.")
            l = {"id": uid(), "name": str(args.get("name") or args["list"]).strip(), "members": [],
                 "color": PALETTE[len(board["contactLists"]) % len(PALETTE)]}
            board["contactLists"].append(l)
        if args.get("new_name"):
            l["name"] = str(args["new_name"]).strip()
        if args.get("color"):
            l["color"] = str(args["color"]).strip()
        made = []
        for ref in args.get("add_members") or []:
            cid, kind, created = resolve_contact(board, ref, lists=False)
            l["members"] = list(dict.fromkeys((l.get("members") or []) + [cid]))
            if created:
                made.append(f"Added the contact {ref if isinstance(ref, str) else ref.get('email')} to the address book.")
        for ref in args.get("remove_members") or []:
            cid, _, _ = resolve_contact(board, ref, create=False, lists=False)
            l["members"] = [m for m in l.get("members") or [] if m != cid]
        out = {"created" if new else "updated": {"id": l["id"], "name": l["name"],
               "members": [contact_label(c) for c in board["contacts"] if c["id"] in l["members"]]}}
        if made:
            out["also"] = made
        return out
    return change_board(go)


def t_find_links(args):
    board = read_board()
    q = (args.get("query") or "").strip().lower()
    b = find_board(board, args["board"]) if args.get("board") else None
    out = []
    for bd, x in bookmarks(board):
        if b and bd is not b:
            continue
        if q and q not in f"{x.get('title', '')} {urllib.parse.unquote(x.get('url', ''))}".lower():
            continue
        folder = next((f["name"] for f in bd.get("bmFolders") or [] if f["id"] == x.get("folderId")), None)
        out.append({"id": x["id"], "title": x.get("title", ""), "url": x.get("url", ""), "board": bd["name"], "folder": folder})
    return {"count": len(out), "links": out[: int(args.get("limit") or 50)]}


def t_add_link(args):
    def go(board):
        b = find_board(board, args.get("board"))
        url = as_url(args.get("url") or args.get("path"))
        old = next(((bd, x) for bd, x in bookmarks(board) if x.get("url") == url), None)
        if old:
            return {"exists": {"id": old[1]["id"], "title": old[1].get("title"), "url": url, "board": old[0]["name"]}}
        folder_id = None
        if args.get("folder"):
            name = str(args["folder"]).strip()
            f = next((f for f in b.get("bmFolders") or [] if f["name"].strip().lower() == name.lower() or f["id"] == name), None)
            if f is None:
                f = {"id": uid(), "name": name, "parentId": None}
                b.setdefault("bmFolders", []).append(f)
            folder_id = f["id"]
        x = {"id": uid(), "url": url, "title": (args.get("title") or "").strip() or link_title(url), "folderId": folder_id}
        b.setdefault("bookmarks", []).append(x)
        return {"created": {"id": x["id"], "title": x["title"], "url": url, "board": b["name"]}}
    return change_board(go)


def t_save_tag(args):
    name = (args.get("name") or "").strip().lstrip("#")
    if not name:
        raise ToolError("Say which tag.")

    def go(board):
        t = next((x for x in board["tags"] if x["name"].lower() == name.lower()), None)
        new = t is None
        if new:
            t = {"name": name, "color": PALETTE[len(board["tags"]) % len(PALETTE)]}
            board["tags"].append(t)
        if args.get("color"):
            t["color"] = str(args["color"]).strip()
        renamed = 0
        to = (args.get("rename_to") or "").strip().lstrip("#")
        if to and to != t["name"]:
            if t["name"] in ("done", "waiting"):
                raise ToolError(f"The {t['name']} tag means something to taskwise and keeps its name.")
            if any(x["name"].lower() == to.lower() for x in board["tags"] if x is not t):
                raise ToolError(f"There is already a tag “{to}”.")
            old = t["name"]
            t["name"] = to
            for x in board["notes"] + board["infoNotes"] + board["templates"]:
                if old in (x.get("tags") or []):
                    x["tags"] = list(dict.fromkeys(to if y == old else y for y in x["tags"]))
                    renamed += 1
        out = {"created" if new else "updated": dict(t)}
        if renamed:
            out["also"] = [f"Renamed it on {renamed} tasks, notes and templates."]
        return out
    return change_board(go)


# ---------- tool descriptions for the model ----------

_DAY = {"type": ["string", "null"], "description": "A day as YYYY-MM-DD (work it out from today's date); null or \"\" clears it."}
_TAGS = {"type": "array", "items": {"type": "string"}}
_LINK = {"anyOf": [{"type": "string"}, {"type": "object", "properties": {"url": {"type": "string"}, "title": {"type": "string"}}, "required": ["url"]}]}
_CONTACT = {"anyOf": [{"type": "string"}, {"type": "object", "properties": {"name": {"type": "string"}, "email": {"type": "string"}}}]}
_ATTACH = {
    "add_links": {"type": "array", "items": _LINK, "description": "web addresses, or local files and folders by path (/home/…, ~/…), as strings or {url, title}; an existing link by id or title is reused"},
    "remove_links": {"type": "array", "items": {"type": "string"}, "description": "link id, title or address"},
    "links_board": {"type": "string", "description": "board whose Links keep new links (default: its own board)"},
    "add_contacts": {"type": "array", "items": _CONTACT, "description": "contacts or lists by name, email or id; \"Name <email>\" adds a new contact"},
    "remove_contacts": {"type": "array", "items": {"type": "string"}},
}
_REPEAT = {"type": ["object", "null"], "description": "repeat rule; null stops it. Needs a due or deadline to count from.",
           "properties": {"unit": {"type": "string", "enum": ["day", "week", "month", "year"]}, "every": {"type": "integer", "description": "every n units, default 1"},
                          "weekdays": {"type": "array", "items": {"type": "integer"}, "description": "0=Sunday … 6=Saturday, for unit week"},
                          "day": {"type": "integer", "description": "day of the month (31 = last), for month/year"}, "month": {"type": "integer", "description": "1-12, for year"},
                          "after_done": {"type": "boolean", "description": "count from the day it's done"}, "words": {"type": "string", "description": "how to show it, like \"every monday\""}}}

TOOLS = [
    ("get_item", t_get_item, "Read one thing in full by its kind and id: a task, note, task template (template), email template (mail), contact, contact list (list), link, board, section or tag (its id is its name). With where it's used: the tasks and notes a link or contact is on, a board's or section's tasks, a tag's tasks.",
     {"kind": {"type": "string", "enum": ["task", "note", "template", "mail", "contact", "list", "link", "board", "section", "tag"]},
      "id": {"type": "string"}}, ["kind", "id"]),
    ("overview", t_overview,
     "Today's date, every group and board (with ids, sections and open task counts), the tags, and the task and email templates. Call this first to learn the board names.",
     {}, []),
    ("find_tasks", t_find_tasks,
     "Search tasks by words in their title or text, board, tag, due date or whether they're done. Returns short summaries; use get_task for one task's full text.",
     {"query": {"type": "string"}, "board": {"type": "string", "description": "board name or id"}, "tag": {"type": "string"},
      "due_by": {"type": "string", "description": "only tasks due (or with a deadline) on or before this day, YYYY-MM-DD"},
      "done": {"type": "string", "enum": ["open", "done", "any"], "description": "default open"}, "limit": {"type": "integer"}}, []),
    ("find_done", t_find_done,
     "What got done between two days: the tasks marked done (with the day) and the subtasks ticked (with the day and their task). Use it for \"what did I do this week\", reports and summaries.",
     {"since": {"type": "string", "description": "first day, YYYY-MM-DD"}, "until": {"type": "string", "description": "last day, YYYY-MM-DD; default today"},
      "board": {"type": "string", "description": "board name or id"}}, ["since"]),
    ("get_task", t_get_task, "One task in full: its Markdown text with subtasks, tags, due, deadline and attached notes.",
     {"task": {"type": "string", "description": "task id, or its exact title"}}, ["task"]),
    ("create_task", t_create_task,
     "Add a task to a board. Its text is Markdown; `- [ ] something` lines are subtasks. A section named that isn't on the board yet is added. A template fills in its text, tags and links.",
     {"board": {"type": "string", "description": "board name or id"}, "section": {"type": "string", "description": "section name or id; leave out for the board's top part"},
      "title": {"type": "string"}, "text": {"type": "string", "description": "Markdown, without the title"},
      "tags": _TAGS, "due": {**_DAY, "description": "when to work on it, YYYY-MM-DD"},
      "due_words": {"type": "string", "description": "the words the person used for the due, like \"next week\", shown on the card"},
      "deadline": {**_DAY, "description": "when it must be done, YYYY-MM-DD"},
      "waiting_for": {"type": "string", "description": "what it waits for; also tags it waiting"},
      "template": {"type": "string", "description": "task template title or id to start from"},
      "add_depends_on": {"type": "array", "items": {"type": "string"}, "description": "tasks (id or title) this one waits on"},
      "repeat": _REPEAT, **_ATTACH}, ["board", "title"]),
    ("update_task", t_update_task,
     "Change a task: its title, text, tags, due, deadline, repeat, links, files, contacts, dependencies, board or section, or mark it done, not done or archived. Only the fields given change.",
     {"task": {"type": "string", "description": "task id, or its exact title"}, "title": {"type": "string"},
      "text": {"type": "string", "description": "the whole new Markdown text"}, "tags": {**_TAGS, "description": "replaces all tags"},
      "add_tags": _TAGS, "remove_tags": _TAGS, "due": _DAY, "due_words": {"type": "string"}, "deadline": _DAY,
      "waiting_for": {"type": "string"}, "done": {"type": "boolean"},
      "board": {"type": "string", "description": "move it to this board"}, "section": {"type": "string", "description": "move it to this section"},
      "add_depends_on": {"type": "array", "items": {"type": "string"}}, "remove_depends_on": {"type": "array", "items": {"type": "string"}},
      "repeat": _REPEAT, "archived": {"type": "boolean"}, **_ATTACH}, ["task"]),
    ("find_notes", t_find_notes, "Search the notes (text to keep that isn't a task) by words.",
     {"query": {"type": "string"}, "limit": {"type": "integer"}}, []),
    ("get_note", t_get_note, "One note in full, and the tasks it's attached to.",
     {"note": {"type": "string", "description": "note id, or its exact title"}}, ["note"]),
    ("create_note", t_create_note, "Add a note: Markdown text to keep, on a board or on none, optionally attached to a task, with links, files and contacts.",
     {"title": {"type": "string"}, "text": {"type": "string"}, "tags": _TAGS, "board": {"type": "string"},
      "attach_to_task": {"type": "string", "description": "task id or exact title"}, **_ATTACH}, []),
    ("update_note", t_update_note, "Change a note's title, text, tags, board, links, files or contacts, or attach it to a task.",
     {"note": {"type": "string"}, "title": {"type": "string"}, "text": {"type": "string"}, "tags": _TAGS,
      "board": {"type": ["string", "null"]}, "attach_to_task": {"type": "string"}, **_ATTACH}, ["note"]),
    ("save_task_template", t_save_task_template,
     "Add or change a task template: a ready-made task (title, Markdown text with `- [ ]` subtasks, tags, links, files, contacts) that new tasks can start from. One with this title is changed; only the fields given change. New links need links_board.",
     {"title": {"type": "string", "description": "its title (or id); a new one if no template has it"}, "new_title": {"type": "string"},
      "text": {"type": "string"}, "tags": _TAGS, **_ATTACH}, ["title"]),
    ("save_email_template", t_save_email_template,
     "Save an email template: a name, a subject and a text. Words in braces are placeholders: {name}, {first name}, {email} or a contact field like {company} are filled from the contact; others, like {invoice number}, are typed in when used. One with the same name is updated.",
     {"name": {"type": "string"}, "new_name": {"type": "string"}, "subject": {"type": "string"}, "text": {"type": "string"},
      "add_contacts": {"type": "array", "items": _CONTACT, "description": "who it always goes to: contacts or lists"},
      "remove_contacts": {"type": "array", "items": {"type": "string"}}}, ["name"]),
    ("create_board", t_create_board, "Add a board, in a group (the first group if none is named), with sections if you like.",
     {"name": {"type": "string"}, "group": {"type": "string"}, "sections": {"type": "array", "items": {"type": "string"}}}, ["name"]),
    ("create_section", t_create_section, "Add a section to a board.",
     {"board": {"type": "string"}, "name": {"type": "string"}}, ["board", "name"]),
    ("find_contacts", t_find_contacts, "Search the address book (name, email, note, fields) and the contact lists; for one match, also the tasks and notes it's on.",
     {"query": {"type": "string"}, "list": {"type": "string", "description": "only the members of this list"}, "limit": {"type": "integer"}}, []),
    ("save_contact", t_save_contact, "Add a contact, or change one (found by `contact`, or by its email): name, email, note, fields (like phone or school; an empty value removes one) and the lists it's in. Name fields the way the other contacts do: find_contacts gives field_names_in_use.",
     {"contact": {"type": "string", "description": "the contact to change: id, email or name"}, "name": {"type": "string"}, "email": {"type": "string"},
      "note": {"type": "string"}, "fields": {"type": "object", "additionalProperties": {"type": ["string", "null"]}},
      "add_to_lists": {"type": "array", "items": {"type": "string"}}, "remove_from_lists": {"type": "array", "items": {"type": "string"}}}, []),
    ("save_contact_list", t_save_contact_list, "Add a contact list, or change one: rename it, recolor it, add or take off members (\"Name <email>\" adds a new contact too).",
     {"list": {"type": "string", "description": "the list's name or id; a new list if none has it"}, "name": {"type": "string"}, "new_name": {"type": "string"},
      "color": {"type": "string", "description": "#rrggbb"}, "add_members": {"type": "array", "items": _CONTACT}, "remove_members": {"type": "array", "items": {"type": "string"}}}, []),
    ("find_links", t_find_links, "Search the links and files kept in the boards' Links, by title or address.",
     {"query": {"type": "string"}, "board": {"type": "string"}, "limit": {"type": "integer"}}, []),
    ("add_link", t_add_link, "Keep a link or a local file or folder in a board's Links (optionally in a folder there), without putting it on a task. To put one on a task, note or template, use their add_links.",
     {"board": {"type": "string"}, "url": {"type": "string", "description": "web address, or a file or folder path"}, "title": {"type": "string"},
      "folder": {"type": "string", "description": "folder in the board's Links; made if new"}}, ["board", "url"]),
    ("save_tag", t_save_tag, "Add a tag, change its colour, or rename it everywhere it's used.",
     {"name": {"type": "string"}, "color": {"type": "string", "description": "#rrggbb"}, "rename_to": {"type": "string"}}, ["name"]),
]
HANDLERS = {name: fn for name, fn, *_ in TOOLS}
# tools that change the board: the page reloads it after one of these
# ---------- the popup of taskwise --add ----------

def _day(args, key):
    d = args.get(key)
    return (d.get("target"), d.get("text")) if isinstance(d, dict) else (None, None)


def add_item(kind, args):
    """Add what was filled in there. Returns { kind, id, title, where, exists }."""
    if kind in ("task", "link") and not args.get("board"):
        if read_board()["boards"]:
            raise ToolError("Pick a board.")
        args = {**args, "board": t_create_board({"name": "Inbox"})["created"]["id"]}
    # what tasks and notes share; links and contacts are ids, or {url, title}
    # and {name, email} for new ones
    both = {**{k: args.get(k) for k in ("title", "text", "board", "tags")},
            "add_links": args.get("links"), "add_contacts": args.get("people")}
    if kind == "task":
        (due, due_words), (deadline, deadline_words) = _day(args, "due"), _day(args, "deadline")
        r = args.get("repeat") if isinstance(args.get("repeat"), dict) else None
        x = t_create_task({**both, "section": args.get("section"), "due": due, "due_words": due_words,
                           "deadline": deadline, "deadline_words": deadline_words,
                           "waiting_for": args.get("waiting_for"), "add_depends_on": args.get("deps"),
                           "attach_notes": args.get("notes"),
                           # the page's rule (repeat.js), as repeat_rule takes it
                           "repeat": r and {"unit": r.get("unit"), "every": r.get("n"), "weekdays": r.get("days"), "day": r.get("day"),
                                            "month": r["month"] + 1 if isinstance(r.get("month"), int) else None,
                                            "after_done": r.get("after"), "words": r.get("text")}})["created"]
        return {"kind": kind, "id": x["id"], "title": x["title"], "where": x["board"]}
    if kind == "note":
        x = t_create_note({**both, "links_board": args.get("links_board"), "attach_to_tasks": args.get("tasks"),
                           "pinned": args.get("pinned")})["created"]
        return {"kind": kind, "id": x["id"], "title": x["title"] or "Note", "where": "Notes"}
    if kind == "link":
        # several files can be picked at once
        rows = args.get("items") or [{"url": args.get("url"), "title": args.get("title")}]
        for r in rows:
            as_url(r.get("url"))   # all of them good before any is added
        got = [t_add_link({"url": r.get("url"), "title": r.get("title"), "board": args["board"], "folder": args.get("folder")}) for r in rows]
        x = next((r["created"] for r in got if "created" in r), None) or got[0]["exists"]
        return {"kind": kind, "id": x["id"], "title": x["title"] + (f" and {len(got) - 1} more" if len(got) > 1 else ""),
                "where": f"the Links of {x['board']}", "exists": all("exists" in r for r in got)}
    if kind != "contact":
        raise ToolError("Pick what to add.")

    def go(board):
        ids, new = [], 0
        for r in args.get("contacts") or []:
            name, email = str(r.get("name") or "").strip(), str(r.get("email") or "").strip()
            if not name and not email:
                continue
            c = next((c for c in board["contacts"] if email and (c.get("email") or "").lower() == email.lower()), None)
            if c is None:
                c = {"id": uid(), "name": "", "email": email}
                board["contacts"].append(c)
                new += 1
            # someone already there only gets what was missing
            c["name"] = c.get("name") or name
            if r.get("note") and not c.get("note"):
                c["note"] = str(r["note"])
            for k, v in (r.get("fields") or {}).items():
                c.setdefault("fields", {}).setdefault(str(k), str(v))
            ids.append(c)
        if not ids:
            raise ToolError("Give a name or an email.")
        for ref in args.get("lists") or []:
            l = _find(board["contactLists"], ref, "contact list")
            l["members"] = list(dict.fromkeys((l.get("members") or []) + [c["id"] for c in ids]))
        title = contact_label(ids[0]) + (f" and {len(ids) - 1} more" if len(ids) > 1 else "")
        return {"kind": kind, "id": ids[0]["id"], "title": title, "where": "Contacts", "exists": not new}
    return change_board(go)


READ_ONLY = {"get_item", "overview", "find_tasks", "find_done", "get_task", "find_notes", "get_note", "find_contacts", "find_links"}


def tool_list():
    return [{"name": name, "description": desc,
             "inputSchema": {"type": "object", "properties": props, "required": req}}
            for name, _, desc, props, req in TOOLS]


def call_tool(name, args):
    fn = HANDLERS.get(name)
    if fn is None:
        return f"No tool called {name}.", True
    try:
        return json.dumps(fn(args or {}), ensure_ascii=False, indent=1), False
    except ToolError as e:
        return str(e), True
    except (ValueError, OSError) as e:
        return f"Couldn't do that: {e}", True


# ---------- MCP over stdio ----------

def serve():
    def send(msg):
        sys.stdout.write(json.dumps(msg, ensure_ascii=False) + "\n")
        sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        mid, method = msg.get("id"), msg.get("method")
        if mid is None:   # a notification: nothing to answer
            continue
        if method == "initialize":
            version = (msg.get("params") or {}).get("protocolVersion") or "2025-06-18"
            send({"jsonrpc": "2.0", "id": mid, "result": {
                "protocolVersion": version, "capabilities": {"tools": {}},
                "serverInfo": {"name": "taskwise", "version": "1"}}})
        elif method == "tools/list":
            send({"jsonrpc": "2.0", "id": mid, "result": {"tools": tool_list()}})
        elif method == "tools/call":
            p = msg.get("params") or {}
            text, err = call_tool(p.get("name"), p.get("arguments"))
            send({"jsonrpc": "2.0", "id": mid, "result": {"content": [{"type": "text", "text": text}], "isError": err}})
        elif method == "ping":
            send({"jsonrpc": "2.0", "id": mid, "result": {}})
        else:
            send({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"unknown method {method}"}})


if __name__ == "__main__":
    serve()
