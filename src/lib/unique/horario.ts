/**
 * Qué día sincronizar según la hora de Cancún: de las 2 pm en adelante se arma la operación de mañana
 * (la previa de las 8 pm y las reservas que sigan llegando en la noche); antes, la de hoy (los cambios de la mañana).
 */
export function fechaASincronizar(ahora = new Date(), corteHora = 14): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(ahora)
      .map((x) => [x.type, x.value]),
  );
  const hoy = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
  if (Number(p.hour) >= corteHora) hoy.setUTCDate(hoy.getUTCDate() + 1);
  return hoy.toISOString().slice(0, 10);
}
