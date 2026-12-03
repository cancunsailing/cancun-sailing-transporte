import fs from 'node:fs';
import { costoPropuesta } from '../../src/lib/costos-operacion';
import { pool } from '../../src/lib/db';
async function main() {
  const fecha = process.argv[2];
  const c = await costoPropuesta(fecha);
  if (!c) throw new Error('sin operación');
  const out = {
    transportes: c.operacion.transportes.map((t) => ({
      id: t.id, numero: t.numero, marina: t.marina, horaTour: t.horaTour, pax: t.pax, infantes: t.infantes, lugares: t.lugares, alertas: t.alertas,
      paradas: t.paradas.map((p) => ({ hotel: p.hotel, zona: p.zona, hora: p.hora, llegada: p.llegada, pax: p.pax, infantes: p.infantes,
        reservas: p.reservas.map((r) => ({ agencia: r.agencia, rep: r.rep, producto: r.producto, adultos: r.adultos, menores: r.menores, infantes: r.infantes, nota: r.nota })) })),
      notas: t.notas,
      sugerencia: c.sugerencias[t.id] ?? null,
    })),
    servicios: c.servicios,
    unidades: c.asignacion.unidades.map((u) => ({ proveedor: u.tipo.transportista, tipo: u.tipo.tipo, capacidad: u.tipo.capacidad, capacidadMin: u.tipo.capacidadMin, servicios: u.servicios, renta: u.renta, subtotal: u.subtotal, precios: (u as any).precios })),
    sinUnidad: c.asignacion.sinUnidad, divididos: c.asignacion.divididos,
    resumen: c.resumen,
    sinReservaTransporte: c.operacion.reservas.filter((r) => r.estado === 'transporte' && !r.transporteId).length,
  };
  fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
