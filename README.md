# Better Finder

A polished single-pane file manager for macOS — everything Finder's list view should be.

## Features

- **Dual-breadcrumb navigation** — click any segment to jump there
- **Keyboard-driven** — no mouse required
- **Copy path** — for the selected file, or the current folder
- **Show/hide hidden files** — toggle with button or keyboard
- **Sortable columns** — Name, Size, Kind, Modified (folders always first)
- **Live filter** — type `/` to focus, filters instantly
- **Opens files** — double-click or Enter uses the system default app

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `↑` / `↓` | Move selection |
| `Enter` | Open file or enter folder |
| `Backspace` | Go up one level |
| `/` | Focus search/filter |
| `Esc` | Clear search |
| `⌘⇧C` | Copy path of selected item (or current folder) |
| `⌘O` | Open selected item |
| `⌘⇧.` | Toggle hidden files |

## Requirements

- [Node.js](https://nodejs.org/) (v18+ recommended)
- macOS (also works on Windows/Linux)

## Install & Run

```bash
# 1. Enter the project folder
cd better-finder

# 2. Install Electron (one-time)
npm install

# 3. Run it
npm start
```

## Build a standalone .app (optional)

```bash
npm install --save-dev electron-builder
npx electron-builder --mac
```
The `.app` will be in the `dist/` folder — drag it to Applications.
