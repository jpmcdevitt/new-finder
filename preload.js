const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  readDir:       (dirPath, showHidden) => ipcRenderer.invoke('read-dir', dirPath, showHidden),
  getHome:       ()                    => ipcRenderer.invoke('get-home'),
  copyPath:      (filePath)            => ipcRenderer.invoke('copy-path', filePath),
  pasteClipboard:(dirPath)             => ipcRenderer.invoke('paste-clipboard', dirPath),
  openFile:      (filePath)            => ipcRenderer.invoke('open-file', filePath),
  pickApp:       ()                    => ipcRenderer.invoke('pick-app'),
  openWith:      (filePath, appPath)   => ipcRenderer.invoke('open-with', filePath, appPath),
  openTerminalHere: (targetPath)       => ipcRenderer.invoke('open-terminal-here', targetPath),
  compressEntry: (filePath)            => ipcRenderer.invoke('compress-entry', filePath),
  pathDirname:   (p)                   => ipcRenderer.invoke('path-dirname', p),
  pathJoin:      (...parts)            => ipcRenderer.invoke('path-join', ...parts),
  pathExists:    (p)                   => ipcRenderer.invoke('path-exists', p),
  renameEntry:   (oldPath, newName)    => ipcRenderer.invoke('rename-entry', oldPath, newName),
  deleteEntry:   (filePath, isDir)     => ipcRenderer.invoke('delete-entry', filePath, isDir),
  newFolder:     (dirPath, name)       => ipcRenderer.invoke('new-folder', dirPath, name),
  newFile:       (dirPath, name)       => ipcRenderer.invoke('new-file', dirPath, name),
  loadBookmarks: ()                    => ipcRenderer.invoke('load-bookmarks'),
  saveBookmarks: (bookmarks)           => ipcRenderer.invoke('save-bookmarks', bookmarks),
});
