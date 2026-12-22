#!/usr/bin/env python3
"""`taskwise --add`: open the Add to Taskwise popup with the selected text.

Meant for a key of your window manager. It reads what is highlighted in the
active window, gives it to the taskwise server (which systemd starts if
needed) and shows /add in a small GTK window. The text is sent in the
request's body, never in an address. Without GTK or WebKit the page opens in
a browser window instead.

Run it with the system's Python: the bindings to GTK aren't in taskwise's venv.

    capture.py            the selected text
    capture.py some text  that text instead

How the selection is read on X11 (as in echo-ai): apps keep owning the
PRIMARY selection after you click away, and some (OnlyOffice) never set it.
So the app is asked itself, with a Ctrl+C, and the clipboard is put back as
it was. Terminals and code editors do other things on Ctrl+C: there PRIMARY
is used. On Wayland it is always PRIMARY, with wl-paste.
"""

import ctypes
import ctypes.util
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

PORT = int(os.environ.get("TASKWISE_PORT", "8243"))
BASE = f"http://127.0.0.1:{PORT}"

TERMINALS = {"alacritty", "kitty", "xterm", "urxvt", "st", "st-256color", "foot", "wezterm",
             "org.wezfurlong.wezterm", "gnome-terminal-server", "konsole", "xfce4-terminal",
             "terminator", "tilix", "sakura", "lxterminal", "terminology", "ghostty"}
# editors whose Ctrl+C copies the current line when nothing is highlighted
COPY_LINE_EDITORS = {"code", "code-oss", "codium", "vscodium", "cursor", "sublime_text",
                     "jetbrains-idea", "jetbrains-pycharm", "jetbrains-webstorm",
                     "jetbrains-clion", "jetbrains-goland", "jetbrains-rider", "zed"}
# what the clipboard may hold, best first, to put it back
CLIPBOARD_TYPES = ("UTF8_STRING", "text/plain", "image/png", "image/jpeg")
CLIENT_MASK = ~0x1FFFFF   # windows of one X client share these bits
# browsers that can open a page in a window of its own, without tabs (--app)
APP_BROWSERS = re.compile(r"chrom|helium|brave|vivaldi|edge|thorium", re.I)
APP_COMMANDS = ("chromium", "google-chrome-stable", "google-chrome", "brave", "vivaldi-stable", "microsoft-edge-stable")


def run(cmd, data=None):
    try:
        r = subprocess.run(cmd, input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=2)
        return r.stdout if r.returncode == 0 else b""
    except (OSError, subprocess.TimeoutExpired):
        return b""


def put_on_clipboard(data, kind=None):
    # xclip stays behind to serve the clipboard: it mustn't hold our stdout
    try:
        subprocess.run(["xclip", "-selection", "clipboard", *(["-t", kind] if kind else [])], input=data,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2)
    except (OSError, subprocess.TimeoutExpired):
        pass


# ---------- X11 ----------

def x11():
    lib = ctypes.cdll.LoadLibrary(ctypes.util.find_library("X11") or "libX11.so.6")
    P, UL = ctypes.c_void_p, ctypes.c_ulong
    for name, res, args in (
            ("XOpenDisplay", P, [ctypes.c_char_p]), ("XCloseDisplay", ctypes.c_int, [P]),
            ("XInternAtom", UL, [P, ctypes.c_char_p, ctypes.c_int]), ("XGetSelectionOwner", UL, [P, UL]),
            ("XStringToKeysym", UL, [ctypes.c_char_p]), ("XKeysymToKeycode", ctypes.c_ubyte, [P, UL]),
            ("XQueryKeymap", ctypes.c_int, [P, ctypes.c_char_p]), ("XSync", ctypes.c_int, [P, ctypes.c_int])):
        f = getattr(lib, name)
        f.restype, f.argtypes = res, args
    return lib


def active_window():
    """The active window's id and its WM_CLASS names, in lower case."""
    m = re.search(rb"0x[0-9a-f]+", run(["xprop", "-root", "_NET_ACTIVE_WINDOW"]))
    win = int(m.group(), 16) if m else 0
    if not win:
        return 0, set()
    return win, {c.lower() for c in re.findall(r'"([^"]*)"', run(["xprop", "-id", hex(win), "WM_CLASS"]).decode("utf-8", "replace"))}


