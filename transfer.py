"""Moving or copying things from one profile to another (see /api/transfer in
main.py). Each profile is a board file of its own; transfer() takes both, as
read, and changes them in place.

What a thing uses goes along with it:
- tags: made in the other profile, with their colour, when it has none by that name
- contacts and lists: matched there by email (or name), else copied. They stay
  in this profile's address book, unless they are what is being moved
- links: matched there by address, else copied into the Links of the board the
  thing goes to
- notes attached to a task: moved with it, or copied when a task that stays has
  them too
Dependencies hold between tasks that go together, and are dropped otherwise.

In the data "notes" are the tasks and "infoNotes" the notes.
"""

import copy as _copy
import random
import string
import urllib.parse

KINDS = {"group", "board", "section", "task", "note", "contact", "list", "template", "mail", "link", "folder"}
NEEDS_BOARD = {"section", "task", "link", "folder"}
LISTS = ("groups", "boards", "notes", "tags", "contacts", "contactLists", "templates", "mailTemplates", "infoNotes")
COLORS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4", "#ec4899", "#64748b", "#84cc16", "#f97316"]


class TransferError(Exception):
    """Why it can't be done, told to the user. Nothing is saved then."""


def _uid():
    return "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(12))


def _low(s):
    return (s or "").strip().lower()


def _by_id(items, ref):
    return next((x for x in items if x["id"] == ref), None)


def url_key(u):
    """The same address written differently is one link (urlKey in app.js)."""
    u = (u or "").strip()
    if _low(u).startswith("file:"):
        return u.rstrip("/")
    try:
        p = urllib.parse.urlsplit(u)
        port = p.port
    except ValueError:
        return u
    if not p.hostname:
        return u
    if (p.scheme, port) in (("http", 80), ("https", 443)):
        port = None
    return "|".join(["https" if p.scheme == "http" else p.scheme, p.hostname.lower().removeprefix("www."),
                     str(port or ""), p.path.rstrip("/"), p.query, p.fragment])


