const { app, BrowserWindow, ipcMain, Menu, shell, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const net = require('net');
const http = require('http');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let pythonProcess = null;
let pythonPort = 0;
const isDev = !app.isPackaged;
const isMac = process.platform === 'darwin';

// Use a stable local port so the app keeps the same browser origin between
// launches. localStorage saves (scores, settings) are stored per origin, so a
// random port made saved scores disappear on the next launch.
const LOCAL_APP_PORTS = [47821, 47822, 47823, 47824];

function canUsePort(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

function findFreePort() {
  return (async () => {
    for (const port of LOCAL_APP_PORTS) {
      if (await canUsePort(port)) return port;
    }
    return new Promise((resolve) => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => resolve(47821));
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        server.close(() => resolve(port));
      });
    });
  })();
}

function bundledPython() {
  const base = isDev
    ? path.join(__dirname, '..', 'python', 'dist')
    : path.join(process.resourcesPath, 'python');
  return process.platform === 'win32'
    ? path.join(base, 'venv', 'Scripts', 'python.exe')
    : path.join(base, 'venv', 'bin', 'python');
}

function getPythonExecutable() {
  const configured = process.env.SONORA_PYTHON;
  if (configured && fs.existsSync(configured)) return configured;
  const bundled = bundledPython();
  if (fs.existsSync(bundled)) return bundled;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function getServerScript() {
  return isDev
    ? path.join(__dirname, '..', '..', 'server', 'main.py')
    : path.join(process.resourcesPath, 'server', 'main.py');
}

function getProjectRoot() {
  return isDev ? path.join(__dirname, '..', '..') : process.resourcesPath;
}

function mediaToolCandidates(name) {
  const filename = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [];
  const envNames = name === 'ffprobe' ? ['SONORA_FFPROBE_BIN', 'FFPROBE_BIN'] : ['SONORA_FFMPEG_BIN', 'FFMPEG_BIN'];
  for (const key of envNames) {
    const raw = process.env[key];
    if (!raw) continue;
    const cleaned = raw.replace(/^"|"$/g, '');
    candidates.push(fs.existsSync(cleaned) && fs.statSync(cleaned).isDirectory() ? path.join(cleaned, filename) : cleaned);
  }
  const pathParts = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathParts) candidates.push(path.join(dir, filename));
  const localAppData = process.env.LOCALAPPDATA;
  if (process.platform === 'win32' && localAppData) {
    candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', filename));
    const packages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const pkg of fs.readdirSync(packages)) {
        if (!pkg.toLowerCase().startsWith('gyan.ffmpeg')) continue;
        const pkgDir = path.join(packages, pkg);
        for (const child of fs.readdirSync(pkgDir)) {
          if (!child.toLowerCase().startsWith('ffmpeg')) continue;
          candidates.push(path.join(pkgDir, child, 'bin', filename));
        }
      }
    } catch (_) { /* The WinGet package folder may not exist. */ }
  }
  for (const dir of ['C:\\ffmpeg\\bin', 'C:\\Program Files\\ffmpeg\\bin', 'C:\\Program Files\\FFmpeg\\bin']) {
    if (process.platform === 'win32') candidates.push(path.join(dir, filename));
  }
  if (process.platform !== 'win32') {
    candidates.push(path.join('/opt/homebrew/bin', filename), path.join('/usr/local/bin', filename), path.join('/usr/bin', filename));
  }
  return candidates;
}

