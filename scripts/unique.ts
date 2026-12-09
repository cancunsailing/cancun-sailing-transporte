/**
 * Unique desde la terminal.
 *   npm run unique -- probar 2026-12-10       Revisa la conexión y lo que trae la API, sin importar nada.
 *                                              Guarda la respuesta en data/private/ (tiene datos de pasajeros).
 *   npm run unique -- sincronizar 2026-12-10  Importa las reservas del día y arma la previa o deja sugerencias.
 * Requiere UNIQUE_USUARIO, UNIQUE_CLAVE y UNIQUE_EMPRESA (y UNIQUE_MODO, UNIQUE_LOCACIONES opcionales) en .env.
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { ClienteUnique, configDesdeEntorno } from '../src/lib/unique/cliente';
import { aFilaOrden, camposSinUsar } from '../src/lib/unique/mapear';
import { reservasDelDia, sincronizarDesdeUnique } from '../src/lib/unique/sincronizar';
import { pool, q } from '../src/lib/db';

async function probar(fecha: string) {
  const c = new ClienteUnique(configDesdeEntorno());
  const locs = await c.locaciones();
  console.log('Locaciones:', locs.map((l) => `${l.Id} (${l.Locacion})`).join(', '));
  const elegidas = process.env.UNIQUE_LOCACIONES?.split(',').map((s) => s.trim()).filter(Boolean);
  const rs = await reservasDelDia(c, fecha, elegidas);
  const archivo = path.join('data', 'private', `unique_${fecha}.json`);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(archivo, JSON.stringify(rs, null, 1));
  const m = rs.map(aFilaOrden);
  console.log(`Reservas: ${rs.length} (canceladas: ${m.filter((x) => x.cancelada).length}). Respuesta guardada en ${archivo}.`);
  console.log('Campos que el mapeo no usa:', camposSinUsar(rs).join(', ') || 'ninguno');
  const sinHorario = m.filter((x) => !/\(\s*\d{1,2}:\d{2}\s*\)/.test(x.fila.excursion)).length;
  if (sinHorario) console.log(`Atención: ${sinHorario} reservas sin horario del tour reconocido.`);
  console.log('Ejemplo de lo que importaría (sin nombres):');
  for (const x of m.slice(0, 5)) {
    const { cliente, cupon, ...resto } = x.fila;
    console.log(' ', JSON.stringify({ ...resto, cancelada: x.cancelada }));
  }
}

async function main() {
  const [accion, fecha] = process.argv.slice(2);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '')) throw new Error('Uso: npm run unique -- probar|sincronizar AAAA-MM-DD');
  if (accion === 'probar') await probar(fecha);
  else if (accion === 'sincronizar') {
    const [u] = await q<{ id: string }>(`select id from usuarios where rol = 'admin' and activo order by creado_en limit 1`);
    if (!u) throw new Error('No hay un usuario admin activo.');
    console.log(await sincronizarDesdeUnique(fecha, u.id));
  } else throw new Error('Acción desconocida: usa probar o sincronizar.');
  await pool.end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
