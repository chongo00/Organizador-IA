// Convierte build-resources/icon.svg (el logo) en build-resources/icon.png de 512 px para el instalador y la ventana
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'build-resources');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await win.loadURL(`data:text/html,${encodeURIComponent(`<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`)}`);
  await new Promise((r) => setTimeout(r, 400));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = path.join(dir, 'icon.png');
  fs.writeFileSync(out, img.resize({ width: 512, height: 512, quality: 'best' }).toPNG());
  console.log('icono:', out, img.getSize());
  app.quit();
});
