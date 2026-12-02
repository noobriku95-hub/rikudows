// Pont sécurisé entre l'interface Rikudows et le système (disque, programmes, shell).
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = ipcRenderer.sendSync('root');
const HOME = ipcRenderer.sendSync('home');
const HIDDEN = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);

// Chemin virtuel "/Documents/x" -> chemin réel, toujours confiné au dossier Rikudows.
function R(p) {
  const r = path.resolve(ROOT, '.' + path.posix.normalize('/' + String(p)));
  if (r !== ROOT && !r.startsWith(ROOT + path.sep)) throw new Error('Chemin hors de Rikudows');
  return r;
}
const statOf = (s) => ({ dir: s.isDirectory(), size: s.size, mtime: s.mtimeMs });

const fsApi = {
  root: ROOT,
  real: (p) => R(p),
  url: (p) => pathToFileURL(R(p)).href,
  exists: (p) => fs.existsSync(R(p)),
  stat: (p) => { try { return statOf(fs.statSync(R(p))); } catch (e) { return null; } },
  list: (p) => {
    const dir = R(p), out = [];
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return out; }
    for (const name of names) {
      if (name.startsWith('.') || HIDDEN.has(name.toLowerCase())) continue;
      try { out.push({ name, ...statOf(fs.statSync(path.join(dir, name))) }); } catch (e) { /* fichier verrouillé */ }
    }
    return out;
  },
  readText: (p) => fs.readFileSync(R(p), 'utf8'),
  readBuf: (p, max) => {
    if (!max) return new Uint8Array(fs.readFileSync(R(p)));
    const fd = fs.openSync(R(p), 'r'), b = Buffer.alloc(max);
    try { return new Uint8Array(b.subarray(0, fs.readSync(fd, b, 0, max, 0))); } finally { fs.closeSync(fd); }
  },
  writeText: (p, s) => fs.writeFileSync(R(p), s, 'utf8'),
  writeBuf: (p, u8) => fs.writeFileSync(R(p), Buffer.from(u8)),
  copyIn: (real, p) => fs.copyFileSync(real, R(p)),
  mkdir: (p) => { fs.mkdirSync(R(p), { recursive: true }); },
  rm: (p) => { if (R(p) === ROOT) throw new Error('Refusé'); fs.rmSync(R(p), { recursive: true, force: true }); },
  rename: (a, b) => fs.renameSync(R(a), R(b)),
  cp: (a, b) => fs.cpSync(R(a), R(b), { recursive: true, errorOnExist: true, force: false }),
  du: (p) => {
    let total = 0, count = 0;
    const walk = (d) => {
      let names = [];
      try { names = fs.readdirSync(d); } catch (e) { return; }
      for (const n of names) {
        if (++count > 20000) return; // shortcut: taille approximative au-delà de 20 000 éléments
        try { const s = fs.statSync(path.join(d, n)); s.isDirectory() ? walk(path.join(d, n)) : (total += s.size); } catch (e) { /* ignoré */ }
      }
    };
    walk(R(p));
    return total;
  },
  watch: (cb) => { try { fs.watch(ROOT, { recursive: true }, () => cb()); } catch (e) { /* surveillance indisponible */ } },
};

// Lance une commande du système (cmd sous Windows) dans un dossier Rikudows, sortie en direct.
function exec(cmd, cwd, on) {
  const win = process.platform === 'win32';
  let p;
  try {
    p = spawn(win ? 'chcp 65001>nul & ' + cmd : cmd, { shell: true, cwd: R(cwd), windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' } });
  } catch (e) { on('e', e.message); on('x', -1); return { write() {}, kill() {} }; }
  p.stdout.on('data', (d) => on('o', d.toString('utf8')));
  p.stderr.on('data', (d) => on('e', d.toString('utf8')));
  p.on('error', (e) => on('e', e.message));
  p.on('close', (code) => on('x', code));
  return {
    write: (s) => { try { p.stdin.write(s); } catch (e) { /* processus terminé */ } },
    kill: () => { if (win) execFile('taskkill', ['/pid', String(p.pid), '/T', '/F']); else p.kill('SIGINT'); },
  };
}

const listen = (ch, cb) => ipcRenderer.on(ch, (e, d) => cb(d));

contextBridge.exposeInMainWorld('riku', {
  fs: fsApi,
  home: HOME,
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome },
  pathOf: (f) => { try { return webUtils.getPathForFile(f); } catch (e) { return ''; } },
  open: (p) => ipcRenderer.invoke('open', R(p)),
  reveal: (p) => ipcRenderer.send('reveal', R(p)),
  external: (u) => ipcRenderer.send('external', u),
  quit: () => ipcRenderer.send('quit'),
  power: (a) => ipcRenderer.send('power', a),
  runExe: (p) => ipcRenderer.invoke('runexe', R(p)),
  os: new URLSearchParams(location.search).get('os') === '1',
  live: fs.existsSync('/run/live/medium'),
  full: (v) => ipcRenderer.invoke('full', v),
  exec,
  permReply: (id, ok) => ipcRenderer.send('perm:reply', { id, ok }),
  on: (ch, cb) => { if (['web:newtab', 'web:key', 'dl', 'perm'].includes(ch)) listen(ch, cb); },
});
