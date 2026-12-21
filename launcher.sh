#!/usr/bin/env bash
# taskwise launcher (from the deskapp launcher_web.sh). install.sh
# copies this file to /opt/taskwise/taskwise; /usr/local/bin/taskwise
# and the app-menu entry point to it. It only starts the app - installing,
# updating and removing are install.sh's job.

set -euo pipefail

COMMAND_NAME="taskwise"
INSTALL_DIR="/opt/taskwise"
APP_FILE="main.py"
PORT="8243"

RED='\033[0;31m'; NC='\033[0m'
error() { echo -e "${RED}[x]${NC} $1"; }

usage() {
    cat <<'EOF'
taskwise - project boards with notes, bookmarks, tags and easy due dates

usage:
  taskwise                     launch in this terminal
  taskwise --open              start taskwise in the background if it isn't
                               running, and open it in your default browser
                               (what the app-menu entry runs); it stops by
                               itself once you close the last taskwise tab
  taskwise --start             like --open, but without opening the browser
  taskwise --add               open a small window to add a task, note, contact
                               or link from the text selected in any app, or to
                               ask Claude about it. Bind it to a key in your
                               window manager. "taskwise --add TEXT" uses TEXT
  taskwise --port N ...        use port N instead of the default 8243 (combine
                               with any of the above, e.g. taskwise --port 9000 --open)
  taskwise --help              show this help
  taskwise --uninstall, -R     remove taskwise completely (app dir + symlink)

You usually don't need to start it at all: install.sh sets up systemd to
listen on http://127.0.0.1:8243 and start taskwise on the first visit, so a
bookmark or a tab restored after a reboot just works. Nothing runs until then,
and it stops itself again once you close the last tab.

install / update:
  run ./install.sh from the source folder
EOF
}

server_running() {
    (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null
}

start_in_background() {
    # Start the server in the background unless it's already running. Server
    # output goes to a log file, since there's no terminal to show it.
    # TASKWISE_AUTO_STOP makes the server stop by itself once the last
    # taskwise tab is closed.
    server_running && return
    local log_dir="${XDG_STATE_HOME:-$HOME/.local/state}/$COMMAND_NAME"
    mkdir -p "$log_dir"
    TASKWISE_AUTO_STOP=1 setsid "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/$APP_FILE" >"$log_dir/server.log" 2>&1 < /dev/null &
    local i
    for i in $(seq 100); do
        server_running && break
        sleep 0.1
    done
    if ! server_running; then
        error "$COMMAND_NAME did not start - see $log_dir/server.log"
        exit 1
    fi
}

socket_activated() {
    # install.sh set up systemd to listen on this port and start the app on
    # the first visit (and the app stops itself once no tab is open)
    command -v systemctl >/dev/null 2>&1 \
        && systemctl --user is-active --quiet "$COMMAND_NAME.socket" 2>/dev/null \
        && [ "$(systemctl --user show -P Listen "$COMMAND_NAME.socket" 2>/dev/null)" = "127.0.0.1:$PORT (Stream)" ]
}

open_in_browser() {
    # with socket activation, opening the page is what starts it
    socket_activated || start_in_background
    xdg-open "http://127.0.0.1:$PORT" >/dev/null 2>&1 &
}

run_app() {
    # pass only the non-flag arguments (e.g. a file to open) through to the app
    local app_args=() a
    for a in "$@"; do
        case "$a" in
            -*) ;;
            *) app_args+=("$a") ;;
        esac
    done
    if socket_activated; then
        echo "$COMMAND_NAME starts by itself when you open http://127.0.0.1:$PORT"
        echo "(systemd listens on that port for it). To run it in this terminal"
        echo "instead, use another port, e.g. '$COMMAND_NAME --port 9000'."
        exit 0
    fi
    echo "Serving at http://127.0.0.1:$PORT"
    exec "$INSTALL_DIR/.venv/bin/python" "$INSTALL_DIR/$APP_FILE" "${app_args[@]}"
}

# pull --port N / --port=N out of the arguments before anything else reads them
args=()
while [ $# -gt 0 ]; do
    case "$1" in
        --port)
            [ $# -ge 2 ] || { error "--port needs a number"; exit 1; }
            PORT="$2"; shift 2 ;;
        --port=*)
            PORT="${1#--port=}"; shift ;;
        *)
            args+=("$1"); shift ;;
    esac
done
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
    error "invalid port: $PORT"
    exit 1
fi
# the app reads its port from here; install.sh also reads it back from a
# running server to restart it on the same port after an update
export TASKWISE_PORT="$PORT"
set -- "${args[@]}"

if [ "${1:-}" = "--add" ]; then
    shift
    # with socket activation, its first request is what starts the server
    socket_activated || start_in_background
    # the system's Python: the venv has no GTK
    exec /usr/bin/python3 "$INSTALL_DIR/capture.py" "$@"
fi

for arg in "$@"; do
    case "$arg" in
        --help|-h)          usage; exit 0 ;;
        --uninstall|-R|--R) exec "$INSTALL_DIR/install.sh" --uninstall ;;
        --open)             open_in_browser; exit 0 ;;
        --start)            start_in_background; exit 0 ;;
    esac
done
run_app "$@"
