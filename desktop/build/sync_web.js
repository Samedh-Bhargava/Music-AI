#!/usr/bin/env node
/**
 * Copy the current web app and Python server into desktop/ so the Electron
 * package always contains the same website that is served by the web app.
 */
const fs = require('fs');
const path = require('path');

const DESKTOP_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(DESKTOP_DIR, '..');

const copyFile = (name) => {
  const source = path.join(ROOT_DIR, name);
  if (!fs.existsSync(source)) return false;
  fs.copyFileSync(source, path.join(DESKTOP_DIR, name));
  return true;
};

const copied = [];
for (const name of ['index.html', 'landing.html', 'manifest.webmanifest', 'sw.js']) {
  if (copyFile(name)) copied.push(name);
}

const staticSource = path.join(ROOT_DIR, 'static');
const staticTarget = path.join(DESKTOP_DIR, 'static');
fs.rmSync(staticTarget, { recursive: true, force: true });
fs.mkdirSync(staticTarget, { recursive: true });
const copyStaticDir = (sourceDir, targetDir) => {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const source = path.join(sourceDir, entry.name);
    const target = path.join(targetDir, entry.name);
    if (entry.isDirectory()) { copyStaticDir(source, target); continue; }
    if (!entry.isFile() || /^test-.*\.js$/.test(entry.name)) continue;
    fs.copyFileSync(source, target);
    copied.push(path.relative(DESKTOP_DIR, target).replace(/\\/g, '/'));
  }
};
copyStaticDir(staticSource, staticTarget);

const serverSource = path.join(ROOT_DIR, 'server');
const serverTarget = path.join(DESKTOP_DIR, 'server');
fs.rmSync(serverTarget, { recursive: true, force: true });
fs.mkdirSync(serverTarget, { recursive: true });
for (const entry of fs.readdirSync(serverSource, { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  if (!entry.name.endsWith('.py') && entry.name !== 'requirements.txt') continue;
  if (/^test_.*\.py$/.test(entry.name)) continue;
  fs.copyFileSync(path.join(serverSource, entry.name), path.join(serverTarget, entry.name));
  copied.push(`server/${entry.name}`);
}

console.log(`Synced ${copied.length} web app files into ${DESKTOP_DIR}`);
