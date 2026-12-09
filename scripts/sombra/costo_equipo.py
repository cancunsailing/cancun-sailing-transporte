import json, re, sys, unicodedata, collections
S = sys.argv[1]
A = json.load(open(f'{S}/armado_equipo.json'))['grupos']
C = json.load(open(f'{S}/catalogo.json'))
def norm(s): return re.sub(r'[^A-Z0-9]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().upper())
PROV = [('BLUE LINE', 'Blue Line'), ('MORMEX', 'Mormex'), ('COUFLO', 'Couflo'), ('TUTTO', 'Tutto il Mondo'), ('JG RENT', 'JG Rent'),
        ('LETS RENTA', 'Lets Rent'), ('LETS RENT', 'Lets Rent'), ('LETS ROAD', 'Lets Rent'), ('ARENAS', 'Arenas Transfer'), ('LINK SHUTTLE', 'Link Shuttle (MADI)'),
        ('OREX', 'Orex'), ('BONY', 'Bony')]
def proveedor(n):
    for k, v in PROV:
        if n.upper().startswith(k): return v
    return None
def base(n):
    b = re.sub(r'\s+EXTRA$', '', n.strip(), flags=re.I)
    return re.sub(r'(\d+)\.\d+$', r'\1', b)
nombres = collections.Counter(g['nombre'] for g in A)
viajes = []
for gi, g in enumerate(A):
    unidad = base(g['nombre'])
    if nombres[g['nombre']] > 1: unidad += f" ({g['chofer']})"  # mismo nombre con otro chofer a la misma hora: otra unidad
    actual = []
    def cerrar():
        if actual: viajes.append({'grupo': g['nombre'], 'chofer': g['chofer'], 'unidad': unidad, 'prov': proveedor(g['nombre']), 'filas': list(actual)})
    for x in g['res']:
        if x['hotel'].upper().startswith('LLEVAR A') and x['adultos'] + x['menores'] == 0:
            cerrar(); actual = []; continue
        actual.append(x)
    cerrar()
def zona_de(x):
    hid = C['reservas'].get(f"EQ-{x['fila']}") or C['alias'].get(norm(x['hotel']))
    return (C['hotel'][str(hid)]['cobro'] if hid else None), hid
for v in viajes:
    pax = sum(x['adultos'] + x['menores'] for x in v['filas']); inf = sum(x['infantes'] for x in v['filas'])
    v['pax'], v['inf'], v['lugares'] = pax, inf, pax + max(0, inf - 2)
    zs = [zona_de(x) for x in v['filas']]
    v['zonas'] = [z for z, _ in zs]; v['hoteles'] = len({(h or x['hotel']) for (z, h), x in zip(zs, v['filas'])})
    v['charter'] = all(x['excursion'] == 'Charter' for x in v['filas'])
    v['marinas'] = sorted({('LP' if 'PERLAS' in x['comentario'].upper() else 'PN' if 'PUNTA' in x['comentario'].upper() else '?') for x in v['filas'] if x['comentario']})
    hs = [re.search(r'\((\s*\d{1,2}:\d{2})', x['excursion']) for x in v['filas']]
    v['tours'] = sorted({h.group(1).strip().zfill(5) for h in hs if h})
# Unidades: tipo más chico del proveedor donde cabe su viaje más lleno
flota = collections.defaultdict(list)
for f in C['flota']: flota[f['prov']].append(f)
unidades = collections.OrderedDict()
for v in viajes:
    if v['charter']: continue
    unidades.setdefault(v['unidad'], []).append(v)
res = []
for u, vs in unidades.items():
    prov = vs[0]['prov']; tipos = sorted(flota.get(prov, []), key=lambda f: f['cap'])
    maxl = max(v['lugares'] for v in vs)
    t = next((f for f in tipos if f['cap'] >= maxl), tipos[-1] if tipos else None)
    notas = []
    if t and t['cap'] < maxl: notas.append(f"{maxl} lugares no caben en {t['tipo']} {t['cap']}")
    precios = []
    for v in vs:
        zc = [z for z in v['zonas'] if z] or [None]  # paradas fuera del catálogo (staff, puntos sueltos) no cambian la zona de cobro
        ps = [t['precios'].get(z) if (t and t['precios'] and z) else None for z in zc]
        if any(p is None for p in ps): notas.append(f"sin precio para {sorted({str(z) for z, p in zip(zc, ps) if p is None})}"); precios.append(None)
        else: precios.append(max(ps))
    conocidos = [p for p in precios if p is not None]
    if t and t['renta'] and len(vs) >= 2: sub, cobro = float(t['renta']), 'renta'
    else: sub, cobro = sum(p if (t and t['rt']) else 2 * p for p in conocidos), 'servicio'
    res.append({'unidad': u, 'prov': prov, 'tipo': f"{t['tipo']} {t['cap']}" if t else '?', 'viajes': [v['grupo'] for v in vs], 'n': len(vs), 'maxl': maxl, 'cobro': cobro, 'subtotal': sub, 'notas': notas})
json.dump({'viajes': viajes, 'unidades': res}, open(f'{S}/equipo_costo.json', 'w'), ensure_ascii=False, indent=0)
tot = sum(r['subtotal'] for r in res)
tv = [v for v in viajes if not v['charter']]
print('viajes', len(viajes), 'sin charters', len(tv), 'unidades', len(res), 'subtotal', tot, 'total', round(tot * 1.16, 2))
pp = collections.defaultdict(lambda: [0, 0, 0, 0.0])
for r in res:
    p = pp[r['prov']]; p[0] += 1; p[1] += r['n']; p[2] += r['cobro'] == 'renta'; p[3] += r['subtotal']
for k, p in sorted(pp.items(), key=lambda x: -x[1][3]): print(f'  {k:22} unidades {p[0]:2} viajes {p[1]:2} rentas {p[2]} subtotal {p[3]:,.2f}')
for r in res:
    if r['notas']: print('NOTA', r['unidad'], r['tipo'], r['maxl'], r['notas'])
print('pax viajes', sum(v['pax'] for v in tv), 'mixtos', [(v['grupo'], v['marinas'], v['tours']) for v in tv if len(v['marinas']) > 1 or len(v['tours']) > 1])
