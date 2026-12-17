// Prueba en seco: analiza una carpeta y muestra el plan SIN mover nada.
import path from 'path';
import { scanFolder } from '../src/engine/scan';
import { planOffline } from '../src/engine/planner';
import { DEFAULT_OPTIONS } from '../src/engine/types';

async function main() {
  const root = process.argv[2];
  const full = process.argv.includes('--full');
  const tree = await scanFolder(root);
  const plan = planOffline(root, tree, DEFAULT_OPTIONS);
  console.log('PERFIL:', JSON.stringify(plan.profile), 'STATS:', JSON.stringify(plan.stats));
  for (const u of plan.units) {
    console.log(`\n[${u.category}] ${u.kind} "${u.title}" -> ${u.destRel || '(raíz)'}  (${u.detail ?? ''}) ops=${u.ops.length} sin cambio=${u.unchanged}`);
    const show = full ? u.ops : u.ops.slice(0, 4);
    for (const o of show) {
      const from = path.relative(root, o.from);
      const to = o.to ? path.relative(root, o.to) : '(papelera)';
      console.log(`    ${from}\n      => ${to}`);
    }
    if (!full && u.ops.length > 4) console.log(`    ... ${u.ops.length - 4} más`);
  }
  console.log('\nCarpetas vacías a eliminar:', plan.emptyDirs.map((d) => path.relative(root, d)));
}
main();
