/**
 * Sincronización programada con Unique. La llama el programador del servidor (cron) con
 * Authorization: Bearer <CRON_SECRET>: a las 8 pm para la previa y después cada 15 a 30 minutos.
 * ?fecha=AAAA-MM-DD fuerza un día; si no, se elige por la hora de Cancún.
 */
import { NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { sincronizarDesdeUnique } from '@/lib/unique/sincronizar';
import { fechaASincronizar } from '@/lib/unique/horario';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }
  const pedida = new URL(req.url).searchParams.get('fecha');
  const fecha = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) ? pedida : fechaASincronizar();
  const [u] = await q<{ id: string }>(`select id from usuarios where rol = 'admin' and activo order by creado_en limit 1`);
  if (!u) return NextResponse.json({ error: 'No hay un usuario admin activo.' }, { status: 500 });
  try {
    return NextResponse.json(await sincronizarDesdeUnique(fecha, u.id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Falló la sincronización.' }, { status: 502 });
  }
}
