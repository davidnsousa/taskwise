# taskwise

Project boards in your browser. taskwise keeps tasks in boards and groups, with
links, tags and due dates you type in plain words ("next week", "before the
15th"). The same tasks can be seen as a table, an agenda, a focus list and other
views.

![taskwise board](docs/board.png)

Everything is saved to one file, `board.json`, in a folder you choose (one more
for each extra profile). Put it in
a synced folder to use the same boards on several machines.

## Install

Requires Arch Linux, or another system with Python 3.11+ (the installer uses
pacman for system packages).

```bash
git clone https://github.com/davidnsousa/taskwise
cd taskwise
./install.sh
```

The script installs taskwise to /opt/taskwise with its own Python environment
(it uses sudo), adds an app-menu entry and sets up start on demand.

## Use

Open http://127.0.0.1:8243 or use the app-menu entry. On first start taskwise
asks for a data folder (default ~/taskwise).

You do not have to start taskwise yourself. systemd listens on that address from
login on, which costs no memory, and starts taskwise on the first visit. It stops
about 10 seconds after you close the last tab. Without systemd, start it from
the app menu or with the commands below.

| Command | What it does |
|---|---|
| `taskwise --open` | open it in your browser, starting it first if needed |
| `taskwise --add` | add the text selected in any app (see [Add from any app](#add-from-any-app)) |
| `taskwise --port N` | run in this terminal on another port (Ctrl-C to stop) |
| `taskwise --start` | start in the background without opening a browser |
| `taskwise --uninstall`, `-R` | remove taskwise; your board is not touched |

## Add from any app

`taskwise --add` opens a small window with the text selected in whatever app you
are in, to add as a task, a note, contacts or a link, or to ask the AI chat about.
Bind it to a key in your window manager; the window is a dialog, which tiling ones
float by themselves. In pytwm, for example, in the keys of `pref.py`:

```python
"super+t": ["taskwise", "--add"],
```

- The window is the app itself, showing only Add: tabs for Task, Note, Contact, Link and Ask AI over the app's own editor for each, filled in with the text. What it likely is picks the tab: an address alone is a link, a list of emails is contacts, anything else a task with the first line as its title
- It's added as you type, as in the app: with no text selected nothing is kept until you type something, and switching tabs drops what the tab you left made. Closing the editor (Close, or Esc) closes the window, which is the size of the editor in the app and grows with the text
- A task goes to the board the app would pick (the board filter, or where the last task went), and its editor's “board › section” moves it; contacts that are several, or have more columns, go through the contact editor's paste box. **Ask AI** attaches the text to the chat, and sends it to Claude only when you ask something
- It opens on the profile the app was last on, and leaves the app's view and filters as they were
- With nothing selected it opens empty. `taskwise --add some text` uses that text
- taskwise needn't be open. To read the selection it presses Ctrl+C in the app and puts your clipboard back; in terminals and code editors it takes the last text selected with the mouse. On Wayland it needs `wl-clipboard`

The **Add** button at the top of the app (or **+**) is the same thing inside the
app, empty and on the profile you're in. New boards are made from the sidebar, a
group's menu or the empty board view.

The window uses GTK and WebKit, which the installer adds. Links in it open in your
browser.

## Update

taskwise tells you when there is a newer version on GitHub, checking at most once
an hour. To update, run `git pull` and then `./install.sh` again.

## Features

**Profiles**
- Separate sets of everything (Work and Personal, say): each profile has its own boards, tasks, notes, contacts, links, templates, tags, filters, undo history and AI chat. Theme, text size and email settings are shared
- The button next to the name shows the profile you're in; click it to switch, add, rename, recolour or delete one. What you have now is the first profile, Main, which can be renamed but not deleted. Each browser tab keeps its own profile, so two can be open side by side
- With more than one, **Move to profile…** is in the menu of a group, board, section, task, note, contact, contact list, link and link folder, and on a right-click on a template. It can move or copy, and be undone from the message that follows
- What a thing uses goes along: a board takes its tasks, notes and links, a task the notes attached to it. Contacts and tags are copied, or matched to ones already there (contacts by email), and stay in the first profile's address book until you move them. A note or link that something staying behind still uses is left there too. Dependencies are kept only between tasks that move together
- Deleting a profile only renames its file, to `board-<id>.deleted.json`

**Boards**
- Groups, boards and sections, with drag and drop
- Click the name of a group, board or section to rename it. The button at the end of each header collapses it
- New group, in the bar, adds a group before the others
- What has something on it comes first in every tab: groups, boards, sections, contact lists and kinds of template with nothing in them go below the others. Within each part they keep your own order
- Collapse or hibernate groups and boards
- Empty boards and groups collapse by themselves: in Tasks the ones without tasks, in Notes the ones without notes. Click one to open it; if you add nothing, it collapses again when you open another or go to another view. A task, note or section can be dropped straight on a collapsed board

**Tasks**
- Add with the + on any section; the new task opens straight in the task panel
- Other views have a + too, and the new task gets what its place stands for: an Agenda lane its due, a Tags column its tag, a Sections block its board and section, a List heading its board; Focus adds tasks due today, and Table has a New task button. When the place doesn't name a board, the task goes on the board the filter picks, or else the one you last added a task to
- Tasks are Markdown with a `# Title` first line, rendered on the cards, tables included; `- [ ]` checkboxes are subtasks, and two or more show as a `2/5` chip (green once all are done) and a green progress bar along the card
- A badge at the top right shows one number for what you got done today, tasks and subtasks together; click it to see which ones; it lights up on your best day of the week
- Ticked subtasks leave the text: ticking a box (on a card or in the panel's preview) moves it to the task's done list, saved with the day it was ticked, so the editor only holds what is still open. A box ticked by typing `[x]` moves when the panel closes. A ticked one with open subtasks under it stays until they are done
- The done list folds under a "✓ 7 done" line on the card and in the task panel. Unticking one puts it back at the end of the list it came from; in the panel one can also be deleted for good. The 2/5 chip, the bar, the done counter and search still count them
- Each task has a ⋯ button with the same menu as its right-click; on boards a card shows its whole text
- Opening a task, a note, a template, a contact or a list shows it as it reads, with its chips, links and contacts; Edit (or E, or clicking one of its chips) brings the editor: the Markdown with a rendered preview under it that folds away. A new task or note opens straight in the editor. A template shows its text with Delete, New task (or New email) and Copy text; a contact or list shows its details, every member and the tasks and notes it's on, with Delete, Copy address and New email
- A bar over the text adds checkboxes, lists, headings, bold, italic, strikethrough, links, code and quotes (Ctrl+B and Ctrl+I work too)
- Sort the tasks from the filter bar: manual, due date, title, newest, oldest or recently edited (Table sorts by its column headers, so the picker hides there)
- Up and down arrows show when you point at a task, and move it one place; keep clicking to move it further. Dragging a task up or down in its list does the same in one go. In Agenda and Focus they order the tasks of the same day, whatever board they're on. In Board, List, Tags and Sections they change the manual order, within a board (in Tags) or a section. With another sort picked, only tasks that tie in it can be moved
- Six themes from dark to light (Midnight, Dim, Dusk, Mist, Paper, Light), picked from the button next to Settings
- Ctrl+Z undoes any change to your boards (tasks, links, folders, contacts, boards, sections, moves, deletes), up to 100 steps; Ctrl+Shift+Z or Ctrl+Y redoes. Changes less than a second apart, like typing in a task, are one step. In a text field, or while a task or dialog is open, Ctrl+Z is left to that. The history starts afresh when taskwise loads the board, and when it was changed on another machine
- The `waiting` tag asks what the task waits for, and shows it on the card
- Due dates in plain words, shown relative to today, or a specific day picked from a calendar (“pick a day…” in the task panel and the right-click menu)
- A deadline apart from the due (due = when to work on it, deadline = when it must be done): set it the same way from “+ deadline” in the task or the right-click menu; its flag badge turns amber three days before and red on the day and after, Table has a Deadline column, the due filter and the sort picker take deadlines too, and Focus lists tasks whose deadline is three days off or less, or missed, first
- Repeating tasks: “+ repeat” in the task or Repeat in the right-click menu, in plain words (“every monday”, “every weekday”, “every 2 weeks”, “every month on the 15th”, “every 12 march”, “3 days after done”). Marking one done archives it and puts a fresh one in its place with the next due, its subtasks unticked and its deadline the same distance away. The next due is always after today, so late ones don't pile up. Marking it not done takes the new one back, if you haven't changed it. A ↻ marks the tasks that repeat
- Skip this round, in a repeating task's menu or its repeat panel, moves it to its next due without counting it as done. Its subtasks start afresh, and you can undo it
- Task templates: Save as template in a task's menu keeps its title, text, subtasks, tags, links and contacts (not its due, deadline or repeat). A new task shows your templates while it has no text; click one to fill it in. The Templates view lists them all, to add, edit or delete one (its text, tags, links, files and contacts), or start a task from one
- Email templates, in the Templates view under the task ones: a name, a subject, a text and, if you like, the contacts and lists it goes to. Placeholders in braces, like `{first name}` or `{invoice number}`, are marked in it. New email opens a window to write this one email, leaving the template as it is: pick contacts and lists for To, CC and BCC (click one to move it between them), edit the subject and text freely, and click a placeholder to type in its place (Enter or Tab goes to the next one). It's filled in everywhere it is, and can still be changed. `{name}`, `{first name}`, `{email}` and a contact's own fields (`{company}`) are filled in from the person it goes to, when that is one person; with several, clicking one offers each person's. One not filled in stays as it is. Open email then opens it in the app picked in Settings › Email. A text too long for a link is copied, to paste into the message
- Filters by search, due date, board, section and tag
- **Show done** in the filter bar shows done tasks in the other views too; it starts off. Board keeps them in each board's Archive, Activity always counts them, and Focus always lists what got done today
- Tasks can depend on other tasks; the Graph view draws who waits on whom
- Each board has a folded Archive: done tasks go there, and any task can be archived

**Views**
- Board, List, Table, Agenda, Focus, Tags, Sections, Graph, Activity, Notes, Links, Contacts and Templates, on the keys 1 to 9, N, 0, C and T. Each button shows its key, like Board (1); Settings can hide them
- The top row of tabs is Tasks, Notes, Links, Contacts and Templates. The ways of looking at the tasks (Board to Activity) are a second row, shown only under Tasks, and Tasks opens the one you used last; the keys 1 to 9 still go straight to them
- Drag a card onto another lane to change it: in Agenda its due, in Tags its tag, in Sections its section, in Focus onto Today (due today) or the tag block (adds the tag)
- Each Agenda lane shows the days it covers under its name: Today “Fri 4 Dec”, Next week “Mon 7 – Sun 13 Dec”, Later “from Fri 1 Jan”
- Activity: a year of squares, one per day, shaded by tasks and subtasks done; click a day to see what they were

**Notes**
- Things to keep that aren't something to do, in the Notes view: a title and Markdown text, with tags, links, files and contacts, and no done, due or deadline. They stay out of the task views and counts. In the Grid layout they pack into columns like Google Keep, and a note with a table or code too wide for one column takes as many columns as it needs. Drag notes to put them in any order (pinned ones stay on top); new notes go first. Columns, in the bar, picks how many columns (Auto fits the width)
- Notes sit on the same groups and boards as your tasks: the Notes view shows each board with its notes, the Tasks views the same board with its tasks. Drag a note onto another board, or use the + on a board to add one there. Boards and groups can be added, renamed, moved and collapsed from either, and it shows in both. **Show only this board**, in a board's menu, gives its notes the full width. Layout, in the bar, switches between Boards and Grid (all the notes together)
- A note can be on a board or on none; the ones on none are above the boards. New links and files on a note without a board go in the Links of the board you pick. Deleting a board keeps its notes, on no board, and a hibernating board hides them
- Pinned notes come first. Search them, filter by board and tag, and sort them by hand, title, newest, oldest or recently edited; Notes remembers these apart from the tasks' own. In manual order, up and down arrows show when you point at a note, as on tasks
- While you drag a note that's on a board, a spot at the bottom takes it off
- Checkboxes in a note are only ticked: they stay in the text and don't count as subtasks
- Attach notes to a task with **+ note** in its panel (or Add note… in its menu), where you can also write a new one. They show on the task's card: click one to open it, or drag it onto another task to add it there too
- Turn into a note, in a task's menu, moves it to Notes with its text, ticked subtasks, tags, links, contacts and board. Its due, deadline, repeat and dependencies are not kept, and you can undo it
- Make a task, in a note, starts a task with the note's text, tags, links and contacts. The note stays, attached to the new task
- Contacts and the Links view show the notes a contact or link is on, next to the tasks

**Scripts in notes and tasks**
- A code block that starts with ```` ```bash run ````, ```` ```python run ```` or ```` ```js run ```` is a script: it gets a Run button, and what it prints shows under it as Markdown (lists, tables, links). On the board the card shows the output and leaves the code out. **+ script**, when editing a note or task, adds an empty one, or ask the AI to write it
- It runs on your computer as you, in your home folder, using the bash, python3 or node installed there. `run plain` shows the output as it is, for things in columns; `run timeout=300` gives it more than the usual 60 seconds (1800 at most). Output stops at 50,000 characters
- `run every=1h` repeats a script (`15m`, `1h`, `1d`...) while taskwise is open on its profile, starting after you run it once. A run that came due while taskwise was closed happens once when you open it. The script shows when it runs next, and Pause stops it. With several tabs open only the one you used last runs them. In a task it stops repeating once the task is done or archived, and the next round of a repeating task starts without the old output
- The last output is saved with the note, with when and on which computer it ran
- A script can run taskwise's own `./install.sh`: taskwise restarts after the script is done and its output is saved
- A script can use `sudo`: a small window in taskwise's colours shows the command and asks for your password, which goes straight to sudo: neither the page nor the server ever has it. Without GTK it's a plain zenity or kdialog one. A repeated run never opens that window: it stops and waits for you to press Run. What runs as root can't be stopped with Stop
- A script can do anything you can, so a new or changed one, or one newly set to repeat, is shown to you first and runs only after you OK it, once on each computer. The AI can write scripts but can't run or approve them. Stop ends a script, and so does closing the page

**Links**
- Web links and local files on each board, in nested folders. They show in the Links view, not on the boards in Tasks. Add, rename and delete them there: the + on a board or folder adds a link, local files or a folder there, a folder's ⋯ renames or deletes it (double-click its name to rename it too), and a link's ⋯ edits or deletes it
- Add a link or file to a task from its right-click menu › Add link or file…, which opens the task's Links panel (pick a board link, paste a new address, or add files or a folder)
- In the Links view, drag a link onto a task to attach it. A link, contact or list already on a task can be dragged onto another task to add it there too
- Clicking (or right-clicking) a link on a task opens its details, the same way a contact does: its address or path with a copy button and where it's kept, with Open, Open containing folder (for files), Edit and Remove from task under them. In a board's Links and the Links view each link has its menu from its ⋯ or a right-click, links typed in a task's text included

**Contacts**
- One address book for every board, in the Contacts view: people (name, email, an optional note) and lists of them. Each list has its own colour, picked in the list editor, and its chips use it. A contact can be in several lists, shown as chips on it. Drag a contact onto a list to add it there
- Contacts and lists carry markers for the tasks they're on (through a list, too); click one to open the task
- New contact can add one person, or several at once by pasting (with the lists to put them all in); a list can also be filled by pasting rows from a spreadsheet, a CSV or an email's To line: the separator (tabs, semicolons, commas, `|`) is found by itself, and a preview shows which contacts are new before they're added
- A header row is detected by itself. Its name (or first and last name), email and note columns are used, and every other column (phone, company, school…) is kept as a field on each contact. For someone already in your contacts, only missing fields are filled in
- A contact's fields can be edited, and added by hand, in the contact editor. In the Contacts view a row shows the email and lists, and a Details button opens the note and fields (search opens it by itself when a field matches)
- **Merge with another contact…**, in a contact's menu, joins two contacts that are the same person (ones that look alike are listed first). You pick one name, and tick each email, phone, address, note and other field to keep: tick both phones and the contact gets Phone and Phone 2. With two emails kept you choose the main one, and the other becomes Email 2. The kept contact takes the other's place on its tasks and notes, in templates and in lists, and Undo is offered
- Add contacts or whole lists to a task with **+ contact** in its panel (where you can also add a new contact on the spot), or from the task's right-click menu › Add contact or list…
- On a task, links and files sit on one row and contacts and lists on the row under it
- Clicking (or right-clicking) a contact or list on a task opens its details with every option under them. A contact shows its email, note, fields and lists, each value with a copy button and web addresses as links; a list shows its members' names. The options: new email to them as To, CC or BCC (the task's title is the subject), new email from one of your email templates, copy the addresses, edit, or remove from the task. The task's own menu can email everyone on it
- Settings › Email picks how messages open: Outlook (web), Gmail (web) or your default mail app. It starts unset. The chosen app's To, CC and BCC links can be edited there (with `{addresses}`, `{subject}`, `{mailto}` and `{body}`, an email template's text), and reset to their defaults

**AI chat**
- The **AI** button in the header (or the A key) opens a chat with Claude beside your boards. Ask about them ("what's due this week?") or have it add and change things: tasks (with subtasks, tags, due, deadline, repeat, what they wait for, what they depend on, or from a template; done or archived), notes (attached to tasks if you like), task and email templates, contacts (with their fields), contact lists, links and files in a board's Links, tags (colour, or renamed everywhere), boards and sections. It puts links, local files and folders, contacts and lists on tasks, notes and templates, reusing a link that's already saved. Ask "what did I do this week?" and it reads the days tasks were done and subtasks ticked. It doesn't delete anything
- **Ask AI about it…** in the menu of a task, note, contact, list, link, board or section (and on a right-click on a tag's column in the Tags view), or the **Ask AI** button when a task, note, template, contact or list is open, opens the chat with that thing attached, plus a few questions that fit it. Claude gets it as it is right then, so "break it into subtasks" or "draft an email to them" just works.
- It runs [Claude Code](https://claude.com/claude-code) with your own login, so it needs Claude Code installed and signed in (run `claude` once in a terminal). It gets only taskwise's own tools: no shell, no files, no web
- Each change shows in the chat as a line you can click to open what was made. The board updates as it goes, and Ctrl+Z takes back one answer's changes at a time
- The conversation carries on from message to message, and across reloads; New chat starts over. To pick the model, set `"chatModel"` (for example `"sonnet"`) in `~/.config/taskwise/settings.json`

## Network use

taskwise runs locally. It contacts the sites in your Links to get their icons, and
GitHub for the update check. Scripts you run from notes can contact anything. The AI chat, when you use it, sends your messages and
what Claude reads from your boards to Anthropic through Claude Code.

## Where data lives

- `<your folder>/board.json`: everything on your boards; `board.json.bak` is the
  previous save
- `<your folder>/board-<id>.json`: the same for each other profile, and
  `profiles.json`: the profiles' names and colours
- `~/.config/taskwise/config.json`: which folder you chose
- `~/.config/taskwise/scripts.json`: which scripts you OK'd on this computer (their
  hashes)
- `~/.config/taskwise/settings.json`: theme, text size, last view and filters
- `~/.cache/taskwise/favicons/`: link icons
- `~/.claude/projects/`: the AI chat's conversations, kept by Claude Code
- `~/.local/state/taskwise/`: update check state, and the server log when
  started without systemd
- `journalctl --user -u taskwise`: the server log when systemd started it
- `/usr/local/lib/systemd/user/taskwise.socket` and `taskwise.service`: the start
  on demand. `systemctl --user disable --now taskwise.socket` turns it off for
  your user.

## Credits and license

taskwise uses [FastAPI](https://github.com/fastapi/fastapi) (MIT) and
[uvicorn](https://github.com/encode/uvicorn) (BSD-3-Clause). The interface font
is [Inter](https://github.com/rsms/inter), under the SIL Open Font License
([static/fonts/Inter-LICENSE.txt](static/fonts/Inter-LICENSE.txt)). Written with
AI assistance (Claude).

Copyright (C) 2026 David Sousa. taskwise is licensed under the MIT License
([LICENSE](LICENSE)).
