"""Arma una orden de servicio (formato anterior) con las reservas del armado del equipo, para correr a Alux con el mismo insumo."""
import json, sys, html, re
A = json.load(open(sys.argv[1])); out = sys.argv[2]
E = lambda s: html.escape(str(s))
filas = []; excluidas = []; ajustes = []
for g in A['grupos']:
    for x in g['res']:
        pax = x['adultos'] + x['menores']
        if x['hotel'].upper().startswith('LLEVAR A') and pax == 0:
            continue  # separador entre viajes de la misma unidad
        exc = x['excursion']
        if exc == 'Charter':
            excluidas.append((g['nombre'], x['hotel'], pax, 'charter')); continue
        if not exc:
            if 'EXTRAS' in x['agencia'].upper():
                exc = 'Plus Experience ( 10:00 )' if 'PERLAS' in x['comentario'].upper() else exc
                ajustes.append((g['nombre'], x['hotel'], pax, f'extras sin producto → {exc}'))
            else:
                excluidas.append((g['nombre'], x['hotel'], pax, f'sin producto ({x["agencia"] or "sin agencia"})')); continue
        m = re.search(r'\((\s*\d{1,2}:\d{2})\s*\)', exc)
        if m and x['hora'] and x['hora'] >= m.group(1).strip().zfill(5):
            nuevo = re.sub(r'\(\s*\d{1,2}:\d{2}\s*\)', '( 13:00 )', exc)
            ajustes.append((g['nombre'], x['hotel'], pax, f'{exc} con pick up {x["hora"]} → {nuevo}'))
            exc = nuevo
        filas.append(f"<tr><td>{E(x['cliente'])}</td><td>{E(x['cupon'])}</td><td>{E(x['hab'])}</td><td>{E(x['hotel'])}</td><td>EQ-{x['fila']}</td><td>{E(x['hora'])}</td>"
                     f"<td>{x['adultos']}</td><td>{x['menores']}</td><td>{x['infantes']}</td><td>{E(exc)}</td><td>{E(x['rep'])}</td><td>{E(x['agencia'])}</td><td>{E(x['preferencia'])}</td><td></td></tr>")
doc = ('<table><thead><tr><th colspan="7">Cancun Sailing Orden de Servicio: FECHA: <b>Jueves, 03 de Diciembre de 2026</b></th></tr>'
       '<tr><th>Cliente</th><th>Cupón</th><th>Hab</th><th>Hotel</th><th>Reserva</th><th>Hora</th><th>Adts</th><th>Mnrs</th><th>Inf</th><th>Excurción</th><th>Rep</th><th>Agencia</th><th>Preferencia</th><th>Comentario</th></tr></thead><tbody>'
       + ''.join(filas) + '</tbody></table>')
open(out, 'w').write(doc)
print('reservas', len(filas))
print('excluidas', excluidas)
print('ajustes', ajustes)
