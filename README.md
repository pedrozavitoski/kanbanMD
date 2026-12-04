<p align="center"><img src="assets/kanbanMD.svg" width="96" alt="kanbanMD logo: three vertical bars between square brackets, like a tiny board with three columns"></p>

# kanbanMD

**English** · [Português](README.pt-BR.md)

A Kanban board for Windows on top of a Markdown file. The `.md` is the source of truth: what you change in the app goes to the file, and what changes in the file (Obsidian, VS Code, Notepad) shows up in the app.

![The kanbanMD window in the light theme, showing a board with three columns. To do has 4 cards: Plan the summer trip, with a checklist at 0 of 3, Review the client proposal, Read Shape Up and Replace the water filter. Doing has 2 cards: Monthly metrics report, with a checklist at 2 of 3 and a note, and Advanced Python course, at 1 of 2. Done has 3 cards, each with a checked box and the title struck through. Each card shows colored tag chips such as #work, #personal and #study. A tag filter bar runs across the top, and a bar of keyboard shortcuts runs along the bottom.](assets/screenshot-light-en.png)

There are also dark and ASCII themes; ASCII mimics an old green-phosphor monitor:

![The same board in the ASCII theme: green monospaced text on a black background, framed by dashed borders like an old terminal. Column titles read == TO DO ==, == DOING == and == DONE ==, open cards start with [ ], finished ones with [x], and tags appear between angle brackets. The file name shows as a C:\\> prompt with a blinking cursor.](assets/screenshot-ascii-en.png)

And the Notebook theme, which looks handwritten and hand-drawn on graph paper:

![The same board in the Notebook theme: a cream page with a light blue square grid, handwriting-style text and cards outlined in dark ink with slightly wobbly, hand-drawn borders, each card tilted a little. Tags look like strokes of highlighter in each tag's color, column titles have a wavy blue underline, and the cards in Done have a blue pen check mark and their titles crossed out in blue.](assets/screenshot-notebook-en.png)

To use it as a widget, mini mode shows only one or two columns you pick, in a narrow window, side by side or stacked one above the other, in the order you choose. Together with **Always on top** (the pin button), the window stays above the others and the board stays in view while you work. The global shortcut `Ctrl+Alt+K` shows and hides the app from anywhere.

<p align="center"><img src="assets/screenshot-mini-en.png" width="360" alt="kanbanMD in mini mode: a narrow window, about a third of the full width, showing only two columns stacked one above the other: Doing on top, with its 2 cards, and To do below, with 4 cards, scrolling past the bottom edge. In the title bar, the mini mode and Always on top pin buttons are highlighted as turned on. The shortcut bar wraps onto three lines at the bottom."></p>

## Download

Get the `.zip` of the latest version from [Releases](https://github.com/pedrozavitoski/kanbanMD/releases/latest), extract the folder wherever you like (for example `%LOCALAPPDATA%\Programs\kanbanMD`) and open `kanbanMD.exe`. No Python needed.

The executable isn't digitally signed, so the first time Windows may show "Windows protected your PC". Click **More info** and then **Run anyway**.

If you move the folder after turning on "Start with Windows", open the app once from the new place and it updates the startup entry by itself.

## Language

The app comes in English and Portuguese and follows the Windows display language. To switch, use **Language** in the menu (⋯) or in the tray icon. New boards start with their columns in the chosen language; existing boards are never changed.

## Publishing a version

A `v*` tag triggers GitHub Actions (`.github/workflows/release.yml`), which runs the tests, builds the `.exe` and creates the Release with the `.zip`:

```powershell
git tag v0.2.0
git push origin v0.2.0
```

## Running

```powershell
.venv\Scripts\python app.py            # normal window
.venv\Scripts\python app.py --hidden   # starts hidden in the tray
.venv\Scripts\python app.py --debug    # opens the WebView2 DevTools
```

First time: `python -m venv .venv` and `.venv\Scripts\pip install -r requirements-dev.txt`.

## Building the .exe

```powershell
.\build.ps1
```

The output is `dist\kanbanMD\kanbanMD.exe`. Copy the folder wherever you like (e.g. `%LOCALAPPDATA%\Programs\kanbanMD`).

## File format

Compatible with Obsidian's Kanban plugin:

```md
---

kanban-plugin: board
kanbanmd-lanes: [work, personal]

---

## To do

- [ ] Prepare the presentation #work #urgent
	Free-form card note
	- [ ] Subtask
	- [x] Finished subtask

## Done

**Complete**
- [x] Finished card
```

- `## Name` is a column; `- [ ]` is a card; lines indented with a tab are the card's note and checklist.
- A `#tag` in the title becomes a colored chip and a filter. Optional colors: `kanbanmd-tag-colors: {work: "#3b82f6"}`.
- Swimlanes: by default every tag on a visible card becomes a lane, and a card with several tags goes in the lane of its first tag. To use only some tags, list them in `kanbanmd-lanes` (or in the menu). Moving a card to another lane swaps that tag and keeps the others.
- `**Complete**` marks the done column: completing a card moves it there. Without it, the last column works as the done column (an option in the menu).

## Shortcuts

| Key | Action |
|---|---|
| `Ctrl+Alt+K` | show/hide (global) |
| `N` | new card |
| `/` | search (text or `#tag`) |
| arrows, `Enter`, `Esc` | move around, open, close |
| `X` | complete the selected card |
| `Delete` twice | delete the selected card |
| `Ctrl+←/→` | move the card to another column |
| `Ctrl+↑/↓` | reorder |

## Development

- `pytest` tests the parser (round-trip, validation, fixing) and checks that the translation files have the same keys.
- `python devserver.py` serves the UI at `http://localhost:8765/?dev=1` with the real Python API over HTTP, for debugging in a browser. It uses a temporary config folder.
- App settings: `%APPDATA%\kanbanMD\config.json`.

## Translations

Strings live in `ui/locales/<lang>.json`, in i18next's JSON v4 format (nested keys, `{{variable}}` and plurals with `_one`/`_other`). The UI and the Python side read the same files. To add a language, copy `en.json` to `<code>.json`, translate the values and add the code to `SUPPORTED` in `kanban/i18n.py` (and to the language lists in the menu in `ui/app.js` and in the tray in `kanban/tray.py`). Since the format is i18next's, the files work as-is in tools like Weblate or Crowdin.
