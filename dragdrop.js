const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

function getTransferUriList(transfer) {
  for (const type of ['text/uri-list', 'public.file-url', 'text/plain']) {
    try {
      const value = transfer?.getData?.(type);
      if (value) return value;
    } catch {}
  }
  return '';
}

function buildDragPayload(sourcePaths) {
  const normalizedPaths = (Array.isArray(sourcePaths) ? sourcePaths : [sourcePaths])
    .filter(Boolean)
    .map(p => String(p).replace(/\\/g, '/'));

  const fileUris = normalizedPaths.map(p => {
    const normalizedPath = path.resolve(p);
    return pathToFileURL(normalizedPath).toString();
  });

  return {
    normalizedPaths,
    fileUris,
    textUriList: fileUris.join('\n'),
    textPlain: fileUris.join('\n'),
  };
}

function normalizeDropPaths(eventOrPaths, baseDir = process.cwd()) {
  const paths = [];
  const homeDir = process.env.HOME || os.homedir();
  const candidateRoots = [baseDir, homeDir, path.join(homeDir, 'Documents'), path.join(homeDir, 'Desktop'), path.join(homeDir, 'Downloads')];

  const addPath = (value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed) return;

    let normalized = trimmed;
    if (/^file:\/\//i.test(normalized)) {
      try {
        normalized = fileURLToPath(normalized);
      } catch {
        normalized = normalized.replace(/^file:\/\//i, '');
      }
    }

    if (normalized.startsWith('~/')) {
      normalized = path.join(process.env.HOME || '', normalized.slice(2));
    }

    if (normalized.startsWith('~')) {
      normalized = path.join(process.env.HOME || '', normalized.slice(1));
    }

    if (normalized.startsWith('/') || normalized.startsWith('\\\\')) {
      paths.push(normalized);
      return;
    }

    if (normalized.includes(path.sep) || normalized.includes('/')) {
      paths.push(normalized);
      return;
    }

    if (normalized.includes(':') && normalized.length > 1) {
      paths.push(normalized);
      return;
    }

    const resolved = path.resolve(baseDir, normalized);
    const candidates = [resolved];
    const baseName = path.basename(normalized);
    if (baseName && baseName !== normalized) {
      candidates.push(path.resolve(baseDir, baseName));
    }
    for (const root of candidateRoots) {
      candidates.push(path.join(root, normalized));
      if (baseName) {
        candidates.push(path.join(root, baseName));
      }
    }

    const existingCandidate = candidates.find(candidate => fs.existsSync(candidate));
    paths.push(existingCandidate || resolved);
  };

  if (Array.isArray(eventOrPaths)) {
    eventOrPaths.forEach(addPath);
    return [...new Set(paths.filter(Boolean))];
  }

  const transfer = eventOrPaths?.dataTransfer;
  const fileList = transfer?.files;
  if (fileList?.length) {
    const absolutePaths = [];
    const fallbackNames = [];
    for (const file of fileList) {
      if (typeof file?.path === 'string' && file.path.trim()) {
        absolutePaths.push(file.path);
      } else if (typeof file?.name === 'string' && file.name.trim()) {
        fallbackNames.push(file.name);
      }
    }
    absolutePaths.forEach(addPath);

    const uriList = getTransferUriList(transfer);
    const uriCandidates = uriList.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
    uriCandidates.forEach(addPath);

    if (!absolutePaths.length && !uriCandidates.length) {
      fallbackNames.forEach(addPath);
    }
  }

  if (!paths.length) {
    const fallbackNames = [];
    for (const item of transfer?.items || []) {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry?.();
      if (entry) {
        if (entry.fullPath && (entry.fullPath.startsWith('/') || entry.fullPath.includes(':'))) {
          addPath(entry.fullPath);
        } else if (entry.name) {
          fallbackNames.push(entry.name);
        }
      } else if (item.getAsFile) {
        const file = item.getAsFile();
        if (typeof file?.path === 'string' && file.path.trim()) {
          addPath(file.path);
        } else if (typeof file?.name === 'string' && file.name.trim()) {
          fallbackNames.push(file.name);
        }
      }
    }

    if (!paths.length) {
      const uriList = getTransferUriList(transfer);
      const uriCandidates = uriList.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
      uriCandidates.forEach(addPath);
    }

    if (!paths.length) fallbackNames.forEach(addPath);
  }

  if (!paths.length) {
    const uriList = getTransferUriList(transfer);
    const uriCandidates = uriList.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
    uriCandidates.forEach(uri => addPath(uri));
  }

  return [...new Set(paths.filter(Boolean))];
}

function getUniqueDestinationPath(targetDir, sourcePath) {
  const baseName = path.basename(sourcePath);
  const ext = path.extname(baseName);
  const nameWithoutExt = ext ? baseName.slice(0, -ext.length) : baseName;
  let candidatePath = path.join(targetDir, baseName);
  let counter = 1;

  while (fs.existsSync(candidatePath)) {
    const suffix = ext ? `${nameWithoutExt}-${counter}${ext}` : `${nameWithoutExt}-${counter}`;
    candidatePath = path.join(targetDir, suffix);
    counter += 1;
  }

  return candidatePath;
}

function copyItemsToDirectory(sourcePaths, targetDir) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const copiedPaths = [];
  for (const sourcePath of sourcePaths) {
    if (!fs.existsSync(sourcePath)) continue;
    const destPath = getUniqueDestinationPath(targetDir, sourcePath);
    if (fs.statSync(sourcePath).isDirectory()) {
      fs.cpSync(sourcePath, destPath, { recursive: true });
    } else {
      fs.copyFileSync(sourcePath, destPath);
    }
    copiedPaths.push(destPath);
  }
  return copiedPaths;
}

module.exports = { copyItemsToDirectory, normalizeDropPaths, buildDragPayload, getTransferUriList };