class _Transfer:
    def __init__(self, src, dst, copy):
        self.src, self.dst, self.copy = src, dst, copy
        for d in (src, dst):
            for k in LISTS:
                if not isinstance(d.get(k), list):
                    d[k] = []
        self.taken = {x["id"] for k in LISTS if k != "tags" for x in dst[k]}
        for b in dst["boards"]:
            for k in ("sections", "bookmarks", "bmFolders"):
                self.taken |= {x["id"] for x in b.get(k) or []}
        # old id -> new id, for what goes
        self.boards, self.sections, self.marks = {}, {}, {}
        self.tasks, self.infos, self.people, self.lists = {}, {}, {}, {}
        self.moved_infos = set()   # the notes that leave (the others are copied)

    def new_id(self, old):
        """Ids only have to be unique within a profile: kept when free there."""
        i = old if old not in self.taken else _uid()
        self.taken.add(i)
        return i

    # ---------- what things use ----------

    def tags(self, names):
        for name in names or []:
            if not any(t["name"] == name for t in self.dst["tags"]):
                t = next((t for t in self.src["tags"] if t["name"] == name), {"name": name, "color": "#64748b"})
                self.dst["tags"].append(dict(t))

    def person(self, ref):
        if ref in self.people:
            return self.people[ref]
        c = _by_id(self.src["contacts"], ref)
        if c is None:
            return None
        there = _by_id(self.dst["contacts"], ref)
        if there is None and _low(c.get("email")):
            there = next((x for x in self.dst["contacts"] if _low(x.get("email")) == _low(c["email"])), None)
        elif there is None:
            there = next((x for x in self.dst["contacts"] if _low(x.get("name")) and _low(x.get("name")) == _low(c.get("name"))), None)
        if there is None:
            there = _copy.deepcopy(c)
            there["id"] = self.new_id(ref)
            self.dst["contacts"].append(there)
        else:   # only fill in what's missing, as pasting contacts does
            for k in ("name", "email", "note"):
                if c.get(k) and not there.get(k):
                    there[k] = c[k]
            for k, v in (c.get("fields") or {}).items():
                there.setdefault("fields", {}).setdefault(k, v)
        self.people[ref] = there["id"]
        return there["id"]

    def contact_list(self, ref):
        if ref in self.lists:
            return self.lists[ref]
        l = _by_id(self.src["contactLists"], ref)
        if l is None:
            return None
        there = _by_id(self.dst["contactLists"], ref) or next(
            (x for x in self.dst["contactLists"] if _low(x.get("name")) == _low(l.get("name"))), None)
        if there is None:
            there = {**l, "id": self.new_id(ref), "members": []}
            self.dst["contactLists"].append(there)
        members = [self.person(m) for m in l.get("members") or []]
        there["members"] = list(dict.fromkeys((there.get("members") or []) + [m for m in members if m]))
        self.lists[ref] = there["id"]
        return there["id"]

    def contacts(self, x):
        if "contacts" in x:
            ids = [self.person(i) or self.contact_list(i) for i in x["contacts"] or []]
            x["contacts"] = list(dict.fromkeys(i for i in ids if i))

    def mark(self, ref, home):
        """The other profile's link for the link `ref`, made in board `home`
        (None: a board that fits) when it has none with that address."""
        if ref in self.marks:
            return self.marks[ref]
        own, m = next(((b, m) for b in self.src["boards"] for m in b.get("bookmarks") or [] if m["id"] == ref), (None, None))
        if m is None:
            return None
        key = url_key(m.get("url"))
        there = next((y for b in self.dst["boards"] for y in b.get("bookmarks") or [] if url_key(y.get("url")) == key), None)
        if there is None:
            if home is None:
                home = next((b for b in self.dst["boards"] if _low(b["name"]) == _low(own["name"])), None) \
                    or next((b for b in self.dst["boards"] if self.awake(b)), None) or self.add_board(own["name"], own.get("color"))
            there = {**m, "id": self.new_id(ref), "folderId": None}
            home.setdefault("bookmarks", []).append(there)
        self.marks[ref] = there["id"]
        return there["id"]

    def uses(self, x, home):
        """Point a task's, note's or template's tags, links and contacts at
        the other profile's."""
        self.tags(x.get("tags"))
        self.contacts(x)
        if "links" in x:
            x["links"] = list(dict.fromkeys(i for i in (self.mark(i, home) for i in x["links"] or []) if i))

    # ---------- places ----------

    def awake(self, b):
        g = _by_id(self.dst["groups"], b.get("groupId"))
        return not b.get("hibernated") and not (g and g.get("hibernated"))

    def group(self, g):
        """The awake group of that name in the other profile, or a new one."""
        g = g or {"id": "general", "name": "General", "color": "#64748b"}
        there = next((x for x in self.dst["groups"] if _low(x["name"]) == _low(g["name"]) and not x.get("hibernated")), None)
        if there is None:
            there = {**g, "id": self.new_id(g["id"])}
            there.pop("hibernated", None)
            self.dst["groups"].append(there)
        return there

    def add_board(self, name, color=None):
        g = next((x for x in self.dst["groups"] if not x.get("hibernated")), None) or self.group(None)
        b = {"id": self.new_id(_uid()), "groupId": g["id"], "name": name or "New board",
             "color": color or COLORS[len(self.dst["boards"]) % len(COLORS)], "bookmarks": [], "sections": [], "bookmarksOpen": False}
        self.dst["boards"].append(b)
        return b

    def put_board(self, b, g):
        c = _copy.deepcopy(b)
        c["id"] = self.boards[b["id"]] = self.new_id(b["id"])
        c["groupId"] = g["id"]
        for s in c.get("sections") or []:
            s["id"] = self.sections.setdefault(s["id"], self.new_id(s["id"]))
        self.put_links(c, c.get("bmFolders") or [], c.get("bookmarks") or [])
        self.dst["boards"].append(c)

    def put_links(self, b, folders, marks):
        """Give copied folders and links their ids. Two links with one address
        are merged by the page when it opens the profile."""
        ids = {f["id"]: self.new_id(f["id"]) for f in folders}
        for f in folders:
            f["id"], f["parentId"] = ids[f["id"]], ids.get(f.get("parentId"))
        for m in marks:
            self.marks[m["id"]] = m["id"] = self.new_id(m["id"])
            m["folderId"] = ids.get(m.get("folderId"))

    # ---------- tasks and notes ----------

    def put_tasks(self, tasks, board=None, on_top=False):
        """Tasks go to their own board's copy, or all to `board`, in the
        section named like theirs if it has one."""
        going = {n["id"] for n in tasks}
        for n in tasks:
            self.tasks[n["id"]] = self.new_id(n["id"])
        staying = {i for n in self.src["notes"] if n["id"] not in going for i in n.get("notes") or []}
        out = []
        for n in tasks:
            home = board or _by_id(self.dst["boards"], self.boards[n["boardId"]])
            c = _copy.deepcopy(n)
            c["id"], c["boardId"] = self.tasks[n["id"]], home["id"]
            c["sectionId"] = self.sections.get(n.get("sectionId")) if not board else self.same_section(n, home)
            self.uses(c, home)
            c["deps"] = [self.tasks[d] for d in n.get("deps") or [] if d in self.tasks]
            c["nextId"] = self.tasks.get(n.get("nextId"))
            c["notes"] = [i for i in (self.put_info(i, home, i not in staying) for i in n.get("notes") or []) if i]
            for k in ("deps", "nextId", "notes"):
                if not c[k]:
                    del c[k]
            out.append(c)
        at = len(self.dst["notes"])
        if on_top and out:
            at = next((i for i, x in enumerate(self.dst["notes"]) if x.get("boardId") == out[0]["boardId"]
                       and (x.get("sectionId") or None) == out[0]["sectionId"]), at)
        self.dst["notes"][at:at] = out

    def same_section(self, n, home):
        if n.get("sectionId") in self.sections:
            return self.sections[n["sectionId"]]
        own = _by_id(self.src["boards"], n.get("boardId")) or {}
        s = _by_id(own.get("sections") or [], n.get("sectionId"))
        there = s and next((x for x in home.get("sections") or [] if _low(x["name"]) == _low(s["name"])), None)
        return there["id"] if there else None

    def put_info(self, ref, home, leaves, board=...):
        """A note, on the copy of its board or else on `home` (on no board
        when it was on none). leaves: it doesn't stay in this profile."""
        if ref in self.infos:
            return self.infos[ref]
        x = _by_id(self.src["infoNotes"], ref)
        if x is None:
            return None
        if not leaves and _by_id(self.dst["infoNotes"], ref):   # copied there before, with another task
            self.infos[ref] = ref
            return ref
        c = _copy.deepcopy(x)
        c["id"] = self.infos[ref] = self.new_id(ref)
        if board is not ...:
            c["boardId"] = board and board["id"]
        elif x.get("boardId"):
            c["boardId"] = self.boards.get(x["boardId"]) or (home and home["id"])
        self.uses(c, _by_id(self.dst["boards"], c.get("boardId")))
        self.dst["infoNotes"].append(c)
        if leaves:
            self.moved_infos.add(ref)
        return c["id"]

    # ---------- taking away what was moved ----------

    def holders(self):
        """Everything in this profile that can have links or contacts on it."""
        return [x for k in ("notes", "infoNotes", "templates", "mailTemplates") for x in self.src[k]]

    def take_off(self, key, ids):
        n = 0
        for x in self.holders():
            if any(i in ids for i in x.get(key) or []):
                x[key] = [i for i in x[key] if i not in ids]
                n += 1
        return n

    def drop_tasks_and_notes(self):
        src = self.src
        src["notes"] = [n for n in src["notes"] if n["id"] not in self.tasks]
        src["infoNotes"] = [x for x in src["infoNotes"] if x["id"] not in self.moved_infos]
        off = 0
        for n in src["notes"]:
            if n.get("nextId") in self.tasks:
                del n["nextId"]
            for key, gone in (("deps", self.tasks), ("notes", self.moved_infos)):
                if any(i in gone for i in n.get(key) or []):
                    off += key == "notes"
                    n[key] = [i for i in n[key] if i not in gone]
                    if not n[key]:
                        del n[key]
        # the days their subtasks were ticked go with them
        for day, ticks in list((src.get("activity") or {}).items()):
            for i in [i for i in ticks if i in self.tasks]:
                self.dst.setdefault("activity", {}).setdefault(day, {})[self.tasks[i]] = ticks.pop(i)
            if not ticks:
                del src["activity"][day]
        return off

    def drop_boards(self, boards):
        """Links that something staying still uses are kept, on its board."""
        src = self.src
        gone = {b["id"] for b in boards}
        src["boards"] = [b for b in src["boards"] if b["id"] not in gone]
        marks = {m["id"]: m for b in boards for m in b.get("bookmarks") or []}
        for x in self.holders():
            for i in list(x.get("links") or []):
                if i not in marks:
                    continue
                home = _by_id(src["boards"], x.get("boardId")) or (src["boards"][0] if src["boards"] else None)
                if home is None:
                    x["links"].remove(i)
                    continue
                home.setdefault("bookmarks", []).append({**marks.pop(i), "folderId": None})


