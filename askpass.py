#!/usr/bin/env python3
"""The window that asks for your password when a script uses sudo.

askpass.sh starts it, for sudo. The password is written to stdout, which sudo
reads, and nowhere else. It's a window of its own, not part of the page, so
neither the browser nor the taskwise server ever has the password.

Run it with the system's Python: the bindings to GTK aren't in taskwise's
venv. Exits with 0 and the password, 1 when cancelled, 3 when the
window can't be shown (no GTK, say): askpass.sh then uses a plain dialog.

What it shows comes in the environment: TASKWISE_ASK_COMMAND (what sudo will
run), TASKWISE_ASK_FROM (the note or task), TASKWISE_ASK_THEME,
TASKWISE_ASK_SCALE and TASKWISE_ASK_AGAIN (the last password was wrong).
"""

import ctypes
import ctypes.util
import os
import re
import sys
from pathlib import Path

STATIC = Path(__file__).resolve().parent / "static"
# enough to be readable if app.css isn't there
COLORS = {"surface": "#121418", "text": "#eceef1", "muted": "#9aa1ad", "faint": "#646b77", "accent": "#6ea8ff",
          "accent-strong": "#3d7cf2", "on-accent": "#ffffff", "danger": "#f2626a", "border": "rgba(255,255,255,0.075)",
          "border-strong": "rgba(255,255,255,0.13)", "btn": "rgba(255,255,255,0.045)", "btn-hover": "rgba(255,255,255,0.08)",
          "chip": "rgba(255,255,255,0.06)", "card": "#1b1e24"}
LIGHT = ("light", "paper", "mist")   # the themes that build on light (THEMES in app.js)


def colors(theme):
    """The app's colours in this theme, read from its stylesheet."""
    try:
        css = (STATIC / "app.css").read_text()
    except OSError:
        return COLORS
    out = dict(COLORS)
    for selector in (":root", ':root[data-theme="light"]' if theme in LIGHT else "", f':root[data-shade="{theme}"]'):
        m = selector and re.search(r"^" + re.escape(selector) + r" \{(.*?)^\}", css, re.M | re.S)
        for name, value in re.findall(r"--([\w-]+):\s*([^;]+);", m.group(1)) if m else ():
            if name in out and re.fullmatch(r"#[0-9a-fA-F]{3,8}|rgba?\([\d., %]+\)", value.strip()):
                out[name] = value.strip()
    return out


def use_app_font():
    """Inter, as in the app: it comes with taskwise and needn't be installed."""
    try:
        lib = ctypes.CDLL(ctypes.util.find_library("fontconfig") or "libfontconfig.so.1")
        lib.FcConfigAppFontAddFile.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
        for f in sorted((STATIC / "fonts").glob("*.woff2")):
            lib.FcConfigAppFontAddFile(None, str(f).encode())
    except (OSError, AttributeError):
        pass


CSS = """
#ask { background: %(surface)s; color: %(text)s; font-family: "Inter Variable", "Inter", sans-serif; font-size: %(px)spx; }
#ask label { color: %(text)s; }
#ask .title { font-weight: 700; font-size: 1.25em; }
#ask .muted { color: %(muted)s; }
#ask .hint { color: %(faint)s; font-size: 0.88em; }
#ask .wrong { color: %(danger)s; font-weight: 600; }
#ask .command { background: %(chip)s; border-radius: 8px; padding: 10px 12px; }
#ask .command label { font-family: monospace; font-size: 0.96em; }
#ask entry { background: %(card)s; background-image: none; color: %(text)s; caret-color: %(text)s; border: 1px solid %(border-strong)s;
  border-radius: 8px; padding: 0 11px; min-height: 36px; box-shadow: none; outline: none; }
#ask entry:focus { border-color: %(accent)s; box-shadow: 0 0 0 1px %(accent)s; }
#ask entry selection { background: %(accent-strong)s; color: %(on-accent)s; }
#ask button { background: %(btn)s; background-image: none; border: 1px solid %(border-strong)s; border-radius: 8px;
  padding: 0 14px; min-height: 32px; box-shadow: none; text-shadow: none; outline: none; }
#ask button label { font-weight: 500; }
#ask button:hover { background: %(btn-hover)s; }
#ask button:focus { border-color: %(accent)s; }
#ask button.primary { background: %(accent-strong)s; border-color: %(accent-strong)s; }
#ask button.primary label { color: %(on-accent)s; }
#ask button.primary:hover { background: shade(%(accent-strong)s, 1.08); }
#ask button.primary:disabled { opacity: 0.5; }
"""


