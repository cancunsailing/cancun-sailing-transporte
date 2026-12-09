import openpyxl, json, sys, collections, datetime, re
archivo, salida = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(archivo, data_only=True)
ws = wb['OPERACION'] if 'OPERACION' in wb.sheetnames else wb.worksheets[0]  # el armado a veces conserva el nombre de la orden
raros = []
def v(r,c):
    x=ws.cell(r,c).value
    return '' if x is None else x
def num(x, r, col):
    if x in ('', None): return 0
    if isinstance(x, (int, float)): return int(x)
    s=str(x).strip()
    if re.fullmatch(r'\d+(\s*\+\s*\d+)*', s):
        raros.append((r, col, s)); return sum(int(p) for p in s.split('+'))
    raros.append((r, col, s)); return 0
grupos=[]; g=None
for r in range(7, ws.max_row+1):
    a,b,d,e,f = v(r,1),v(r,2),v(r,4),v(r,5),v(r,6)
    if str(a).startswith('REPORTE INCIDENTES'): break
    if a and not d and not e and f=='':
        g={'fila':r,'nombre':str(a).strip(),'chofer':str(b).strip(),'res':[]}; grupos.append(g); continue
    if d or e:
        if isinstance(e, (datetime.time, datetime.datetime)): hora = e.strftime('%H:%M')
        else: hora = str(e).strip()
        g['res'].append({'fila':r,'cliente':str(a).strip(),'cupon':str(b).strip(),'hab':str(v(r,3)).strip(),'hotel':str(d).strip(),'hora':hora,
            'adultos':num(f,r,'F'),'menores':num(v(r,7),r,'G'),'infantes':num(v(r,8),r,'H'),
            'excursion':str(v(r,9)).strip(),'rep':str(v(r,10)).strip(),'agencia':str(v(r,11)).strip(),'preferencia':str(v(r,12)).strip(),'comentario':str(v(r,13)).strip()})
json.dump({'grupos':grupos,'raros':raros}, open(salida,'w'), ensure_ascii=False, indent=0)
res=[x for g in grupos for x in g['res']]
print('transportes', len(grupos), 'reservas', len(res), 'adultos', sum(x['adultos'] for x in res), 'menores', sum(x['menores'] for x in res), 'inf', sum(x['infantes'] for x in res))
print('celdas raras', raros)
