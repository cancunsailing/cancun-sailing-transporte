import { describe, expect, it } from 'vitest';
import { PARAMETROS_BASE, type ReservaAlux } from '@/lib/alux/proponer';
import { opcionesPara, type TransporteActual } from '@/lib/alux/acomodar';

const base = (o: Partial<ReservaAlux>): ReservaAlux => ({
  id: 1, hotelId: 1, hotelNombre: 'H', zonaClave: 'CUN_ZH', marinaId: 1, marinaNombre: 'Las Perlas',
  horaTour: '10:00', horaPickup: '08:30', pax: 2, infantes: 0, minutosMarina: 15, ...o,
});
const transporte = (id: number, reservas: ReservaAlux[], o: Partial<TransporteActual> = {}): TransporteActual => ({
  id, numero: id, bloqueado: false, capacidad: null, reservas, ...o,
});
const P = PARAMETROS_BASE;

describe('acomodo de reservas tardías', () => {
  it('prefiere el transporte que ya pasa por ese hotel', () => {
    const nueva = base({ id: 99, hotelId: 2, pax: 2 });
    const ts = [
      transporte(1, [base({ id: 1, hotelId: 1, pax: 4 })]),
      transporte(2, [base({ id: 2, hotelId: 2, pax: 6 })]),
    ];
    const ops = opcionesPara(nueva, ts, P);
    expect(ops[0]).toMatchObject({ transporteId: 2, mismaParada: true, pickups: 1, lugaresLibres: 12 });
    expect(ops[1]).toMatchObject({ transporteId: 1, mismaParada: false, pickups: 2 });
  });

  it('solo ofrece transportes de la misma salida (marina y horario)', () => {
    const nueva = base({ id: 99, hotelId: 2 });
    const ts = [
      transporte(1, [base({ id: 1, horaTour: '12:00' })]),
      transporte(2, [base({ id: 2, marinaId: 2, marinaNombre: 'Punta Norte' })]),
    ];
    expect(opcionesPara(nueva, ts, P)).toEqual([]);
  });

  it('respeta la capacidad de la unidad asignada', () => {
    const nueva = base({ id: 99, hotelId: 1, pax: 4 });
    const lleno = [base({ id: 1, hotelId: 1, pax: 10 })];
    expect(opcionesPara(nueva, [transporte(1, lleno, { capacidad: 13 })], P)).toEqual([]);
    expect(opcionesPara(nueva, [transporte(1, lleno, { capacidad: 15 })], P)[0].lugaresLibres).toBe(1);
  });

  it('no pasa del máximo de pick ups y marca cuando usa la excepción', () => {
    const cuatro = [1, 2, 3, 4].map((h) => base({ id: h, hotelId: h, pax: 2 }));
    const op = opcionesPara(base({ id: 99, hotelId: 5 }), [transporte(1, cuatro)], P)[0];
    expect(op).toMatchObject({ pickups: 5, quintoPickup: true });
    const cinco = [1, 2, 3, 4, 5].map((h) => base({ id: h, hotelId: h, pax: 2 }));
    expect(opcionesPara(base({ id: 99, hotelId: 6 }), [transporte(1, cinco)], P)).toEqual([]);
  });

  it('entre opciones parecidas, primero sin la excepción y luego el más lleno', () => {
    const nueva = base({ id: 99, hotelId: 9 });
    const ts = [
      transporte(1, [1, 2, 3, 4].map((h) => base({ id: h, hotelId: h, pax: 1 }))),
      transporte(2, [base({ id: 10, hotelId: 10, pax: 4 })]),
      transporte(3, [base({ id: 11, hotelId: 11, pax: 12 })]),
    ];
    expect(opcionesPara(nueva, ts, P, 3).map((o) => o.transporteId)).toEqual([3, 2, 1]);
  });

  it('no mete un hotel al que llegaría tarde', () => {
    // Riviera Maya: el transporte ya recoge a las 07:30 en un hotel a 70 min; la nueva es a la misma hora, a 68 min
    const MIN = { ...P, minEntrePickups: { RM_Z2: 10 } };
    const ya = [base({ id: 1, hotelId: 1, zonaClave: 'RM_Z2', minutosMarina: 70, horaPickup: '07:30' })];
    const tarde = base({ id: 99, hotelId: 2, zonaClave: 'RM_Z2', minutosMarina: 68, horaPickup: '07:30' });
    expect(opcionesPara(tarde, [transporte(1, ya)], MIN)).toEqual([]);
    const aTiempo = { ...tarde, horaPickup: '07:40' };
    expect(opcionesPara(aTiempo, [transporte(1, ya)], MIN)[0]).toMatchObject({ transporteId: 1, llegada: '07:40' });
  });
});