def _free_title(items, title):
    names, out, n = {_low(t["title"]) for t in items}, title, 2
    while _low(out) in names:
        out, n = f"{title} ({n})", n + 1
    return out


def transfer(src, dst, kind, ref, copy=False, board=None, new_board=None):
    """Move (or copy) one thing. board: the id of the board there it goes to;
    new_board: the name of one to make for it. Returns what went, for the
    message: the name, how many tasks and notes, and from how many things
    that stay it was taken off."""
    if kind not in KINDS:
        raise TransferError("That can't be moved to another profile.")
    t = _Transfer(src, dst, copy)
    gone = TransferError(f"That {kind} isn't there any more.")
    home = None
    if board:
        home = _by_id(dst["boards"], board)
        if home is None:
            raise TransferError("The board you picked isn't in that profile any more.")
    elif kind in NEEDS_BOARD:
        home = t.add_board(new_board)
    off = 0

    if kind in ("group", "board"):
        x = _by_id(src["groups" if kind == "group" else "boards"], ref)
        if x is None:
            raise gone
        boards = [b for b in src["boards"] if b.get("groupId") == ref] if kind == "group" else [x]
        g = t.group(x if kind == "group" else _by_id(src["groups"], x.get("groupId")))
        for b in boards:
            t.put_board(b, g)
        t.put_tasks([n for n in src["notes"] if n.get("boardId") in t.boards])
        for i in [i["id"] for i in src["infoNotes"] if i.get("boardId") in t.boards]:
            t.put_info(i, None, True)
            t.moved_infos.add(i)   # it's on the board, so it goes even if a task elsewhere has it
        if not copy:
            off = t.drop_tasks_and_notes()
            t.drop_boards(boards)
            if kind == "group":
                src["groups"].remove(x)
        name = x["name"]

    elif kind == "section":
        own = next((b for b in src["boards"] if _by_id(b.get("sections") or [], ref)), None)
        if own is None:
            raise gone
        x = _by_id(own["sections"], ref)
        there = next((s for s in home.setdefault("sections", []) if _low(s["name"]) == _low(x["name"])), None)
        if there is None:
            there = {**x, "id": t.new_id(ref)}
            home["sections"].append(there)
        t.sections[ref] = there["id"]
        t.put_tasks([n for n in src["notes"] if n.get("sectionId") == ref and n.get("boardId") == own["id"]], home)
        if not copy:
            off = t.drop_tasks_and_notes()
            own["sections"].remove(x)
        name = x["name"]

    elif kind == "task":
        x = _by_id(src["notes"], ref)
        if x is None:
            raise gone
        t.put_tasks([x], home, on_top=True)
        if not copy:
            t.drop_tasks_and_notes()
        name = x.get("title") or "task"

    elif kind == "note":
        x = _by_id(src["infoNotes"], ref)
        if x is None:
            raise gone
        t.put_info(ref, None, True, board=home)
        if not copy:
            off = t.drop_tasks_and_notes()
        name = x.get("title") or "note"

    elif kind == "contact":
        x = _by_id(src["contacts"], ref)
        if x is None:
            raise gone
        t.person(ref)
        if not copy:
            src["contacts"].remove(x)
            for l in src["contactLists"]:
                l["members"] = [m for m in l.get("members") or [] if m != ref]
            off = t.take_off("contacts", {ref})
        name = x.get("name") or x.get("email") or "contact"

    elif kind == "list":
        x = _by_id(src["contactLists"], ref)
        if x is None:
            raise gone
        t.contact_list(ref)
        if not copy:
            src["contactLists"].remove(x)
            off = t.take_off("contacts", {ref})
            # its people leave with it, but for those still used here
            used = {m for l in src["contactLists"] for m in l.get("members") or []} | {i for h in t.holders() for i in h.get("contacts") or []}
            leave = set(x.get("members") or []) - used
            src["contacts"] = [c for c in src["contacts"] if c["id"] not in leave]
        name = x.get("name") or "list"

    elif kind in ("template", "mail"):
        key = "templates" if kind == "template" else "mailTemplates"
        x = _by_id(src[key], ref)
        if x is None:
            raise gone
        c = _copy.deepcopy(x)
        c["id"], c["title"] = t.new_id(ref), _free_title(dst[key], x["title"])
        t.uses(c, None)
        dst[key].append(c)
        if not copy:
            src[key].remove(x)
        name = x["title"]

    elif kind == "link":
        own = next((b for b in src["boards"] if _by_id(b.get("bookmarks") or [], ref)), None)
        if own is None:
            raise gone
        x = _by_id(own["bookmarks"], ref)
        t.mark(ref, home)
        if not copy:
            own["bookmarks"].remove(x)
            off = t.take_off("links", {ref})
        name = x.get("title") or x.get("url")

    else:   # folder, with its subfolders and links
        own = next((b for b in src["boards"] if _by_id(b.get("bmFolders") or [], ref)), None)
        if own is None:
            raise gone
        x = _by_id(own["bmFolders"], ref)
        inside, grew = {ref}, True
        while grew:
            more = {f["id"] for f in own["bmFolders"] if f.get("parentId") in inside} - inside
            inside, grew = inside | more, bool(more)
        folders = _copy.deepcopy([f for f in own["bmFolders"] if f["id"] in inside])
        marks = _copy.deepcopy([m for m in own.get("bookmarks") or [] if m.get("folderId") in inside])
        t.put_links(home, folders, marks)
        home["bmFolders"] = (home.get("bmFolders") or []) + folders
        home["bookmarks"] = (home.get("bookmarks") or []) + marks
        if not copy:
            own["bmFolders"] = [f for f in own["bmFolders"] if f["id"] not in inside]
            ids = {m["id"] for m in own.get("bookmarks") or [] if m.get("folderId") in inside}
            own["bookmarks"] = [m for m in own.get("bookmarks") or [] if m["id"] not in ids]
            off = t.take_off("links", ids)
        name = x["name"]

    return {"name": name, "tasks": len(t.tasks), "notes": len(t.infos), "taken_off": off}
