const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { copyItemsToDirectory, normalizeDropPaths, buildDragPayload } = require('../dragdrop');

test('copies files and folders into a directory with unique names', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-dragdrop-'));
  const targetDir = path.join(tmpRoot, 'target');
  fs.mkdirSync(targetDir, { recursive: true });

  fs.writeFileSync(path.join(targetDir, 'source.txt'), 'existing');
  fs.mkdirSync(path.join(targetDir, 'source-folder'), { recursive: true });

  const sourceFile = path.join(tmpRoot, 'source.txt');
  const sourceFolder = path.join(tmpRoot, 'source-folder');
  fs.writeFileSync(sourceFile, 'hello');
  fs.mkdirSync(sourceFolder, { recursive: true });
  fs.writeFileSync(path.join(sourceFolder, 'nested.txt'), 'nested');

  const copied = copyItemsToDirectory([sourceFile, sourceFolder], targetDir);

  assert.deepEqual(copied.map(p => path.basename(p)).sort(), ['source-1.txt', 'source-folder-1']);
  assert.ok(fs.existsSync(path.join(targetDir, 'source-1.txt')));
  assert.ok(fs.existsSync(path.join(targetDir, 'source-folder-1')));
});

test('normalizes Finder-style file URIs into filesystem paths', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-drop-'));
  const sourceFile = path.join(tmpRoot, 'dragged.txt');
  fs.writeFileSync(sourceFile, 'hello');

  const payload = {
    dataTransfer: {
      getData(type) {
        if (type === 'text/uri-list') return pathToFileURL(sourceFile).toString();
        return '';
      },
      files: [],
      items: [],
    },
  };

  assert.deepEqual(normalizeDropPaths(payload), [sourceFile]);
});

test('normalizes macOS public.file-url drops into filesystem paths', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-public-file-url-'));
  const sourceFile = path.join(tmpRoot, 'finder-item.txt');
  fs.writeFileSync(sourceFile, 'hello');

  const payload = {
    dataTransfer: {
      getData(type) {
        return type === 'public.file-url' ? pathToFileURL(sourceFile).toString() : '';
      },
      files: [],
      items: [],
    },
  };

  assert.deepEqual(normalizeDropPaths(payload), [sourceFile]);
});

test('prefers Finder URIs over file names for cross-folder drops', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-cross-folder-'));
  const sourceDir = path.join(tmpRoot, 'source folder');
  const targetDir = path.join(tmpRoot, 'target folder');
  const sourceFile = path.join(sourceDir, 'dragged file.txt');
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(sourceFile, 'hello');

  const payload = {
    dataTransfer: {
      files: [{ name: 'dragged file.txt' }],
      items: [],
      getData(type) {
        return type === 'text/uri-list' ? pathToFileURL(sourceFile).toString() : '';
      },
    },
  };

  assert.deepEqual(normalizeDropPaths(payload, targetDir), [sourceFile]);
  assert.deepEqual(copyItemsToDirectory(normalizeDropPaths(payload, targetDir), targetDir), [
    path.join(targetDir, 'dragged file.txt'),
  ]);
});

test('normalizes multiple Finder URI items when file names are also present', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-multiple-drop-'));
  const sourceDir = path.join(tmpRoot, 'source');
  const targetDir = path.join(tmpRoot, 'target');
  const sourceFile = path.join(sourceDir, 'one.txt');
  const sourceFolder = path.join(sourceDir, 'two folder');
  fs.mkdirSync(sourceFolder, { recursive: true });
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(sourceFile, 'one');

  const uriList = [sourceFile, sourceFolder].map(sourcePath => pathToFileURL(sourcePath).toString()).join('\n');
  const payload = {
    dataTransfer: {
      files: [{ name: 'one.txt' }, { name: 'two folder' }],
      items: [],
      getData(type) {
        return type === 'text/uri-list' ? uriList : '';
      },
    },
  };

  assert.deepEqual(normalizeDropPaths(payload, targetDir), [sourceFile, sourceFolder]);
});

test('builds absolute file URIs for drag payloads', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'better-finder-drag-payload-'));
  const sourceFile = path.join(tmpRoot, 'dragged file.txt');
  fs.writeFileSync(sourceFile, 'hello');

  const payload = buildDragPayload([sourceFile]);

  assert.equal(payload.fileUris[0].startsWith('file:///'), true);
  assert.match(payload.fileUris[0], /dragged%20file\.txt$/);
  assert.equal(payload.textUriList, payload.fileUris.join('\n'));
});
