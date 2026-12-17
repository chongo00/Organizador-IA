// Dibuja el icono de la app (lomos ordenados sobre ámbar) y lo guarda como build-resources/icon.png
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="15" fill="#f0b03f"/>
  <rect x="14" y="15" width="7" height="34" rx="2.5" fill="#2a1d04"/>
  <rect x="25" y="21" width="7" height="28" rx="2.5" fill="#2a1d04" opacity="0.85"/>
  <rect x="36" y="27" width="7" height="22" rx="2.5" fill="#2a1d04" opacity="0.7"/>
  <rect x="47" y="33" width="5" height="16" rx="2" fill="#2a1d04" opacity="0.55"/>
</svg>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await win.loadURL(`data:text/html,${encodeURIComponent(`<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`)}`);
  await new Promise((r) => setTimeout(r, 400));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = path.join(__dirname, '..', 'build-resources', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, img.resize({ width: 512, height: 512, quality: 'best' }).toPNG());
  console.log('icono:', out, img.getSize());
  app.quit();
});
