// Rikudows — processus principal (fenêtre, navigateur, téléchargements, permissions)
const { app, BrowserWindow, ipcMain, shell, session, Menu, clipboard, screen } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = path.join(app.getPath('home'), 'Rikudows');
const HOME = pathToFileURL(path.join(__dirname, 'app', 'rikufind.html')).href;
const DIRS = ['Bureau', 'Documents', 'Images', 'Musique', 'Vidéos', 'Téléchargements', 'Corbeille'];
const PERMS_ASK = new Set(['media', 'geolocation', 'notifications', 'midi', 'display-capture']);
const PERMS_OK = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'window-management']);
// RIKU_OS=1 : Rikudows est le bureau de la machine (ISO Linux), pas une app dans Windows.
const OS = process.platform === 'linux' && process.env.RIKU_OS === '1';
let win = null;
// Machines virtuelles et certains PC : le GPU donne une fenêtre noire, on dessine sans lui.
if (OS) app.disableHardwareAcceleration();
let permId = 0;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });

const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data);
function uniquePath(dir, name) {
  let p = path.join(dir, name), i = 2;
  const { name: b, ext } = path.parse(name);
  while (fs.existsSync(p)) p = path.join(dir, `${b} (${i++})${ext}`);
  return p;
}

ipcMain.on('root', e => { e.returnValue = ROOT; });
ipcMain.on('home', e => { e.returnValue = HOME; });
ipcMain.handle('open', (e, p) => shell.openPath(p));
ipcMain.on('reveal', (e, p) => shell.showItemInFolder(p));
ipcMain.on('external', (e, u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); });
ipcMain.on('quit', () => app.quit());
ipcMain.on('power', (e, a) => {
  if (!OS) return app.quit();
  const c = a === 'restart' ? 'reboot' : 'poweroff';
  spawn('sh', ['-c', `systemctl ${c} || sudo -n systemctl ${c}`], { detached: true, stdio: 'ignore' }).unref();
});
// .exe / .msi / .bat / .lnk : Windows les lance lui-même, ailleurs c'est Wine.
ipcMain.handle('runexe', (e, p) => {
  if (process.platform === 'win32') return shell.openPath(p);
  if (!['/usr/bin/wine', '/usr/local/bin/wine'].some(fs.existsSync)) return 'Wine n’est pas installé';
  spawn('wine', ['start', '/unix', p], { detached: true, stdio: 'ignore', cwd: path.dirname(p), env: { ...process.env, WINEDEBUG: '-all' } }).unref();
  return '';
});
ipcMain.handle('full', (e, v) => { if (typeof v === 'boolean') win.setFullScreen(v); return win.isFullScreen(); });

app.whenReady().then(() => {
  for (const d of DIRS) fs.mkdirSync(path.join(ROOT, d), { recursive: true });
  Menu.setApplicationMenu(null);

  const ses = session.fromPartition('persist:rikuweb');
  // Sans le jeton "Electron", les sites (Google, YouTube…) traitent RikuWeb comme Chrome.
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|rikudows)\/\S+/gi, ''));
  ses.on('will-download', (e, item) => {
    const p = uniquePath(path.join(ROOT, 'Téléchargements'), item.getFilename() || 'fichier');
    item.setSavePath(p);
    const name = path.basename(p);
    send('dl', { state: 'start', name });
    item.once('done', (ev, state) => send('dl', { state, name }));
  });
  ses.setPermissionRequestHandler((wc, perm, cb, details) => {
    if (PERMS_OK.has(perm)) return cb(true);
    if (!PERMS_ASK.has(perm)) return cb(false);
    const id = ++permId;
    let origin = '';
    try { origin = new URL(details.requestingUrl || wc.getURL()).host; } catch (err) { origin = 'Ce site'; }
    ipcMain.once('perm:' + id, (ev, ok) => cb(!!ok));
    send('perm', { id, origin, perm });
  });

  const desk = OS ? { type: 'desktop', frame: false, ...screen.getPrimaryDisplay().bounds } : { width: 1400, height: 860, fullscreen: true };
  win = new BrowserWindow({
    ...desk, backgroundColor: '#070b16', title: 'Rikudows',
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, webviewTag: true, spellcheck: false },
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'), { query: { os: OS ? '1' : '0' } });
  if (OS) screen.on('display-metrics-changed', () => win.setBounds(screen.getPrimaryDisplay().bounds));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) send('web:newtab', url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11' && !OS) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (i.key === 'F12' && i.shift) win.webContents.toggleDevTools();
  });
  // Les pages web n'ont jamais accès à Node ni au disque.
  win.webContents.on('will-attach-webview', (e, wp, params) => {
    delete wp.preload;
    wp.nodeIntegration = false; wp.contextIsolation = true; wp.sandbox = true;
    params.partition = 'persist:rikuweb';
    if (!/^(https?:|file:|about:|data:)/i.test(params.src || 'about:blank')) e.preventDefault();
  });
  if (process.env.RIKU_TEST) win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.executeJavaScript(fs.readFileSync(process.env.RIKU_TEST, 'utf8')).catch(err => console.error(err)), 2500));
  if (process.env.RIKU_SHOT) setTimeout(async () => { // test automatisé : capture d'écran puis quitte
    fs.writeFileSync(process.env.RIKU_SHOT, (await win.webContents.capturePage()).toPNG()); app.quit();
  }, +process.env.RIKU_DELAY || 6000);
});