def content(Gtk, Gdk, GdkPixbuf, Pango, done):
    """What's in the window; done(password or None) is called at the end."""
    env = os.environ.get
    try:
        scale = min(max(float(env("TASKWISE_ASK_SCALE") or 1), 0.7), 2)
    except ValueError:
        scale = 1
    style = Gtk.CssProvider()
    style.load_from_data((CSS % {**colors(env("TASKWISE_ASK_THEME") or "dark"), "px": round(13.5 * scale, 1)}).encode())
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), style, Gtk.STYLE_PROVIDER_PRIORITY_USER)

    def label(text, *classes, wrap=True):
        w = Gtk.Label(label=text, xalign=0)
        if wrap:
            w.set_line_wrap(True)
            w.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
            w.set_max_width_chars(48)
        for c in classes:
            w.get_style_context().add_class(c)
        return w

    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, name="ask")
    inner = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, margin=22)
    box.pack_start(inner, True, True, 0)
    box.set_size_request(round(420 * scale), -1)

    head = Gtk.Box(spacing=12)
    try:
        size = round(34 * scale)
        icon = Gtk.Image.new_from_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_size(str(STATIC / "icon.svg"), size, size))
        icon.set_valign(Gtk.Align.START)
        head.pack_start(icon, False, False, 0)
    except Exception:   # no icon, or no loader for SVG
        pass
    titles = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=3)
    titles.pack_start(label("Administrator password", "title"), False, False, 0)
    source = " ".join((env("TASKWISE_ASK_FROM") or "").split())
    source = source[:80] + "…" if len(source) > 80 else source
    titles.pack_start(label(f"The script in “{source}” wants to run:" if source else "A script in Taskwise wants to run:", "muted"), False, False, 0)
    head.pack_start(titles, True, True, 0)
    inner.pack_start(head, False, False, 0)

    command = Gtk.Box()
    command.get_style_context().add_class("command")
    text = label(env("TASKWISE_ASK_COMMAND") or "sudo")
    text.set_selectable(False)
    command.pack_start(text, True, True, 0)
    inner.pack_start(command, False, False, 0)

    who = re.search(r"password for ([^:]+)", sys.argv[1] if len(sys.argv) > 1 else "")
    field = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
    if env("TASKWISE_ASK_AGAIN"):
        field.pack_start(label("That password wasn't right. Try again.", "wrong"), False, False, 0)
    entry = Gtk.Entry(visibility=False, activates_default=True)
    entry.set_input_purpose(Gtk.InputPurpose.PASSWORD)   # also warns about Caps Lock
    entry.set_placeholder_text(f"Password for {who.group(1)}" if who else "Password")
    field.pack_start(entry, False, False, 0)
    field.pack_start(label("It goes straight to sudo. Taskwise doesn't see or keep it.", "hint"), False, False, 0)
    inner.pack_start(field, False, False, 0)

    buttons = Gtk.Box(spacing=8, halign=Gtk.Align.END, margin_top=4)
    cancel, ok = Gtk.Button(label="Cancel"), Gtk.Button(label="Run it", can_default=True, sensitive=False)
    ok.get_style_context().add_class("primary")
    cancel.connect("clicked", lambda _b: done(None))
    ok.connect("clicked", lambda _b: done(entry.get_text()))
    entry.connect("changed", lambda e: ok.set_sensitive(e.get_text_length() > 0))
    buttons.pack_start(cancel, False, False, 0)
    buttons.pack_start(ok, False, False, 0)
    inner.pack_start(buttons, False, False, 0)
    return box, entry, ok


def main():
    try:   # no other program of yours may read this one's memory, nor a crash save it
        ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)   # PR_SET_DUMPABLE
    except (OSError, AttributeError):
        pass
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        from gi.repository import Gdk, GdkPixbuf, GLib, Gtk, Pango
    except (ImportError, ValueError):
        return 3
    use_app_font()
    GLib.set_prgname("taskwise-askpass")   # the window's class, for a window manager's rules
    if not Gtk.init_check(None)[0]:
        return 3
    Gdk.set_program_class("Taskwise-askpass")

    answer = [None]

    def done(password):
        answer[0] = password
        Gtk.main_quit()

    win = Gtk.Window(title="Taskwise: password for sudo", resizable=False)
    win.set_type_hint(Gdk.WindowTypeHint.DIALOG)   # tiling window managers float dialogs
    win.set_keep_above(True)
    win.set_position(Gtk.WindowPosition.CENTER)
    win.set_icon_name("taskwise")
    box, entry, ok = content(Gtk, Gdk, GdkPixbuf, Pango, done)
    win.add(box)
    ok.grab_default()
    win.connect("destroy", lambda _w: done(answer[0]))
    win.connect("key-press-event", lambda _w, e: e.keyval == Gdk.KEY_Escape and (done(None) or True))
    win.show_all()
    win.present()
    entry.grab_focus()
    Gtk.main()
    if not answer[0]:
        return 1
    os.write(1, answer[0].encode() + b"\n")
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception:   # not a cancel: a plain dialog can still ask
        code = 3
    sys.exit(code)