function findMediaTool(name) {
  for (const candidate of mediaToolCandidates(name)) {
    try {
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch (_) { /* Ignore unreadable PATH entries. */ }
  }
  return '';
}

function serverEnvironment(projectRoot) {
  const resources = isDev
    ? path.join(__dirname, '..', 'python', 'dist')
    : path.join(process.resourcesPath, 'python');
  const env = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PYTHONIOENCODING: 'utf-8',
    PYTHONPATH: path.join(projectRoot, 'server'),
    SONORA_ENABLE_YTDLP: process.env.SONORA_ENABLE_YTDLP || 'true',
  };
  // Windows keeps the variable name as "Path". Remove it before setting PATH
  // so the child process gets one path list with the bundled tools included.
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === 'path') delete env[key];
  }
  const audiveris = path.join(resources, 'audiveris', 'bin', process.platform === 'win32' ? 'Audiveris.bat' : 'Audiveris');
  if (fs.existsSync(audiveris)) env.AUDIVERIS_BIN = audiveris;
  const tessdata = path.join(resources, 'tessdata');
  if (fs.existsSync(tessdata)) env.TESSDATA_PREFIX = tessdata;
  const extraPath = [];
  const ffmpeg = findMediaTool('ffmpeg');
  const ffprobe = findMediaTool('ffprobe');
  if (ffmpeg) { env.SONORA_FFMPEG_BIN = ffmpeg; extraPath.push(path.dirname(ffmpeg)); }
  if (ffprobe) { env.SONORA_FFPROBE_BIN = ffprobe; extraPath.push(path.dirname(ffprobe)); }
  const bundledBin = process.platform === 'win32'
    ? path.join(resources, 'venv', 'Scripts')
    : path.join(resources, 'venv', 'bin');
  env.PATH = [...new Set([bundledBin, ...extraPath, ...(env.PATH || '').split(path.delimiter).filter(Boolean)])].join(path.delimiter);
  return env;
}

function waitForServer(port, timeoutMs = 45000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (!pythonProcess) {
        reject(new Error('The local music server stopped before it became ready.'));
        return;
      }
      const request = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 1500 }, (response) => {
        response.resume();
        if (response.statusCode === 200) resolve(port);
        else retry();
      });
      request.on('timeout', () => request.destroy());
      request.on('error', retry);
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) reject(new Error('The local music server did not start in time.'));
      else setTimeout(check, 250);
    };
    check();
  });
}

async function startPythonServer() {
  const pythonExe = getPythonExecutable();
  const serverScript = getServerScript();
  const projectRoot = getProjectRoot();
  const port = await findFreePort();
  const args = [serverScript, '--port', String(port), '--host', '127.0.0.1', '--desktop', '--root', projectRoot];
  let recentLog = '';

  pythonProcess = spawn(pythonExe, args, { env: serverEnvironment(projectRoot), stdio: ['ignore', 'pipe', 'pipe'] });

  const record = (data) => {
    const text = data.toString();
    recentLog = (recentLog + text).slice(-4000);
    console.log('[Sonora server]', text.trimEnd());
  };
  pythonProcess.stdout?.on('data', record);
  pythonProcess.stderr?.on('data', record);
  pythonProcess.on('error', (error) => {
    console.error('Failed to start the local server:', error);
  });
  pythonProcess.on('exit', (code) => {
    console.log('Local server exited with code:', code);
    pythonProcess = null;
  });

  try {
    await waitForServer(port);
  } catch (error) {
    const detail = recentLog.trim();
    throw new Error(detail ? `${error.message}\n\n${detail}` : error.message);
  }
  pythonPort = port;
  return port;
}

function stopPythonServer() {
  if (pythonProcess) {
    pythonProcess.kill();
    pythonProcess = null;
    pythonPort = 0;
  }
}

function createMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Score', accelerator: 'CmdOrCtrl+N', click: () => mainWindow?.webContents.send('menu-action', 'new-score') },
        { label: 'Open Score...', accelerator: 'CmdOrCtrl+O', click: () => mainWindow?.webContents.send('menu-action', 'open-score') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' }, { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }, { type: 'separator' }, { role: 'window' }] : [{ role: 'close' }]),
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Learn More', click: () => shell.openExternal('https://github.com/Samedh-Bhargava/Music-AI') },
        { label: 'Report Issue', click: () => shell.openExternal('https://github.com/Samedh-Bhargava/Music-AI/issues') },
        { type: 'separator' },
        {
          label: 'About Sonora',
          click: () => dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'About Sonora',
            message: 'Sonora — Music Score Studio',
            detail: `Version ${app.getVersion()}\nA local music workspace for scores, recordings, and practice.\n\nBuilt with Electron, FastAPI, and Spotify Basic Pitch.`,
            buttons: ['OK'],
          }),
        },
      ],
    },
  ];
  if (isMac) {
    template.unshift({
      label: app.name,
      submenu: [
        { role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
      ],
    });
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showStartupError(message) {
  const safe = String(message).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
  const html = `<!doctype html><meta charset="utf-8"><body style="font-family:system-ui,sans-serif;background:#f5f7f4;color:#1d2925;padding:40px"><h1>Sonora could not start the local music server</h1><p>Check that the bundled Python runtime is installed. You can also set <code>SONORA_PYTHON</code> to a working Python executable.</p><pre style="white-space:pre-wrap;background:#fff;padding:16px;border:1px solid #dde5dd;border-radius:8px">${safe}</pre></body>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'Sonora — Music Score Studio',
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
    backgroundColor: '#f5f7f4',
  });

  // Web MIDI note output needs only the "midi" permission (no SysEx).
  // Grant it only to the bundled local app page, never to other origins.
  const allowedPermissions = new Set(['midi']);
  const localOriginPattern = new RegExp(`^http://(127\\.0\\.0\\.1|localhost):${pythonPort}(/|$)`);
  const isLocalAppUrl = url => typeof url === 'string' && localOriginPattern.test(url);
  mainWindow.webContents.session.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (!allowedPermissions.has(permission)) return false;
    const url = requestingOrigin || (webContents && typeof webContents.getURL === 'function' ? webContents.getURL() : '');
    return isLocalAppUrl(url);
  });
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (!allowedPermissions.has(permission)) { callback(false); return; }
    const url = (details && details.requestingUrl) || (webContents && typeof webContents.getURL === 'function' ? webContents.getURL() : '');
    callback(isLocalAppUrl(url));
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`http://127.0.0.1:${pythonPort}/`)) return;
    event.preventDefault();
    shell.openExternal(url);
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  createMenu();

  try {
    const port = await startPythonServer();
    await mainWindow.loadURL(`http://127.0.0.1:${port}/studio`);
  } catch (error) {
    console.error('Startup error:', error);
    await mainWindow.loadURL(showStartupError(error.message));
  }
  mainWindow.show();
}

ipcMain.handle('get-python-port', () => pythonPort);
ipcMain.handle('show-open-dialog', async (event, options) => mainWindow ? dialog.showOpenDialog(mainWindow, options) : { canceled: true, filePaths: [] });
ipcMain.handle('show-save-dialog', async (event, options) => mainWindow ? dialog.showSaveDialog(mainWindow, options) : { canceled: true, filePath: undefined });
ipcMain.handle('read-file', async (event, filePath) => fs.promises.readFile(filePath, 'utf-8'));
ipcMain.handle('write-file', async (event, filePath, content) => fs.promises.writeFile(filePath, content, 'utf-8'));
ipcMain.handle('show-message-box', async (event, options) => mainWindow ? dialog.showMessageBox(mainWindow, options) : { response: 0 });
ipcMain.handle('open-external', async (event, url) => shell.openExternal(url));
ipcMain.on('menu-action', (event, action) => mainWindow?.webContents.send('menu-action', action));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { stopPythonServer(); if (!isMac) app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('before-quit', stopPythonServer);

app.on('web-contents-created', (event, contents) => {
  contents.on('new-window', (event, navigationUrl) => {
    event.preventDefault();
    shell.openExternal(navigationUrl);
  });
});
process.on('uncaughtException', (error) => console.error('UNCAUGHT EXCEPTION:', error));
process.on('unhandledRejection', (reason) => console.error('UNHANDLED REJECTION:', reason));