app.on('web-contents-created', (e, wc) => {
  if (wc.getType() !== 'webview') return;
  wc.setWindowOpenHandler(({ url }) => { send('web:newtab', url); return { action: 'deny' }; });
  wc.on('before-input-event', (ev, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase();
    if (k === 'f11') { ev.preventDefault(); return OS || win.setFullScreen(!win.isFullScreen()); }
    if ((i.control && ['t', 'w', 'l'].includes(k)) || k === 'f5') { ev.preventDefault(); send('web:key', { k }); }
    if (i.alt && k === 'arrowleft' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (i.alt && k === 'arrowright' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    if (i.control && (k === '+' || k === '=')) wc.setZoomLevel(wc.getZoomLevel() + 0.5);
    if (i.control && k === '-') wc.setZoomLevel(wc.getZoomLevel() - 0.5);
    if (i.control && k === '0') wc.setZoomLevel(0);
  });
  wc.on('context-menu', (ev, p) => {
    const h = wc.navigationHistory, m = [];
    if (p.linkURL) m.push({ label: 'Ouvrir le lien dans un nouvel onglet', click: () => send('web:newtab', p.linkURL) },
      { label: 'Copier l’adresse du lien', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
    if (p.mediaType === 'image' && p.srcURL) m.push({ label: 'Enregistrer l’image', click: () => wc.downloadURL(p.srcURL) },
      { label: 'Copier l’image', click: () => wc.copyImageAt(p.x, p.y) }, { type: 'separator' });
    if (p.selectionText) m.push({ label: 'Copier', role: 'copy' },
      { label: `Rechercher « ${p.selectionText.slice(0, 30)} »`, click: () => send('web:newtab', HOME + '?q=' + encodeURIComponent(p.selectionText)) }, { type: 'separator' });
    if (p.isEditable) m.push({ label: 'Couper', role: 'cut' }, { label: 'Copier', role: 'copy' }, { label: 'Coller', role: 'paste' }, { label: 'Tout sélectionner', role: 'selectAll' }, { type: 'separator' });
    m.push({ label: 'Précédent', enabled: h.canGoBack(), click: () => h.goBack() },
      { label: 'Suivant', enabled: h.canGoForward(), click: () => h.goForward() },
      { label: 'Actualiser', click: () => wc.reload() },
      { label: 'Enregistrer la page', click: () => wc.downloadURL(wc.getURL()) },
      { type: 'separator' }, { label: 'Inspecter', click: () => wc.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(m).popup({ window: win });
  });
});

ipcMain.on('perm:reply', (e, { id, ok }) => ipcMain.emit('perm:' + id, e, ok));
app.on('window-all-closed', () => app.quit());
