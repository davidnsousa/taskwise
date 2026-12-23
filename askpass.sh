#!/usr/bin/env bash
# Asks for your password when a script in a note uses sudo (SUDO_ASKPASS, set
# by /api/run in main.py). sudo itself starts this and reads the password from
# its output, so it goes from the window to sudo and nowhere else: not through
# taskwise, the page, the note or the script's output. Nothing here keeps it.
#
# TASKWISE_RUN_DIR is the run's own temporary folder, for telling taskwise
#   asking   the window is open (the script's time limit waits)
#   needed   a repeated run needed the password; it never opens a window

dir="${TASKWISE_RUN_DIR:-}"
if [ -n "${TASKWISE_NO_ASK:-}" ]; then
    [ -d "$dir" ] && : > "$dir/needed"
    exit 1
fi
if [ -d "$dir" ]; then
    : > "$dir/asking"
    trap 'rm -f "$dir/asking"' EXIT
fi

# the command that asks, as sudo was given it
command=$(tr '\0' ' ' < "/proc/$PPID/cmdline" 2>/dev/null | tr -d '\000-\037' | cut -c1-300)
text="A script in Taskwise wants to run this as administrator:

${command:-sudo}

${1:-Password:}"

if command -v zenity >/dev/null; then
    # zenity reads "\\n" and the like, and "_" would underline the next letter
    text=${text//\\/\\\\}
    zenity --entry --hide-text --title="Taskwise: password for sudo" --text="${text//_/__}" 2>/dev/null
elif command -v kdialog >/dev/null; then
    text=${text//&/&amp;}; text=${text//</&lt;}
    kdialog --title "Taskwise: password for sudo" --password "$text" 2>/dev/null
else
    echo "Install zenity or kdialog to be asked for your password." >&2
    exit 1
fi