def press_ctrl_c(lib, display):
    xtst = ctypes.cdll.LoadLibrary(ctypes.util.find_library("Xtst") or "libXtst.so.6")
    xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
    # once the keys of the shortcut are up, or it would be seen as Super+Ctrl+C
    keys, end = ctypes.create_string_buffer(32), time.time() + 1.5
    while time.time() < end:
        lib.XQueryKeymap(display, keys)
        if not any(keys.raw):
            break
        time.sleep(0.02)
    ctrl, c = (lib.XKeysymToKeycode(display, lib.XStringToKeysym(k)) for k in (b"Control_L", b"c"))
    for code, down in ((ctrl, 1), (c, 1), (c, 0), (ctrl, 0)):
        xtst.XTestFakeKeyEvent(display, code, down, 0)
    lib.XSync(display, 0)


def copy_from_app(lib, display):
    """What the active window copies on Ctrl+C: "" when nothing is highlighted."""
    kinds = run(["xclip", "-o", "-selection", "clipboard", "-t", "TARGETS"]).decode("utf-8", "replace").split()
    kind = next((k for k in CLIPBOARD_TYPES if k in kinds), None)
    before = run(["xclip", "-o", "-selection", "clipboard", "-t", kind]) if kind else None
    clipboard = lib.XInternAtom(display, b"CLIPBOARD", 0)
    put_on_clipboard(b"")   # so it shows when the app takes the clipboard over
    ours = lib.XGetSelectionOwner(display, clipboard)
    text = b""
    try:
        press_ctrl_c(lib, display)
        end = time.time() + 0.5
        while time.time() < end:
            if lib.XGetSelectionOwner(display, clipboard) not in (0, ours):
                time.sleep(0.05)
                text = run(["xclip", "-o", "-selection", "clipboard"])
                break
            time.sleep(0.03)
    finally:
        if before is not None:
            put_on_clipboard(before, kind)
    return text.decode("utf-8", "replace")


def selection_x11():
    lib = x11()
    display = lib.XOpenDisplay(None)
    if not display:
        return ""
    try:
        owner = lib.XGetSelectionOwner(display, lib.XInternAtom(display, b"PRIMARY", 0))
        win, classes = active_window()
        if win and not classes & (TERMINALS | COPY_LINE_EDITORS):
            return copy_from_app(lib, display)
        # an editor's own selection only; some terminals own theirs from
        # another X connection, so theirs can't be told apart
        if not owner or (classes & COPY_LINE_EDITORS and owner & CLIENT_MASK != win & CLIENT_MASK):
            return ""
        return run(["xclip", "-o", "-selection", "primary"]).decode("utf-8", "replace")
    finally:
        lib.XCloseDisplay(display)


def selection():
    if os.environ.get("WAYLAND_DISPLAY"):
        return run(["wl-paste", "--primary", "--no-newline"]).decode("utf-8", "replace")
    return selection_x11() if os.environ.get("DISPLAY") else ""


# ---------- the popup ----------

def browser():
    """The command of the default browser when it can open app windows, else
    of another installed one that can; None when there is none."""
    name = run(["xdg-settings", "get", "default-web-browser"]).decode().strip()
    if APP_BROWSERS.search(name):
        data = [os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local/share"),
                *(os.environ.get("XDG_DATA_DIRS") or "/usr/local/share:/usr/share").split(":")]
        for d in data:
            try:
                lines = (Path(d) / "applications" / name).read_text().splitlines()
            except OSError:
                continue
            exe = next((l[5:] for l in lines if l.startswith("Exec=")), "")
            cmd = [a for a in shlex.split(exe) if not re.fullmatch(r"%[a-zA-Z]", a)]
            if cmd and shutil.which(cmd[0]):
                return cmd
    return next(([c] for c in APP_COMMANDS if shutil.which(c)), None)


def tell(message):
    print(message, file=sys.stderr)
    if shutil.which("notify-send"):
        run(["notify-send", "Taskwise", message])


