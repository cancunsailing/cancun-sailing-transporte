import json, sys, collections, itertools, re, unicodedata
S = sys.argv[1]
E = json.load(open(f'{S}/equipo_costo.json')); A = json.load(open(f'{S}/propuesta_completa.json')); A3 = json.load(open(f'{S}/propuesta_completa_3idas.json'))
AS = json.load(open(f'{S}/asig_alux.json')); C = json.load(open(f'{S}/catalogo.json')); T = json.load(open(f'{S}/tiempos.json'))
def norm(s): return re.sub(r'[^A-Z0-9]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper())
def amin(h):
    m = re.match(r'(\d{1,2}):(\d{2})', h or ''); return int(m.group(1)) * 60 + int(m.group(2)) if m else None
IVA = 0.16
# Viajes del equipo cuyo producto en el armado no coincide con la hora a la que salieron (se pasan como argumento: GRUPO=HH:MM)
RETOUR = dict(a.split('=') for a in sys.argv[2:])
tv = [v for v in E['viajes'] if not v['charter']]
def salida(v):
    m = '+'.join(v['marinas']) if v['marinas'] else '?'
    t = RETOUR.get(v['grupo']) or (v['tours'][0] if v['tours'] else '?')
    return m, t
ge = collections.defaultdict(list)
for v in tv: ge[salida(v)].append(v)
ga = collections.defaultdict(list)
for t in A['transportes']: ga[('LP' if t['marina'] == 'Las Perlas' else 'PN', t['horaTour'])].append(t)
orden = [('PN', '08:30'), ('LP', '10:00'), ('PN', '10:00'), ('LP+PN', '10:00'), ('PN', '11:30'), ('PN', '12:00'), ('LP', '13:00'), ('PN', '14:30')]
salidas = []
for k in orden:
    e, a = ge.get(k, []), ga.get(k, [])
    salidas.append({'marina': k[0], 'hora': k[1], 'eq': len(e), 'alux': len(a), 'eq_pax': sum(v['pax'] for v in e), 'alux_pax': sum(t['pax'] for t in a)})
# Costo por proveedor
def por_prov_eq():
    d = collections.OrderedDict()
    for u in E['unidades']:
        p = d.setdefault(u['prov'], {'unidades': 0, 'viajes': 0, 'rentas': 0, 'subtotal': 0.0})
        p['unidades'] += 1; p['viajes'] += u['n']; p['rentas'] += u['cobro'] == 'renta'; p['subtotal'] += u['subtotal']
    return d
pe = por_prov_eq()
pa = {p['proveedor']: {'unidades': p['unidades'], 'viajes': p['servicios'], 'rentas': p['rentas'], 'subtotal': p['subtotal']} for p in A['resumen']['porProveedor']}
provs = sorted(set(pe) | set(pa), key=lambda p: -(pe.get(p, {}).get('subtotal', 0) + pa.get(p, {}).get('subtotal', 0)))
proveedores = [{'prov': p, 'eq': pe.get(p), 'alux': pa.get(p)} for p in provs]
sub_eq = round(sum(u['subtotal'] for u in E['unidades']), 2)
r = A['resumen']; r3 = A3['resumen']
pax = sum(t['pax'] for t in A['transportes'])
tot_eq = round(sub_eq * (1 + IVA), 2)
# Coincidencia
alux_trips = collections.defaultdict(set)
for k, v in AS.items(): alux_trips[v].add(k)
num_alux = {t['numero']: t for t in A['transportes']}
tot_pax = igual = 0; exactos = []; pares = ok = 0; nviajes = 0
for v in tv:
    rs = [(f"EQ-{x['fila']}", x['adultos'] + x['menores']) for x in v['filas'] if f"EQ-{x['fila']}" in AS]
    if not rs: continue
    nviajes += 1
    c = collections.Counter()
    for k, p in rs: c[AS[k]] += p
    s = sum(p for _, p in rs); tot_pax += s; igual += max(c.values())
    if len(c) == 1 and alux_trips[AS[rs[0][0]]] == {k for k, _ in rs}:
        t = num_alux[AS[rs[0][0]]]
        exactos.append({'eq': v['grupo'], 'alux': t['numero'], 'pax': t['pax'], 'paradas': ' → '.join(p['hotel'] for p in t['paradas']), 'salida': f"{t['marina']} {t['horaTour']}"})
    for (a, _), (b, _) in itertools.combinations(rs, 2): pares += 1; ok += AS[a] == AS[b]
# Viajes del equipo fuera de las reglas de Alux
fuera = collections.OrderedDict()
for v in tv:
    marina = 1 if v['marinas'] == ['LP'] else 2 if v['marinas'] == ['PN'] else None
    ps = []
    for x in v['filas']:
        hid = C['reservas'].get(f"EQ-{x['fila']}") or C['alias'].get(norm(x['hotel']))
        k = hid or x['hotel']
        if any(p['k'] == k for p in ps): continue
        ps.append({'k': k, 'hid': hid, 'hora': amin(x['hora'])})
    motivos = []
    if len(ps) > 5: motivos.append(f'{len(ps)} pick ups')
    if len(v['marinas']) > 1: motivos.append('Las Perlas y Punta Norte en el mismo viaje')
    if marina:
        prev = dmp = None; peor = 0
        for p in ps:
            if p['hora'] is None: continue
            dm = T['dm'].get(f"{p['hid']}-{marina}") if p['hid'] else None
            z = T['zonahotel'].get(str(p['hid'])) if p['hid'] else None
            mz = (T['minzona'].get(z) or 0) if z else 0
            man = round(abs(dmp - dm)) if (dm is not None and dmp is not None) else 0
            lleg = p['hora'] if prev is None else max(p['hora'] - 5, prev + max(mz, man))
            peor = max(peor, lleg - p['hora']); prev = lleg; dmp = dm if dm is not None else dmp
        if peor > 5: motivos.append(f'llega {peor} min después de la hora del cupón')
    if motivos:
        repetido = sum(1 for w in tv if w['grupo'] == v['grupo'] and w['unidad'] != v['unidad'])
        key = f"{v['grupo']} ({v['chofer']})" if repetido else v['grupo']
        fuera[key] = motivos
tres = [u['unidad'] for u in E['unidades'] if u['n'] >= 3]
out = {
    'pax': pax, 'reservas_alux': len(AS), 'salidas': salidas, 'proveedores': proveedores,
    'eq': {'viajes': len(tv), 'unidades': len(E['unidades']), 'subtotal': sub_eq, 'iva': round(sub_eq * IVA, 2), 'total': tot_eq},
    'alux': {'viajes': len(A['transportes']), 'unidades': r['unidades'], 'subtotal': r['subtotal'], 'iva': r['iva'], 'total': r['total']},
    'alux3': {'unidades': r3['unidades'], 'subtotal': r3['subtotal'], 'iva': r3['iva'], 'total': r3['total']},
    'coincidencia': {'pax_igual': igual, 'pax': tot_pax, 'pares_ok': ok, 'pares': pares, 'exactos': exactos, 'viajes': nviajes},
    'fuera': fuera, 'tres_idas': tres,
}
json.dump(out, open(f'{S}/comparacion.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps({k: out[k] for k in ('eq', 'alux', 'alux3')}, ensure_ascii=False))
print('ahorro', round(1 - out['alux']['total'] / out['eq']['total'], 4), 'por pax', round(out['eq']['total'] / pax, 2), round(out['alux']['total'] / pax, 2))
print('fuera de reglas', len(fuera), dict(fuera))
print('tres idas', tres)
print('exactos', [(x['eq'], x['alux']) for x in exactos])
