import { reclasificarOperacion } from '../../src/lib/orden/importar';
import { generarPropuesta } from '../../src/lib/alux/generar';
import { pool, q } from '../../src/lib/db';
async function main() {
  const id = Number(process.argv[2]);
  await reclasificarOperacion(id);
  const [u] = await q<{ id: string }>(`select id from usuarios where rol = 'admin' and activo order by creado_en limit 1`);
  console.log(await generarPropuesta(id, u.id));
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