def show_window(url):
    """Show the page in a window of our own until it's closed. False when GTK
    or WebKit isn't installed."""
    try:
        import gi
        gi.require_version("Gtk", "3.0")
        gi.require_version("Gdk", "3.0")
        gi.require_version("WebKit2", "4.1")
        from gi.repository import Gdk, GLib, Gtk, WebKit2
    except (ImportError, ValueError):
        return False
    GLib.set_prgname("taskwise-add")   # the window's class, for a window manager's rules
    if not Gtk.init_check(None)[0]:
        return False
    Gdk.set_program_class("Taskwise-add")

    # its own storage, apart from the browser's
    storage = WebKit2.WebsiteDataManager(base_data_directory=os.path.join(GLib.get_user_data_dir(), "taskwise", "popup"),
                                         base_cache_directory=os.path.join(GLib.get_user_cache_dir(), "taskwise", "popup"))
    storage.set_network_proxy_settings(WebKit2.NetworkProxyMode.NO_PROXY, None)   # it's this machine
    bridge = WebKit2.UserContentManager()
    view = WebKit2.WebView(web_context=WebKit2.WebContext(website_data_manager=storage), user_content_manager=bridge)
    background = Gdk.RGBA()
    background.parse("#0c0d10")   # not a white flash before the page is drawn
    view.set_background_color(background)

    win = Gtk.Window(title="Add to Taskwise")
    win.set_type_hint(Gdk.WindowTypeHint.DIALOG)   # tiling window managers float dialogs
    win.set_keep_above(True)
    win.set_position(Gtk.WindowPosition.CENTER)
    win.set_icon_name("taskwise")
    screen = Gdk.Display.get_default().get_primary_monitor() or Gdk.Display.get_default().get_monitor(0)
    win.set_default_size(660, min(560, screen.get_workarea().height - 60))   # until the page says (add.js)
    sized = [False]
    win.add(view)
    win.connect("destroy", Gtk.main_quit)

    def open_outside(to):
        subprocess.Popen(["xdg-open", to], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)

    def on_message(_bridge, result):
        # the page asks to close (add.js), or to keep a file dialog above it (app.js)
        message = result.get_js_value().to_string()
        if message.startswith("size "):   # the editor's size: the window takes it, within the screen
            try:
                w, h = (int(float(v)) for v in message.split()[1:3])
            except ValueError:
                return
            area = ((win.get_window() and Gdk.Display.get_default().get_monitor_at_window(win.get_window())) or screen).get_workarea()
            w, h = max(320, min(w, area.width - 40)), max(200, min(h, area.height - 60))
            win.resize(w, h)
            if not sized[0]:   # the first time, centred where it now opens
                sized[0] = True
                win.move(area.x + (area.width - w) // 2, area.y + (area.height - h) // 2)
            return
        if message == "close":
            win.destroy()
        elif message in ("below", "above"):   # a file dialog must not open under us
            win.set_keep_above(message == "above")
        elif message.startswith(f"open {BASE}/"):
            open_outside(message[5:])

    bridge.connect("script-message-received::taskwise", on_message)
    bridge.register_script_message_handler("taskwise")

    def on_policy(_view, decision, kind):
        # only the popup's own page shows here; any other opens in the browser
        if kind not in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION, WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
            return False
        to = decision.get_navigation_action().get_request().get_uri() or ""
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and to.startswith(f"{BASE}/add"):
            return False
        decision.ignore()
        if to.startswith(("http://", "https://", "mailto:")):
            open_outside(to)
        return True

    view.connect("decide-policy", on_policy)
    view.load_uri(url)
    win.show_all()
    win.present()
    view.grab_focus()
    Gtk.main()
    return True


def main():
    text = " ".join(sys.argv[1:]) or selection()
    req = urllib.request.Request(f"{BASE}/api/capture", data=json.dumps({"text": text}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        # no proxy: it's this machine
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=20) as r:
            token = json.load(r)["token"]
    except (OSError, ValueError, KeyError) as e:
        tell(f"Couldn't reach taskwise: {e}")
        return 1
    url = f"{BASE}/add?c={token}"
    if show_window(url):
        return 0
    cmd = browser()
    cmd = [*cmd, f"--app={url}", "--window-size=600,840"] if cmd else ["xdg-open", url]
    try:
        subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as e:
        tell(f"Couldn't open a browser: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
