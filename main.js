const { app, BrowserWindow, ipcMain, clipboard, shell, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, execFileSync, spawn } = require('child_process');
const { copyItemsToDirectory, normalizeDropPaths } = require('./dragdrop');
const STAMP_SCRIPT_PATH = '/Users/jmcdevitt/bin/stamp.py';

function getMacIconPath() {
  const candidates = app.isPackaged
    ? [
      path.join(process.resourcesPath, 'icon.icns'),
      path.join(process.resourcesPath, 'app.asar.unpacked/build/icons/mac/icon.icns'),
    ]
    : [path.join(__dirname, 'build/icons/mac/icon.icns')];
  return candidates.find(candidate => fs.existsSync(candidate)) || candidates[0];
}

function applyDockIcon() {
  if (process.platform !== 'darwin') return;
  const iconPath = getMacIconPath();
  if (!fs.existsSync(iconPath)) return;
  try {
    app.dock.setIcon(nativeImage.createFromPath(iconPath));
  } catch (err) {
    console.warn('Could not set dock icon:', err.message);
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 500,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1a1a1f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('set-window-opaque', e => e.preventDefault());
  win.webContents.on('did-finish-load', () => {
    win.webContents.executeJavaScript(`window.__dragDropReady__ = true;`);
  });

  win.webContents.on('will-prevent-unload', e => e.preventDefault());
  win.webContents.on('before-input-event', e => {
    if (e.key === 'Escape') {
      win.webContents.send('drag-drop-reset');
    }
  });

  win.webContents.on('will-attach-webview', e => e.preventDefault());

  win.webContents.on('did-navigate', () => {
    win.webContents.send('drag-drop-reset');
  });

  win.webContents.on('did-start-navigation', () => {
    win.webContents.send('drag-drop-reset');
  });

  win.webContents.on('did-fail-load', () => {
    win.webContents.send('drag-drop-reset');
  });

  win.webContents.on('did-stop-loading', () => {
    win.webContents.send('drag-drop-reset');
  });

  win.webContents.on('did-attach-webview', e => e.preventDefault());
  win.webContents.on('did-create-window', e => e.preventDefault());

  win.webContents.on('will-redirect', e => e.preventDefault());

  win.webContents.on('will-navigate', e => e.preventDefault());

  win.webContents.on('new-window', e => e.preventDefault());

  win.webContents.session.on('will-download', e => e.preventDefault());

  win.webContents.on('drop-files', (_e, files) => {
    console.log('main drop-files event', JSON.stringify(files));
    win.webContents.send('drag-drop-files', files);
  });

  win.webContents.on('drag-enter', (_e, dragData) => {
    console.log('main drag-enter event', JSON.stringify(dragData));
    win.webContents.send('drag-drop-enter', dragData?.files || []);
  });

  win.webContents.on('will-navigate', e => e.preventDefault());

  win.loadFile('index.html');
}

app.whenReady().then(() => {
  applyDockIcon();
  createWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ── IPC handlers ──────────────────────────────────────────────────────────────

ipcMain.handle('read-dir', async (_e, dirPath, showHidden) => {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const result = [];
    for (const entry of entries) {
      if (!showHidden && entry.name.startsWith('.')) continue;
      const fullPath = path.join(dirPath, entry.name);
      let size = null, mtime = null, kind = 'Unknown';
      let isDirectory; // resolved directory flag from fs.stat
      try {
        const stat = fs.statSync(fullPath);
        mtime = stat.mtime.toISOString();
        isDirectory = stat.isDirectory();
        if (isDirectory) { kind = 'Folder'; }
        else { size = stat.size; const ext = path.extname(entry.name).toLowerCase().slice(1); kind = ext ? ext.toUpperCase() : 'File'; }
      } catch (_) {}
      const isSymlink = typeof entry.isSymbolicLink === 'function' ? entry.isSymbolicLink() : false;
      result.push({ name: entry.name, fullPath, isDir: (typeof isDirectory !== 'undefined' ? isDirectory : entry.isDirectory()), isSymlink, size, mtime, kind });
    }
    return { ok: true, entries: result };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('get-home', () => os.homedir());
ipcMain.handle('copy-path', (_e, filePath) => { clipboard.writeText(filePath); return true; });
ipcMain.handle('paste-clipboard', async (_e, dirPath) => {
  try {
    const text = clipboard.readText();
    if (!text) return { ok: false, error: 'Clipboard is empty' };
    const sourceText = text.trim();
    if (!sourceText) return { ok: false, error: 'Clipboard contains an invalid path' };
    let sourcePath = sourceText;
    if (!fs.existsSync(sourcePath)) {
      const candidate = path.join(dirPath, sourceText);
      if (fs.existsSync(candidate)) sourcePath = candidate;
    }
    if (!fs.existsSync(sourcePath)) return { ok: false, error: 'Source does not exist' };
    const targetPath = path.join(dirPath, path.basename(sourcePath));
    if (fs.existsSync(targetPath)) return { ok: false, error: 'Item already exists' };
    if (fs.statSync(sourcePath).isDirectory()) {
      fs.cpSync(sourcePath, targetPath, { recursive: true });
    } else {
      fs.copyFileSync(sourcePath, targetPath);
    }
    return { ok: true, newPath: targetPath };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('open-file', (_e, filePath) => { shell.openPath(filePath); return true; });
ipcMain.handle('pick-app', async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Choose an application',
      properties: ['openFile'],
      filters: [{ name: 'Applications', extensions: ['app', 'exe', 'bat', 'cmd', 'sh', 'command'] }],
    });
    if (canceled || !filePaths?.length) return { ok: false };
    return { ok: true, appPath: filePaths[0] };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('open-with', async (_e, filePath, appPath) => {
  try {
    if (process.platform === 'darwin') {
      spawn('open', ['-a', appPath, filePath], { detached: true, stdio: 'ignore' });
    } else {
      spawn(appPath, [filePath], { detached: true, stdio: 'ignore' });
    }
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('open-terminal-here', async (_e, targetPath) => {
  try {
    const resolved = fs.existsSync(targetPath) ? targetPath : path.dirname(targetPath);
    if (process.platform === 'darwin') {
      spawn('open', ['-a', 'Terminal', resolved], { detached: true, stdio: 'ignore' });
    } else if (process.platform === 'win32') {
      spawn('wt', ['-d', resolved], { detached: true, stdio: 'ignore' });
    } else {
      spawn('gnome-terminal', { cwd: resolved, detached: true, stdio: 'ignore' });
    }
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('compress-entry', async (_e, filePath) => {
  try {
    const dir = path.dirname(filePath);
    const baseName = path.basename(filePath);
    const archiveName = `${baseName}.zip`;
    let archivePath = path.join(dir, archiveName);
    let counter = 1;
    while (fs.existsSync(archivePath)) {
      archivePath = path.join(dir, `${baseName}-${counter}.zip`);
      counter += 1;
    }
    execFileSync('zip', ['-r', archivePath, baseName], { cwd: dir });
    return { ok: true, archivePath };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('stamp-file', async (_e, filePath) => {
  try {
    if (typeof filePath !== 'string' || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return { ok: false, error: 'Select an existing file to stamp' };
    }
    if (!fs.existsSync(STAMP_SCRIPT_PATH)) return { ok: false, error: `Stamp script not found: ${STAMP_SCRIPT_PATH}` };
    return await new Promise(resolve => {
      execFile('python3', [STAMP_SCRIPT_PATH, filePath], { timeout: 30000 }, (err, _stdout, stderr) => {
        if (err) resolve({ ok: false, error: stderr.trim() || err.message });
        else resolve({ ok: true });
      });
    });
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('path-dirname', (_e, p) => path.dirname(p));
ipcMain.handle('path-join', (_e, ...parts) => path.join(...parts));
ipcMain.handle('path-exists', (_e, p) => { try { fs.accessSync(p); return true; } catch { return false; } });
ipcMain.handle('start-drag', (_e, sourcePaths) => {
  try {
    const webContents = _e.sender;
    const win = BrowserWindow.fromWebContents(webContents);
    if (!win) return { ok: false, error: 'Window not available' };

    const paths = (Array.isArray(sourcePaths) ? sourcePaths : [sourcePaths]).filter(Boolean);
    if (!paths.length) return { ok: false, error: 'No files to drag' };

    const iconPath = getMacIconPath();
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
    const dragIcon = icon && !icon.isEmpty() ? icon : undefined;
    if (process.platform === 'darwin' && !dragIcon) {
      console.warn(`Could not load macOS drag icon from ${iconPath}`);
    }

    const validPaths = paths
      .filter(p => typeof p === 'string' && fs.existsSync(p))
      .map(p => path.resolve(p));
    if (!validPaths.length) return { ok: false, error: 'No existing files to drag' };

    if (process.platform === 'darwin') {
      const dragData = validPaths.length === 1
        ? { file: validPaths[0], icon: dragIcon }
        : { files: validPaths, icon: dragIcon };
      win.webContents.startDrag(dragData);
      return { ok: true };
    }

    if (validPaths.length === 1) {
      win.webContents.startDrag({ file: validPaths[0], icon: dragIcon });
    } else {
      win.webContents.startDrag({ files: validPaths, icon: dragIcon });
    }

    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});
ipcMain.handle('normalize-drop-paths', (_e, eventOrPaths, baseDir) => {
  try {
    return normalizeDropPaths(eventOrPaths, baseDir);
  } catch (err) {
    return [];
  }
});

ipcMain.handle('drop-items', async (_e, targetDir, sourcePaths) => {
  try {
    const normalizedSourcePaths = normalizeDropPaths(sourcePaths || [], targetDir);
    const copiedPaths = copyItemsToDirectory(normalizedSourcePaths, targetDir);
    return { ok: true, copiedPaths };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('rename-entry', async (_e, oldPath, newName) => {
  try {
    const dir = path.dirname(oldPath);
    const newPath = path.join(dir, newName);
    fs.renameSync(oldPath, newPath);
    return { ok: true, newPath };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('delete-entry', async (_e, filePath, isDir) => {
  try {
    if (isDir) fs.rmSync(filePath, { recursive: true, force: true });
    else fs.unlinkSync(filePath);
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('new-folder', async (_e, dirPath, name) => {
  try {
    const newPath = path.join(dirPath, name);
    fs.mkdirSync(newPath);
    return { ok: true, newPath };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('new-file', async (_e, dirPath, name) => {
  try {
    const newPath = path.join(dirPath, name);
    fs.writeFileSync(newPath, '');
    return { ok: true, newPath };
  } catch (err) { return { ok: false, error: err.message }; }
});

ipcMain.handle('load-bookmarks', async () => {
  const bPath = path.join(os.homedir(), '.better-finder-bookmarks.json');
  try { return JSON.parse(fs.readFileSync(bPath, 'utf8')); }
  catch { return defaultBookmarks(); }
});

ipcMain.handle('save-bookmarks', async (_e, bookmarks) => {
  const bPath = path.join(os.homedir(), '.better-finder-bookmarks.json');
  fs.writeFileSync(bPath, JSON.stringify(bookmarks, null, 2));
  return true;
});

function defaultBookmarks() {
  const home = os.homedir();
  return [
    { name: 'Home',      path: home,                        icon: '🏠' },
    { name: 'Desktop',   path: path.join(home, 'Desktop'),  icon: '🖥' },
    { name: 'Documents', path: path.join(home, 'Documents'),icon: '📄' },
    { name: 'Downloads', path: path.join(home, 'Downloads'),icon: '📥' },
    { name: 'Pictures',  path: path.join(home, 'Pictures'), icon: '🖼' },
    { name: 'Music',     path: path.join(home, 'Music'),    icon: '🎵' },
    { name: 'Movies',    path: path.join(home, 'Movies'),   icon: '🎬' },
  ];
}
