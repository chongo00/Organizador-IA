// Prueba de humo de la app de escritorio real: la abre con una carpeta, organiza, verifica y deshace.
// Uso: node scripts/smoke-test.mjs <carpeta de prueba> <carpeta para capturas>
import { spawn } from 'child_process';
import { promises as fsp } from 'fs';
import path from 'path';

const [folder, shots] = process.argv.slice(2);
const port = 9333;
const dataDir = path.join(shots, 'datos-app');
await fsp.rm(dataDir, { recursive: true, force: true });
await fsp.mkdir(shots, { recursive: true });
// En la prueba no se envía nada a la papelera de reciclaje real
await fsp.mkdir(dataDir, { recursive: true });
await fsp.writeFile(path.join(dataDir, 'ajustes.json'), JSON.stringify({ options: { trashJunk: false } }));

// APP_EXE: probar el ejecutable ya empaquetado en lugar del código fuente
const exe = process.env.APP_EXE;
const electronPath = exe || (await import('electron')).default;
const args = exe ? [`--remote-debugging-port=${port}`, folder] : ['.', `--remote-debugging-port=${port}`, folder];
const child = spawn(electronPath, args, {
  env: { ...process.env, ORGANIZADOR_DATA: dataDir },
  stdio: 'ignore',
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) {
  await sleep(500);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    target = list.find((t) => t.type === 'page');
  } catch {}
}
if (!target) throw new Error('La app no arrancó');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const cdp = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id;
    pending.set(n, resolve);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evalJs = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => {
  const r = await cdp('Page.captureScreenshot', { format: 'png' });
  await fsp.writeFile(path.join(shots, name), Buffer.from(r.result.data, 'base64'));
};
const waitFor = async (expr, ms = 60000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await evalJs(expr)) return true;
    await sleep(300);
  }
  throw new Error(`Tiempo agotado esperando: ${expr}`);
};

async function listFiles(dir) {
  const out = [];
  async function walk(d) {
    for (const e of await fsp.readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else out.push(path.relative(folder, p));
    }
  }
  await walk(dir);
  return out.sort();
}

const before = await listFiles(folder);
let ok = true;
const check = (c, msg) => {
  console.log(`${c ? 'OK   ' : 'FALLA'} ${msg}`);
  if (!c) ok = false;
};

try {
  check(await evalJs('typeof window.api === "object" && !window.api.mock'), 'la ventana tiene acceso al puente real (no a los datos de ejemplo)');
  await waitFor('!!document.querySelector(".plan-foot .btn.primary")');
  check(true, 'al abrir con una carpeta se analizó sola');
  await shot('1-plan.png');
  const summary = await evalJs('document.querySelector(".plan-summary").innerText');
  console.log('   resumen:', summary);

  await evalJs('document.querySelector(".plan-foot .btn.primary").click()');
  await waitFor('!!document.querySelector(".result")', 120000);
  await shot('2-resultado.png');
  console.log('   resultado:', await evalJs('document.querySelector(".result .summary").innerText'));
  const top = (await fsp.readdir(folder)).sort();
  console.log('   raíz:', top.join(' | '));
  check(top.every((n) => ['Películas', 'Series', 'Anime', 'Documentales', 'Videos', 'Duplicados'].includes(n)), 'en la raíz solo quedan carpetas de categoría');

  const hist = await evalJs('window.api.history()');
  check(hist.length === 1 && !hist[0].undone, `el historial guarda la operación (${hist[0]?.summary})`);

  await evalJs('[...document.querySelectorAll(".result-actions .btn")].find(b => b.textContent.includes("Deshacer")).click()');
  await waitFor('!!document.querySelector(".drop")', 120000);
  await shot('3-deshecho.png');
  const after = await listFiles(folder);
  const missing = before.filter((f) => !after.includes(f));
  const extra = after.filter((f) => !before.includes(f));
  check(missing.length === 0 && extra.length === 0, `al deshacer todo vuelve a su sitio (${missing.length + extra.length} diferencias)`);
} catch (e) {
  ok = false;
  console.log('FALLA', e.message);
  await shot('error.png').catch(() => {});
} finally {
  ws.close();
  child.kill();
}
console.log(ok ? '\nApp de escritorio: todo correcto' : '\nHubo fallos');
process.exit(ok ? 0 : 1);
