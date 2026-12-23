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
command=$(tr '\0' ' ' < "/proc/$PPID/cmdline" 2>/dev/null | tr -d '\000-\037')
[ "${#command}" -gt 400 ] && command="${command:0:400}… (cut short)"

# sudo asks again after a wrong password
again=""
[ -d "$dir" ] && [ -e "$dir/asked-$PPID" ] && again=1
[ -d "$dir" ] && : > "$dir/asked-$PPID"

# taskwise's own window; it exits with 3 if it can't be shown
here="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
for python in /usr/bin/python3 python3; do
    command -v "$python" >/dev/null || continue
    TASKWISE_ASK_COMMAND="$command" TASKWISE_ASK_AGAIN="$again" "$python" -I "$here/askpass.py" "${1:-}" 2>/dev/null
    status=$?
    [ "$status" -eq 0 ] && exit 0
    [ "$status" -eq 1 ] && exit 1
    break
done

# else the desktop's own dialog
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
