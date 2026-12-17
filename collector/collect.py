# Coletor do "Monitor de Eventos Climáticos · Niterói" (visão de Defesa Civil).
# Roda a cada 15 minutos no GitHub Actions e grava site/data.json.
# Fontes de Niterói: serviços públicos ArcGIS da Prefeitura (SIGeo / SVIDA da SMDCG, Waze).
# Vizinhos (São Gonçalo, Maricá, Itaboraí, Rio): lidos do data.json do monitor estadual
# (CEMADEN, Alerta Rio, INMET, sirenes estaduais, INPE, quartéis do CBMERJ), sem duplicar a coleta.
# Se uma fonte falhar, o painel mantém o último dado bom e mostra a falha.
import json, os, re, sys, math, time, datetime as dt, unicodedata
from zoneinfo import ZoneInfo
from urllib.parse import quote
import requests

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'site', 'data.json'); STATIC = os.path.join(HERE, 'static')
TZ = ZoneInfo('America/Sao_Paulo')
NOW = dt.datetime.now(TZ).replace(tzinfo=None, second=0, microsecond=0)
LIVE_URL = os.environ.get('LIVE_URL', '')
STATE_URL = os.environ.get('STATE_URL', 'https://datrf.github.io/monitor-eventos-climaticos-rj/data.json')
AG = 'https://services8.arcgis.com/TpaOLI1HCh5AcRQB/arcgis/rest/services/'
S = requests.Session(); S.headers.update({'User-Agent': 'Mozilla/5.0 (monitor-niteroi; monitoramento publico de chuvas)'})
STATUS = {}
VIZ = ['São Gonçalo', 'Maricá', 'Itaboraí', 'Rio de Janeiro']
AREA = ['Niterói'] + VIZ

def log(*a): print(*a, flush=True)
def hhmm(t): return t.strftime('%Hh%M')
def num(x):
    try: return float(x)
    except Exception: return None
def nrm(s): return unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().strip()
def get(url, **kw):
    last = None
    for k in range(3):
        try:
            r = S.get(url, timeout=45, **kw); r.raise_for_status(); return r
        except Exception as e: last = e; time.sleep(3)
    raise last
def source(name):
    def deco(fn):
        def run(d):
            try:
                msg = fn(d); STATUS[name] = 'ok' + (f' ({msg})' if msg else ''); log('OK  ', name, msg or '')
            except Exception as e:
                STATUS[name] = 'falhou: ' + str(e)[:140]; log('FAIL', name, repr(e)[:400])
        return run
    return deco

# ------------------------------------------------------------------ ArcGIS
def svc(name): return AG + quote(name) + '/FeatureServer'
def layer_id(service, prefer=None):
    j = get(svc(service) + '?f=json').json()
    L = (j.get('layers') or []) + (j.get('tables') or [])
    if prefer is not None and any(l['id'] == prefer for l in L): return prefer
    if not L: raise RuntimeError('serviço sem camadas')
    return L[0]['id']
def query(service, lid, where='1=1', geo=True, fields='*', order=None):
    """Lê todas as feições (paginando) em GeoJSON WGS84."""
    out, off = [], 0
    while True:
        url = (f"{svc(service)}/{lid}/query?where={quote(where)}&outFields={fields}&returnGeometry={'true' if geo else 'false'}"
               f"&outSR=4326&f=geojson&resultOffset={off}&resultRecordCount=1000" + (f'&orderByFields={quote(order)}' if order else ''))
        j = get(url).json()
        if 'error' in j: raise RuntimeError(str(j['error'])[:120])
        F = j.get('features') or []; out += F
        if len(F) < 1000 or not (j.get('properties') or {}).get('exceededTransferLimit', len(F) == 1000): break
        off += 1000
        if off > 20000: break
    return out
def xy(f):
    g = f.get('geometry') or {}
    if g.get('type') == 'Point': return round(g['coordinates'][1], 6), round(g['coordinates'][0], 6)
    p = f.get('properties') or {}
    la, lo = num(p.get('fl_lat') or p.get('db_lat')), num(p.get('fl_lon') or p.get('db_long'))
    return (la, lo) if la and lo else (None, None)
def pick(p, *keys):
    """Primeiro campo cujo nome contém uma das chaves (sem acento, maiúsculas)."""
    for k in keys:
        for n, v in p.items():
            if k in nrm(n) and v not in (None, '', ' '): return v
    return None
def parse_br(s):
    try: return dt.datetime.strptime(str(s)[:16], '%d/%m/%Y %H:%M')
    except Exception: return None
def ms(v):
    try: return dt.datetime.fromtimestamp(int(v) / 1000, TZ).replace(tzinfo=None)
    except Exception: return None

def load_prev():
    """Último data.json publicado deste painel (base para manter o último dado bom)."""
    if LIVE_URL:
        try:
            d = get(LIVE_URL + '?t=' + str(int(time.time()))).json()
            if 'nit' in d: log('base: data.json publicado'); return d
        except Exception as e: log('base publicada indisponível:', e)
    return {}
EST = {}   # data.json do monitor estadual (todas as camadas estaduais)

# ------------------------------------------------------------------ Niterói (SVIDA / SMDCG)
SV = 'Grouplayer_SVIDA_SMDCG_view'
@source('pluviômetros Defesa Civil Niterói')
def pluv(d):
    F = query(SV, 15)
    st, rios = [], []
    for f in F:
        p = f['properties']; nm = (p.get('tx_estacao') or '').strip()
        if not nm or re.search(r'teste', nm, re.I): continue
        la, lo = xy(f); t = parse_br(p.get('dt_data'))
        age = int((NOW - t).total_seconds() // 60) if t else 99999
        v = [num(p.get(k)) for k in ('fl_ppnow', 'fl_pp1h', 'fl_pp4h', 'fl_pp24h', 'fl_pp96h', 'fl_pp30d')]
        row = dict(n=nm, la=la, lo=lo, t=t.strftime('%d/%m %H:%M') if t else None, age=max(age, 0), v=v, org=p.get('tx_orgao'), atraso=p.get('tx_atraso'))
        (rios if re.match(r'^(RIO|CANAL)\b', nm) else st).append(row)
    ok = [s for s in st if s['age'] <= 60]
    if len(ok) < 10: raise RuntimeError(f'só {len(ok)} pluviômetros com dado recente')
    d['pluv'] = dict(st=st, rios=rios, ts=max(s['t'] for s in ok), fonte='SMDCG Niterói (SVIDA), publicação aberta no ArcGIS da Prefeitura')
    return f"{len(ok)} de {len(st)} estações, leitura {max(s['t'] for s in ok)[6:]}"

@source('estágio, avisos e previsão SMDCG')
def tempo(d):
    e = query(SV, 9, geo=False); a = query(SV, 8, geo=False); p = query(SV, 11, geo=False)
    est = None
    if e:
        x = max(e, key=lambda f: f['properties'].get('dt_data') or 0)['properties']
        tt = ms(x.get('dt_data'))
        est = dict(n=(x.get('tx_estagio') or '').strip().upper(), t=tt.strftime('%d/%m %Hh%M') if tt else None)
    av = []
    for f in a:
        x = f['properties']
        av.append(dict(tit=x.get('tx_titulo'), desc=x.get('tx_descrip'), tit2=x.get('tx_titulo1'), nivel=x.get('tx_nivel')))
    pv = p[0]['properties'] if p else {}
    d['tempo'] = dict(estagio=est, avisos=av, hoje=(pv.get('tx_hoje') or '').replace('pulalinha', '\n'), amanha=(pv.get('tx_amanhã') or pv.get('tx_amanha') or '').replace('pulalinha', '\n'), ts=NOW.strftime('%d/%m/%Y %H:%M'))
    return f"estágio {est['n'] if est else '?'}"

@source('sirenes Niterói')
def sirenes(d):
    F = query(SV, 12); out = []
    for f in F:
        p = f['properties']; la, lo = xy(f)
        out.append(dict(n=(p.get('tx_sirene') or '').strip(), la=la, lo=lo, st=(p.get('tx_status') or '').strip(), c1=p.get('tx_campo1') or '', c2=p.get('tx_campo2') or ''))
    if len(out) < 10: raise RuntimeError(f'só {len(out)} sirenes')
    d['sir'] = out
    on = [s for s in out if s['st'] and not re.search(r'desmob', s['st'], re.I)]
    return f'{len(out)} sirenes, {len(on)} fora de "desmobilizada"'

@source('pontos de apoio e NUDECs')
def apoio(d):
    s1 = 'Pontos_de_Apoio_(Visualização_Pública)'; F = query(s1, layer_id(s1))
    A = []
    for f in F:
        p = f['properties']; la, lo = xy(f)
        if la is None: continue
        A.append(dict(n=str(pick(p, 'NOME', 'PONTO', 'LOCAL', 'TX_') or 'Ponto de apoio'), e=pick(p, 'ENDERE', 'LOGRAD'),
                      c=pick(p, 'COMUNID', 'AREA', 'BAIRRO'), la=la, lo=lo))
    N = []
    try:
        for f in query('Grouplayer_SMDCG_MINIMPAC_AGOL', 10):
            p = f['properties']; la, lo = xy(f)
            if la is None:
                g = f.get('geometry') or {}
                if g.get('type') == 'Polygon': c = g['coordinates'][0]; la, lo = sum(x[1] for x in c) / len(c), sum(x[0] for x in c) / len(c)
            if la is None: continue
            N.append(dict(n=str(pick(p, 'NOME', 'NUDEC', 'COMUNID') or 'NUDEC'), la=round(la, 6), lo=round(lo, 6)))
    except Exception as e: log('NUDECs:', e)
    if not A: raise RuntimeError('nenhum ponto de apoio')
    d['apoio'] = A; d['nudec'] = N
    log('campos pontos de apoio:', list(F[0]['properties'].keys()) if F else [])
    return f'{len(A)} pontos de apoio, {len(N)} NUDECs'

# ------------------------------------------------------------------ Waze (publicado pela Prefeitura)
def wtype(a, s):
    t = nrm(f'{a} {s}')
    if re.search(r'ALAG|INUND|ENCHENT|FLOOD', t): return 'alagamento'
    if re.search(r'FECHAD|INTERDI|BLOQUE|CLOSED', t): return 'via fechada'
    if re.search(r'ACIDENT|ACCIDENT', t): return 'acidente'
    if re.search(r'QUEDA|ARVORE|OBJETO|DESLIZ|BARREIRA', t): return 'obstáculo'
    if re.search(r'CONGEST|JAM', t): return 'congestionamento'
    return 'outro'
@source('Waze (alertas e trânsito)')
def waze(d):
    from shapely.geometry import shape, Point
    NIT_POLY = shape(next(f for f in json.load(open(os.path.join(STATIC, 'mun.json')))['features'] if f['properties']['n'] == 'Niterói')['geometry']).buffer(0.003)
    s1 = 'WAZE_Alertas_LIVE'; F = query(s1, layer_id(s1), geo=False)
    A = []; cont = {}
    for f in F:
        p = f['properties']
        if p.get('dt_saida'): continue
        la, lo = num(p.get('db_lat')), num(p.get('db_long'))
        if la is None: continue
        tp = wtype(p.get('tx_tipo_alerta'), p.get('tx_subtipo_alerta')); cont[tp] = cont.get(tp, 0) + 1
        if tp in ('outro', 'congestionamento'): continue   # buraco, perigo genérico e lentidão ficam fora (o trânsito lento vem em linhas)
        te = ms(p.get('dt_entrada')); h = round((NOW - te).total_seconds() / 3600, 1) if te else None
        if h is not None and h > 24: continue
        rua = p.get('tx_rua'); rua = None if str(rua).lower() in ('nan', 'none', '') else rua
        A.append(dict(tp=tp, sub=p.get('tx_subtipo_alerta'), rua=rua, la=round(la, 5), lo=round(lo, 5), t=te.strftime('%d/%m %Hh%M') if te else None, h=h,
                      rec=h is not None and h <= CFG.get('waze_recente_h', 3), nit=NIT_POLY.contains(Point(lo, la)), conf=p.get('li_confianca'),
                      mun=bool(p.get('tx_informe_municipal') in (True, 'true', 1))))
    A = [a for a in A if a['nit']]   # só Niterói
    A.sort(key=lambda a: (a['h'] if a['h'] is not None else 99))
    T = []
    try:
        s2 = 'WAZE_Tráfego_LIVE'; G = query(s2, layer_id(s2))
        if G: log('campos trânsito Waze:', list(G[0]['properties'].keys()))
        for f in G:
            p = f['properties']; g = f.get('geometry') or {}
            if g.get('type') != 'LineString': continue
            lvl = num(pick(p, 'NIVEL', 'LEVEL'))
            if lvl is not None and lvl < 3: continue
            T.append(dict(c=[[round(y, 5), round(x, 5)] for x, y in g['coordinates']][::2] or None, lvl=lvl, rua=pick(p, 'RUA', 'STREET'),
                          vel=num(pick(p, 'VELOC', 'SPEED')), atr=num(pick(p, 'ATRASO', 'DELAY'))))
    except Exception as e: log('trânsito Waze:', e)
    d['waze'] = dict(a=A, t=T, ts=NOW.strftime('%d/%m/%Y %H:%M'), fonte='Waze for Cities, publicado pela Prefeitura de Niterói')
    r = [a for a in A if a['rec']]
    return f"{len(A)} alertas de interesse em 24 h ({len(r)} nas últimas {CFG.get('waze_recente_h', 3)} h)"

# ------------------------------------------------------------------ previsão, vento, calor e mar (Open-Meteo)
PTS = [('Centro', -22.894, -43.123), ('Zona Sul (Icaraí)', -22.905, -43.105), ('Zona Norte (Fonseca)', -22.885, -43.085),
       ('Pendotiba', -22.905, -43.055), ('Região Oceânica', -22.950, -43.040), ('Leste (Várzea das Moças)', -22.915, -42.990)]
MAR = [('Baía de Guanabara, em frente a Icaraí', -22.915, -43.110), ('Mar aberto, em frente a Itacoatiara', -22.985, -43.035)]
def heat_index(t, rh):
    if t is None or rh is None: return None
    T = t * 9 / 5 + 32; hi = 0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094)
    if (hi + T) / 2 >= 80:
        hi = (-42.379 + 2.04901523*T + 10.14333127*rh - .22475541*T*rh - .00683783*T*T - .05481717*rh*rh
              + .00122874*T*T*rh + .00085282*T*rh*rh - .00000199*T*T*rh*rh)
        if rh < 13 and 80 <= T <= 112: hi -= ((13 - rh) / 4) * math.sqrt((17 - abs(T - 95)) / 17)
        elif rh > 85 and 80 <= T <= 87: hi += ((rh - 85) / 10) * ((87 - T) / 5)
    return (hi - 32) * 5 / 9
@source('previsão, vento e calor (Open-Meteo)')
def meteo(d):
    url = ('https://api.open-meteo.com/v1/forecast?hourly=precipitation,temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
           '&timezone=America%2FSao_Paulo&forecast_days=3&latitude=' + ','.join(str(p[1]) for p in PTS) + '&longitude=' + ','.join(str(p[2]) for p in PTS))
    J = get(url).json(); J = J if isinstance(J, list) else [J]
    st = NOW.strftime('%Y-%m-%dT%H:00'); out = []
    for (nm, la, lo), x in zip(PTS, J):
        h = x['hourly']; t = h['time']; i0 = t.index(st) if st in t else 0; R = range(i0, min(i0 + 48, len(t)))
        z = lambda k: [h[k][i] or 0 for i in R]
        pr = z('precipitation'); g = z('wind_gusts_10m')
        b4 = max(range(0, max(1, len(pr) - 3)), key=lambda i: sum(pr[i:i+4]))
        his = [heat_index(h['temperature_2m'][i], h['relative_humidity_2m'][i]) for i in R]
        gi = max(range(len(g)), key=lambda i: g[i])
        out.append(dict(n=nm, la=la, lo=lo, p4=round(sum(pr[b4:b4+4]), 1), p4t=t[i0 + b4][8:10] + '/' + t[i0 + b4][5:7] + ' ' + t[i0 + b4][11:13] + 'h',
                        p24=round(sum(pr[:24]), 1), p48=round(sum(pr), 1), gust=round(g[gi]), gt=t[i0 + gi][8:10] + '/' + t[i0 + gi][5:7] + ' ' + t[i0 + gi][11:13] + 'h',
                        wnow=round(h['wind_speed_10m'][i0] or 0), wdir=round(h['wind_direction_10m'][i0] or 0),
                        tmax=round(max(h['temperature_2m'][i] for i in R), 1), hi=round(max(v for v in his if v is not None), 1),
                        rhmin=round(min(h['relative_humidity_2m'][i] for i in R)),
                        serie=[[t[i][11:13], round(h['precipitation'][i] or 0, 1), round(h['wind_gusts_10m'][i] or 0)] for i in list(R)[:48]]))
    d['prev'] = dict(pts=out, ts=NOW.strftime('%d/%m/%Y %H:%M'), fonte='Open-Meteo (modelo de melhor ajuste); próximas 48 h')
    return f"máx. {max(p['p24'] for p in out):.0f} mm em 24 h, rajada {max(p['gust'] for p in out)} km/h"

@source('mar e ressaca (Open-Meteo Marine)')
def mar(d):
    url = ('https://marine-api.open-meteo.com/v1/marine?hourly=wave_height,wave_direction,wave_period,sea_level_height_msl'
           '&timezone=America%2FSao_Paulo&forecast_days=3&latitude=' + ','.join(str(p[1]) for p in MAR) + '&longitude=' + ','.join(str(p[2]) for p in MAR))
    J = get(url).json(); J = J if isinstance(J, list) else [J]
    st = NOW.strftime('%Y-%m-%dT%H:00'); out = []
    for (nm, la, lo), x in zip(MAR, J):
        h = x['hourly']; t = h['time']; i0 = t.index(st) if st in t else 0; R = list(range(i0, min(i0 + 48, len(t))))
        wh = [h['wave_height'][i] for i in R]; sl = [h.get('sea_level_height_msl', [None] * len(t))[i] for i in R]
        whv = [v for v in wh if v is not None]; slv = [v for v in sl if v is not None]
        imax = max(range(len(R)), key=lambda k: wh[k] or -1) if whv else 0
        jmax = max(range(len(R)), key=lambda k: sl[k] if sl[k] is not None else -99) if slv else 0
        out.append(dict(n=nm, la=la, lo=lo, ond=wh[0], ondmax=max(whv) if whv else None, ondt=t[R[imax]][8:10] + '/' + t[R[imax]][5:7] + ' ' + t[R[imax]][11:13] + 'h',
                        dir=h['wave_direction'][i0], per=h['wave_period'][i0], nm_agora=sl[0], nm_max=max(slv) if slv else None,
                        nm_t=t[R[jmax]][8:10] + '/' + t[R[jmax]][5:7] + ' ' + t[R[jmax]][11:13] + 'h',
                        serie=[[t[i][11:13], h['wave_height'][i], h.get('sea_level_height_msl', [None] * len(t))[i]] for i in R[:24]]))
    d['mar'] = dict(pts=out, ts=NOW.strftime('%d/%m/%Y %H:%M'),
                    fonte='Open-Meteo Marine (modelo de ondas e nível do mar com maré; é previsão, não medição). Avisos oficiais de ressaca: Marinha do Brasil')
    return f"onda máx. {max((p['ondmax'] or 0) for p in out):.1f} m"


@source('chuva prevista por bairro (Open-Meteo)')
def prevbairro(d):
    """Chuva prevista para o centro de cada bairro (52 pontos), próximas 48 h. Atualiza a cada hora."""
    old = d.get('prevb') or {}
    if old.get('t') and time.time() - old['t'] < 55 * 60: return 'mantida (menos de 1 h)'
    B = json.load(open(os.path.join(ROOT, 'site', 'nit', 'bairros.json')))['b']
    url = ('https://api.open-meteo.com/v1/forecast?hourly=precipitation,precipitation_probability&timezone=America%2FSao_Paulo&forecast_days=3'
           '&latitude=' + ','.join(str(b['la']) for b in B) + '&longitude=' + ','.join(str(b['lo']) for b in B))
    J = get(url).json(); J = J if isinstance(J, list) else [J]
    st = NOW.strftime('%Y-%m-%dT%H:00'); out = {}
    for b, x in zip(B, J):
        h = x['hourly']; t = h['time']; i0 = t.index(st) if st in t else 0
        pr = [h['precipitation'][i] or 0 for i in range(i0, min(i0 + 48, len(t)))]
        pp = [h['precipitation_probability'][i] or 0 for i in range(i0, min(i0 + 24, len(t)))]
        k = max(range(len(pr)), key=lambda i: pr[i])
        out[b['n']] = [round(sum(pr[:6]), 1), round(sum(pr[:12]), 1), round(sum(pr[:24]), 1), round(sum(pr), 1), max(pp) if pp else None,
                       t[i0 + k][8:10] + '/' + t[i0 + k][5:7] + ' ' + t[i0 + k][11:13] + 'h', round(pr[k], 1)]
    d['prevb'] = dict(t=int(time.time()), ts=NOW.strftime('%d/%m/%Y %H:%M'), b=out,
                      fonte='Open-Meteo (melhor modelo disponível para o ponto, resolução de alguns quilômetros); previsão, não oficial')
    mx = max(out.items(), key=lambda kv: kv[1][2])
    return f"{len(out)} bairros; maior em 24 h: {mx[0]} {mx[1][2]} mm"

# ------------------------------------------------------------------ vizinhos (monitor estadual)
def hav(a, b, c, e):
    p = math.pi / 180; x = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((e - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))
NIT = (-22.905, -43.08)
@source('vizinhos (monitor estadual)')
def vizinhos(d):
    E = EST
    if not E.get('plu'): raise RuntimeError('monitor estadual indisponível nesta rodada')
    ST = E.get('plu', {}).get('st', [])
    cem = [dict(n=s[1], m=s[2], la=s[4], lo=s[5], org='CEMADEN' if s[6] != 'R' else 'Alerta Rio', v=s[7:15], t=s[15], age=s[16])
           for s in ST if s[2] in AREA and s[4] is not None and (s[2] != 'Rio de Janeiro' or hav(s[4], s[5], *NIT) <= 25)]
    mun = {f['properties']['n']: f['properties'] for f in E.get('mun', {}).get('features', [])}
    inm = E.get('inmet') or []
    def avisos(m):
        L = []
        for k in ('inmet_calor', 'inmet_vento'):
            for a in E.get(k) or []:
                if m in a.get('ms', []): L.append(dict(tipo=a['tipo'], cor=a['cor'], vig=a['vig'], ini=a['ini'], fim=a['fim']))
        return L
    U = [u for u in (E.get('obm') or {}).get('u', []) if u.get('m') in AREA and (u['m'] != 'Rio de Janeiro' or hav(u['la'], u['lo'], *NIT) <= 15)]
    OS = json.load(open(os.path.join(STATIC, 'osrm_in.json')))
    M = [list(map(int, l.split(','))) for l in open(os.path.join(STATIC, 'osrm.csv')).read().strip().split('\n')]
    def tt(src, dst):
        try: return M[OS['srcc'].index(src)][OS['dstc'].index(dst)]
        except ValueError: return None
    for u in U:
        u['t3'] = tt(u['c'], '3GBM'); u['tch'] = tt(u['c'], 'D1/3')
    V = {}
    for m in AREA:
        S_ = [s for s in cem if s['m'] == m and s['age'] <= 60]
        mx = lambda i: max(S_, key=lambda s: s['v'][i] or 0) if S_ else None
        p = mun.get(m, {})
        V[m] = dict(n=len(S_), max1=[mx(0)['n'], mx(0)['v'][0]] if S_ else None, max24=[mx(4)['n'], mx(4)['v'][4]] if S_ else None,
                    max96=[mx(7)['n'], mx(7)['v'][7]] if S_ else None, hid=p.get('hid'), geo=p.get('geo'),
                    sir=[dict(n=s[2], b=s[3], st=s[5]) for s in (E.get('sirenes') or {}).get('s', []) if s[4] == m and (m != 'Rio de Janeiro' or hav(s[0], s[1], *NIT) <= 25)],
                    av=avisos(m))
    d['viz'] = dict(m=V, est=cem, obm=[{k: u.get(k) for k in ('c', 'd', 's', 'cba', 'la', 'lo', 'm', 'e', 'esp', 'nv', 'w', 'cond', 'grd', 'cn', 'cc', 'vn', 'vc', 't3', 'tch', 'p24', 'g')} for u in U],
                    inmet_txt=E.get('inmet_txt'), cem_ts=(E.get('cemaden') or {}).get('ts'),
                    focos=[f for f in (E.get('focos') or {}).get('f', []) if hav(f[0], f[1], *NIT) <= 30],
                    rios=[s for s in E.get('stations', []) if hav(s['lat'], s['lon'], *NIT) <= 40],
                    ts=E.get('gerado_txt'), fonte='Monitor estadual (CEMADEN, Alerta Rio, INMET, CEMADEN-RJ, sirenes estaduais, INPE, CBMERJ)')
    return f"{len(cem)} pluviômetros vizinhos, {len(U)} quartéis, estadual de {E.get('gerado_txt')}"

# ------------------------------------------------------------------ leitura de Defesa Civil
# Intensidade horária: classificação usual do Alerta Rio (mm/h). Acumulados: referência configurável,
# a calibrar com os critérios do protocolo de sirenes da SMDCG.
CFG = json.load(open(os.path.join(STATIC, 'criterios.json')))
def classe1h(v):
    if v is None: return None
    return 'muito forte' if v > 50 else 'forte' if v > 25 else 'moderada' if v > 5 else 'fraca' if v > 1 else 'sem chuva'
def leitura(d):
    C = CFG; st = [s for s in d['pluv']['st'] if s['age'] <= 60]
    v = lambda s, i: s['v'][i] or 0
    top = lambda i: sorted(st, key=lambda s: -v(s, i))
    t1, t4, t24, t96 = top(1), top(2), top(3), top(4)
    crit = []
    for s in st:
        c = []
        if v(s, 1) >= C['h1_alto']: c.append(f"{v(s, 1):.1f} mm em 1 h")
        if v(s, 3) >= C['h24_alto']: c.append(f"{v(s, 3):.1f} mm em 24 h")
        if v(s, 4) >= C['h96_alto']: c.append(f"{v(s, 4):.1f} mm em 96 h")
        if c: crit.append(dict(n=s['n'], c=c))
    W = d.get('waze', {}).get('a', []); RH = C.get('waze_recente_h', 3)
    alag = [a for a in W if a['tp'] == 'alagamento' and a.get('rec')]; alag24 = [a for a in W if a['tp'] == 'alagamento']
    fech = [a for a in W if a['tp'] in ('via fechada', 'obstáculo') and a.get('rec')]
    sir_on = [s for s in d.get('sir', []) if s['st'] and not re.search(r'desmob', s['st'], re.I)]
    P = d.get('prev', {}).get('pts', []); Mr = d.get('mar', {}).get('pts', [])
    p4 = max(P, key=lambda p: p['p4']) if P else None; gu = max(P, key=lambda p: p['gust']) if P else None
    hi = max(P, key=lambda p: p['hi']) if P else None; om = max(Mr, key=lambda p: p['ondmax'] or 0) if Mr else None
    est = (d.get('tempo') or {}).get('estagio') or {}
    br = lambda x, k=1: f'{x:.{k}f}'.replace('.', ',')
    L = []
    L.append(['Estágio.', f"Município em estágio de {est.get('n', '?').lower()} (SMDCG, {est.get('t', '?')})."])
    if st and v(t1[0], 1) >= 1:
        L.append(['Chuva agora.', f"Maior em 1 h: {t1[0]['n']} {br(v(t1[0], 1))} mm ({classe1h(v(t1[0], 1))}); em 4 h: {t4[0]['n']} {br(v(t4[0], 2))} mm."])
    else: L.append(['Chuva agora.', 'Sem chuva relevante na última hora nos pluviômetros da Defesa Civil.'])
    if st: L.append(['Acumulados.', f"24 h: {', '.join(f'''{s['n']} {br(v(s, 3))}''' for s in t24[:3])} mm. 96 h: {t96[0]['n']} {br(v(t96[0], 4))} mm."])
    L.append(['Encostas.', ('Acima da referência em ' + '; '.join(f"{c['n']} ({', '.join(c['c'])})" for c in crit[:6]) + '.') if crit else
              f"Nenhum pluviômetro acima das referências ({C['h1_alto']} mm/1 h, {C['h24_alto']} mm/24 h, {C['h96_alto']} mm/96 h)."])
    L.append(['Sirenes.', (f"{len(sir_on)} fora de desmobilizada: " + ', '.join(f"{s['n']} ({s['st']})" for s in sir_on) + '.') if sir_on else f"Todas as {len(d.get('sir', []))} sirenes desmobilizadas."])
    ruas = lambda X: ', '.join(dict.fromkeys((a['rua'] or 'via sem nome') for a in X))
    tx = f"Waze, últimas {RH} h: " + (f"{len(alag)} alagamento(s) informado(s) ({ruas(alag[:8])})" if alag else 'nenhum alagamento informado')
    tx += f"; {len(fech)} via(s) fechada(s) ou obstáculo." if fech else '.'
    if len(alag24) > len(alag): tx += f" Nas últimas 24 h, {len(alag24)} relatos de alagamento ainda abertos no Waze (relatos de usuários, sem confirmação)."
    L.append(['Trânsito.', tx])
    if p4: L.append(['Próximas 48 h.', f"Pico de chuva previsto {br(p4['p4'])} mm em 4 h ({p4['n']}, a partir de {p4['p4t']}); rajada até {gu['gust']} km/h ({gu['gt']})."])
    if om: L.append(['Mar.', f"Ondas de até {br(om['ondmax'])} m previstas ({om['n']}, {om['ondt']})" + ('; atenção para ressaca.' if (om['ondmax'] or 0) >= C['onda_ressaca'] else '.')])
    Ma = d.get('mare') or {}
    pre = [x for x in Ma.get('ev', []) if x['tp'] == 'P' and x['iso'] >= NOW.strftime('%Y-%m-%dT%H:%M')]
    if Ma.get('coin'):
        c = Ma['coin'][0]
        L.append(['Maré e chuva.', f"Preamar de {br(c['h'], 2)} m às {c['t']} coincide com cerca de {br(c['mm'])} mm de chuva prevista na janela de 2 h: escoamento lento nas áreas baixas e junto à orla da baía (DHN; chuva por modelo)."])
    elif pre: L.append(['Maré.', f"Próxima preamar {br(pre[0]['h'], 2)} m às {pre[0]['t']} (DHN, Ilha Fiscal)" + (', maré alta.' if pre[0]['h'] >= Ma.get('alta', 9) else '.')])
    Ar = d.get('ar') or {}
    if Ar.get('e'):
        okA = [e for e in Ar['e'] if e['ok']]
        tx = ('; '.join(f"{e['n']} ({e['org']}) {e['cl'].lower()}" for e in okA) + '.') if okA else 'Nenhuma estação oficial com leitura válida agora.'
        ruins = [e for e in Ar['e'] if not e['ok'] and e['org'] == 'SMDCG']
        if ruins: tx += ' Desconsiderada: ' + '; '.join(f"{e['n']} ({e['obs']})" for e in ruins) + '.'
        L.append(['Qualidade do ar.', tx])
    if hi: L.append(['Calor.', f"Sensação térmica máxima prevista {br(hi['hi'], 0)} °C ({hi['n']})" + (', faixa de perigo.' if hi['hi'] >= 41 else '.')])
    d['leitura'] = L; d['crit'] = crit
    d['kpi'] = dict(est=est.get('n'), h1=[t1[0]['n'], v(t1[0], 1)] if st else None, h24=[t24[0]['n'], v(t24[0], 3)] if st else None,
                    h96=[t96[0]['n'], v(t96[0], 4)] if st else None, sir=len(sir_on), alag=len(alag), alag24=len(alag24), fech=len(fech),
                    gust=gu['gust'] if gu else None, onda=om['ondmax'] if om else None, hi=hi['hi'] if hi else None)
    G = hhmm(NOW)
    d['wpp'] = (f"*MONITOR NITERÓI · {NOW:%d/%m/%Y} {G}*\n\n" + '\n'.join(f"*{a.upper()}* {t}" for a, t in L) +
                "\n\n_Fontes: SMDCG Niterói (SVIDA), Waze/Prefeitura, CEMADEN, Alerta Rio, INMET, Open-Meteo._")

def hosp_nat(d):
    """Natureza jurídica (CNES) dos hospitais de Niterói: 1xxx público, 3xxx filantrópico (sem fins lucrativos), demais privado.
    Guarda o resultado e só consulta os que faltam."""
    H = [h for h in ((EST.get('hosp') or {}).get('h') or []) if h[5] == 'Niterói']
    nat = dict(d.get('hosp_nat') or {}); novos = 0; amostra = None
    for h in H:
        c = str(h[0])
        if c in nat: continue
        try:
            j = get(f'https://apidadosabertos.saude.gov.br/cnes/estabelecimentos/{int(h[0]):07d}', timeout=20).json()
            amostra = amostra or {k: v for k, v in j.items() if re.search(r'natureza|esfera|gestao', k, re.I)}
            cod = next((str(v) for k, v in j.items() if re.search(r'natureza_juridica', k, re.I) and re.match(r'^\d{3,4}', str(v or ''))), None)
            if cod: nat[c] = 'pub' if cod.startswith('1') else 'fil' if cod.startswith('3') else 'priv'; novos += 1
        except Exception as e: log('CNES', c, e)
    if amostra: log('CNES campos:', amostra)
    d['hosp_nat'] = nat
    STATUS['natureza dos hospitais (CNES)'] = f'ok ({len(nat)} de {len(H)} classificados pelo CNES, {novos} novos)'

@source('tábua de marés DHN (Ilha Fiscal)')
def mare(d):
    """Preamares e baixa-mares oficiais da Marinha (DHN/CHM), Porto do Rio de Janeiro, Ilha Fiscal, a estação de referência
    da Baía de Guanabara. A tábua é anual e fica em collector/static/mare-ilha-fiscal.json (extraída dos PDFs da DHN).
    Cruza cada preamar alta com a chuva prevista (Open-Meteo) nas 2 h antes e depois: maré alta segura o escoamento."""
    T = json.load(open(os.path.join(STATIC, 'mare-ilha-fiscal.json'), encoding='utf-8'))
    ev = []
    for dia in sorted(T['dias']):
        for hm, h in T['dias'][dia]:
            ev.append([dt.datetime.strptime(dia + ' ' + hm, '%Y-%m-%d %H:%M'), h])
    for i, e in enumerate(ev):   # preamar (P) ou baixa-mar (B) pelo vizinho
        viz = [ev[j][1] for j in (i - 1, i + 1) if 0 <= j < len(ev)]
        e.append('P' if all(e[1] > v for v in viz) else 'B')
    fim = max(e[0] for e in ev)
    if fim < NOW + dt.timedelta(days=2): raise RuntimeError(f'tábua da DHN termina em {fim:%d/%m/%Y}: incluir o ano seguinte')
    prox = [e for e in ev if NOW - dt.timedelta(hours=3) <= e[0] <= NOW + dt.timedelta(hours=48)]
    # chuva prevista: maior valor por hora entre os pontos do Open-Meteo, horas contadas a partir de agora
    P = d.get('prev', {}).get('pts', []); h0 = NOW.replace(minute=0)
    chuva = {}
    for p in P:
        for k, (hh, mm, _) in enumerate(p.get('serie', [])):
            t = h0 + dt.timedelta(hours=k); chuva[t] = max(chuva.get(t, 0), mm)
    alta, mmref = CFG.get('mare_alta', 1.2), CFG.get('chuva_mare_mm', 10)
    out, coin = [], []
    for t, h, tp in prox:
        mm = None
        if tp == 'P' and chuva:
            jan = [v for k, v in chuva.items() if abs((k + dt.timedelta(minutes=30) - t).total_seconds()) <= 2.5 * 3600]
            mm = round(sum(jan), 1) if jan else None
        x = dict(t=t.strftime('%d/%m %Hh%M'), iso=t.strftime('%Y-%m-%dT%H:%M'), h=h, tp=tp, mm=mm)
        if tp == 'P' and h >= alta and mm is not None and mm >= mmref and t >= NOW - dt.timedelta(hours=1): coin.append(x)
        out.append(x)
    hoje = [e for e in ev if e[0].date() == NOW.date()]
    d['mare'] = dict(ev=out, coin=coin, alta=alta, mmref=mmref, maxhoje=max((e[1] for e in hoje if e[2] == 'P'), default=None),
                     fonte='Marinha do Brasil, DHN/CHM: tábua de marés do Porto do Rio de Janeiro, Ilha Fiscal (estação de referência da Baía de Guanabara); alturas em metros acima do nível de redução, hora local. Niterói não tem tábua própria; a Ilha Fiscal é a referência oficial para a baía.',
                     ate=fim.strftime('%d/%m/%Y'))
    pre = [x for x in out if x['tp'] == 'P' and x['iso'] >= NOW.strftime('%Y-%m-%dT%H:%M')]
    return (f"próxima preamar {pre[0]['h']:.2f} m às {pre[0]['t']}, tábua até {fim:%d/%m/%Y}" + (f"; {len(coin)} coincidência(s) com chuva" if coin else '')) if pre else f'tábua até {fim:%d/%m/%Y}'

# Qualidade do ar: só redes oficiais. SMDCG (estações da Prefeitura de Niterói, mapa svidaniteroi.com.br)
# e INEA (rede estadual, sistema AQMIS). Não se calcula índice: vale a classificação publicada por cada órgão.
IQAR_ORD = ['Boa', 'Moderada', 'Ruim', 'Muito Ruim', 'Péssima']
INEA_AQ = 'https://qualidadedoar.inea.rj.gov.br/INEAPublico/'
INEA_POS = {'Nit - Caio Martins': (-22.90105, -43.10553, 'Icaraí (Estádio Caio Martins)')}   # UTM 23K 694314 E 7466183 N, relatório SMDCG
@source('qualidade do ar (SMDCG e INEA)')
def qualidade_ar(d):
    import ast
    E, msg = [], []
    # SMDCG
    try:
        h = get('https://svidaniteroi.com.br/qualidade_iframe/').text
        i = h.index('stationData'); a = h.index('[', i); dep = 0
        for j in range(a, len(h)):
            if h[j] == '[': dep += 1
            elif h[j] == ']':
                dep -= 1
                if not dep: break
        L = ast.literal_eval(h[a:j + 1])
        q = [x for x in L if 'qualidade' in str(x.get('tipo', '')).lower()]
        for x in q:
            try: t = dt.datetime.strptime(x.get('data', ''), '%d/%m/%Y %H:%M')
            except Exception: t = None
            age = round((NOW - t).total_seconds() / 60) if t else None
            co, cl = num(x.get('co')), str(x.get('iqar_nivel') or '').strip()
            obs = []
            if age is None or age > 180: obs.append('leitura desatualizada')
            if co is not None and co > 50: obs.append(f'CO de {co:.0f} ppm, fora da faixa possível no ar ambiente: provável falha de sensor')
            E.append(dict(org='SMDCG', n=x.get('nome'), la=num(x.get('lat')), lo=num(x.get('lon')), t=x.get('data'), age=age,
                          cl=cl, v=num(x.get('iqar_valor')), ok=not obs, obs='; '.join(obs),
                          p={k: num(x.get(k)) for k in ('mp10', 'mp25', 'o3', 'co', 'no2', 'so2')}))
        msg.append(f"SMDCG {sum(e['ok'] for e in E)} de {len(q)} válidas")
    except Exception as e: msg.append('SMDCG falhou: ' + str(e)[:60]); log('FAIL ar SMDCG', repr(e)[:300])
    # INEA
    try:
        # o servidor do INEA não tem respondido a conexões vindas do GitHub (fora do Brasil): uma tentativa curta só
        S.get(INEA_AQ, timeout=20).raise_for_status()   # abre a sessão pública
        g = S.get(INEA_AQ + 'DshBrdAQIRegion/GetGridData', timeout=30, params=dict(anAQIRadioOption='CurrentAQIOption', aBulletinDate='', gridId='AQIByRegionGrid',
                Context_Bootstrap_Flag='true', _search='false', rows='300', page='1', sidx='IDREGION asc, aqivalue', sord='desc',
                ssSearchField='__ANY_COLUMN', ssSearchOper='cn', ssSearchString='')).json()
        n0 = len(E)
        for r in g.get('rows', []):
            c = [re.sub(r'<[^>]+>', '', str(x)).strip() for x in r['cell']]
            if len(c) < 11 or c[6] != 'Niterói': continue
            key, nome, cl, val, pol = c[2], c[5], c[7], num(c[8]), c[9]
            t = None
            try:
                o = get(INEA_AQ + 'DshBrdAQIContent/GetOverallData', params=dict(StationKey=key, IndexType='current', Context_Bootstrap_Flag='true')).json()
                t = o.get('ForecastDateDisplay'); pol = o.get('paramName') or pol
            except Exception as e: log('INEA estação', nome, repr(e)[:200])
            la, lo, loc = INEA_POS.get(nome, (None, None, ''))
            ok = cl in IQAR_ORD
            E.append(dict(org='INEA', n=nome, loc=loc, la=la, lo=lo, t=t, cl=cl, v=val, pol=pol, ok=ok, obs='' if ok else 'sem dado no momento'))
        msg.append(f'INEA {len(E) - n0} estação(ões) em Niterói')
    except Exception as e: msg.append('INEA sem resposta ao servidor do painel' if 'Timeout' in repr(e) else 'INEA falhou: ' + str(e)[:60]); log('FAIL ar INEA', repr(e)[:300])
    if not E: raise RuntimeError('; '.join(msg))
    val = [e for e in E if e['ok']]
    pior = max(val, key=lambda e: IQAR_ORD.index(e['cl'])) if val else None
    d['ar'] = dict(e=E, pior=pior and dict(n=pior['n'], org=pior['org'], cl=pior['cl'], v=pior['v']), ts=NOW.strftime('%d/%m %Hh%M'),
                   fonte='Estações oficiais: Defesa Civil de Niterói (SMDCG, mapa de sensores ambientais) e INEA (rede estadual, SIGQAr). Classificação do IQAr como publicada por cada órgão (Resolução Conama 506/2024).')
    return '; '.join(msg)

HIST = os.path.join(ROOT, 'data')
def historico(d, est):
    """Guarda no repositório (dados públicos): leituras dos pluviômetros da SMDCG e retrato do bloco de Niterói."""
    os.makedirs(os.path.join(HIST, 'hist'), exist_ok=True)
    st = [s for s in d.get('pluv', {}).get('st', []) if s.get('age', 9999) <= 60]
    if st:
        ts = d['pluv'].get('ts')
        f = os.path.join(HIST, 'hist', f'pluv-{NOW:%Y-%m}.jsonl')
        last = None
        if os.path.exists(f):
            with open(f, encoding='utf-8') as fh:
                for line in fh: last = line
        if not last or json.loads(last).get('t') != f'{NOW:%Y}/{ts}':
            with open(f, 'a', encoding='utf-8') as fh:
                fh.write(json.dumps({'t': f'{NOW:%Y}/{ts}', 'c': NOW.strftime('%Y-%m-%d %H:%M'),
                                     'v': {s['n']: s['v'][1:] for s in st}}, ensure_ascii=False, separators=(',', ':')) + '\n')
    # alagamentos relatados no Waze em Niterói: histórico (um registro por relato) e pontos recorrentes
    fw = os.path.join(HIST, 'hist', 'waze-alag.jsonl'); seen = set(); H = []
    if os.path.exists(fw):
        for line in open(fw, encoding='utf-8'):
            try: r = json.loads(line); H.append(r); seen.add((r['d'], r['h'], round(r['la'], 4), round(r['lo'], 4)))
            except Exception: pass
    novos = []
    for a in (d.get('waze') or {}).get('a', []):
        if a.get('tp') != 'alagamento' or not a.get('nit') or not a.get('t'): continue
        t = a['t']; r = dict(d=f"{NOW:%Y}-{t[3:5]}-{t[:2]}", h=t[6:8] + ':' + t[9:11], la=round(a['la'], 5), lo=round(a['lo'], 5), rua=a.get('rua'), sub=a.get('sub'))
        k = (r['d'], r['h'], round(r['la'], 4), round(r['lo'], 4))
        if k not in seen: seen.add(k); novos.append(r); H.append(r)
    if novos:
        with open(fw, 'a', encoding='utf-8') as fh:
            for r in novos: fh.write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n')
    lim = (NOW - dt.timedelta(days=180)).strftime('%Y-%m-%d'); C = {}
    for r in H:
        if r['d'] < lim: continue
        k = (round(r['la'] / .0015), round(r['lo'] / .0015)); c = C.setdefault(k, dict(n=0, dias=set(), ruas={}, la=0, lo=0, ult=''))
        c['n'] += 1; c['dias'].add(r['d']); c['la'] += r['la']; c['lo'] += r['lo']; c['ult'] = max(c['ult'], r['d'] + ' ' + r['h'])
        if r.get('rua'): c['ruas'][r['rua']] = c['ruas'].get(r['rua'], 0) + 1
    rec = [[round(c['la'] / c['n'], 5), round(c['lo'] / c['n'], 5), c['n'], len(c['dias']), c['ult'], max(c['ruas'], key=c['ruas'].get) if c['ruas'] else None]
           for c in C.values() if len(c['dias']) >= 2]
    rec.sort(key=lambda x: (-x[3], -x[2]))
    d['alagrec'] = dict(p=rec, ini=min((r['d'] for r in H), default=None), n=len(H), ts=NOW.strftime('%d/%m/%Y %H:%M'),
                        fonte='Relatos de alagamento do Waze em Niterói publicados pela Prefeitura, acumulados pelo painel desde 03/12/2026; ponto = área de cerca de 150 m')
    snap = dict(d); snap['gerado'] = NOW.strftime('%Y-%m-%d %H:%M')
    snap['estadual'] = {k: est.get(k) for k in ('plu', 'sirenes', 'focos', 'inmet', 'inmet_txt', 'cemaden') if k in est}
    if snap['estadual'].get('plu'): snap['estadual']['plu'] = {'ts': est['plu'].get('ts'), 'st': [x for x in est['plu']['st'] if x[2] == 'Niterói']}
    if snap['estadual'].get('sirenes'): snap['estadual']['sirenes'] = {'s': [x for x in est['sirenes']['s'] if x[4] == 'Niterói']}
    json.dump(snap, open(os.path.join(HIST, 'nit-latest.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

def main():
    global EST
    prev = load_prev()
    d = prev.get('nit') or {'pluv': {'st': [], 'rios': []}, 'sir': [], 'apoio': [], 'nudec': [], 'waze': {'a': [], 't': []}, 'viz': {}, 'mar': {}, 'tempo': {}}
    try:
        EST = get(STATE_URL + '?t=' + str(int(time.time()))).json()
        if 'plu' not in EST or 'mun' not in EST: raise RuntimeError('formato inesperado')
        STATUS['monitor estadual'] = 'ok (' + str(EST.get('gerado_txt', '')).replace('/2026 às', '') + ')'
    except Exception as e:
        STATUS['monitor estadual'] = 'falhou: ' + str(e)[:100]; log('FAIL estadual', repr(e))
        EST = {k: v for k, v in prev.items() if k not in ('nit',)}
    for fn in (pluv, tempo, sirenes, apoio, waze, meteo, mar, prevbairro, mare, qualidade_ar, vizinhos): fn(d)
    # hosp_nat(d)  # consulta ao CNES desativada: a API não respondeu a partir do servidor; vale a classificação pelo nome (site/nit.js)
    try: leitura(d); STATUS['leitura automática'] = 'ok'
    except Exception as e: STATUS['leitura automática'] = 'falhou: ' + str(e)[:100]; log('FAIL leitura', repr(e))
    d['cfg'] = CFG; d['gerado_txt'] = NOW.strftime('%d/%m/%Y às %Hh%M')
    if not EST: sys.exit('sem dados do monitor estadual nem versão anterior')
    # só as fontes estaduais que dizem respeito a Niterói (Alerta Rio e rios ANA ficam de fora)
    est_f = {('estadual · ' + k): v for k, v in (EST.get('fontes') or {}).items() if not re.search(r'Alerta Rio|rios ANA', k)}
    # avisos do INMET: só os que incluem Niterói. Se a API do INMET não responder nesta rodada,
    # vale a última lista de avisos de Niterói obtida (nunca a lista do estado inteiro).
    ids, prev_ids = None, d.get('inmet_ids') or {}
    for tent in range(2):
        try:
            j = get('https://apiprevmet3.inmet.gov.br/avisos/ativos').json()
            ids = [a['id'] for a in (j.get('hoje') or []) + (j.get('futuro') or []) if 'Niterói - RJ' in (a.get('municipios') or '')]
            d['inmet_ids'] = dict(ids=ids, ts=NOW.strftime('%d/%m %Hh%M')); break
        except Exception as e:
            err = str(e); log('INMET', tent, err[:200]); time.sleep(20)
    if ids is not None:
        STATUS['avisos INMET para Niterói'] = f'ok ({len(ids)} aviso(s))'
    elif prev_ids.get('ids') is not None:
        ids = prev_ids['ids']
        STATUS['avisos INMET para Niterói'] = f"ok (INMET não respondeu agora; mantida a lista de {prev_ids['ts']})"
    else:
        ids = []
        STATUS['avisos INMET para Niterói'] = 'falhou: o INMET não respondeu e ainda não há lista anterior'
    EST['inmet'] = [a for a in (EST.get('inmet') or []) if a.get('id') in set(ids)]
    EST['inmet_laranja'] = [m for m in (EST.get('inmet_laranja') or []) if m == 'Niterói']
    EST['inmet_lar_dias'] = [x for x in (EST.get('inmet_lar_dias') or []) if 'Niterói' in x.get('ms', [])]
    for k in ('inmet_calor', 'inmet_vento'): EST[k] = [a for a in (EST.get(k) or []) if 'Niterói' in a.get('ms', [])]
    v = [a for a in EST['inmet'] if 'EM VIGOR' in str(a.get('sev'))]
    EST['inmet_txt'] = ('Em vigor para Niterói: ' + '; '.join(f"{a['tipo']} ({a['sev'].split(' ·')[0]}) até {a['fim']}" for a in v) + '.') if v else 'Nenhum aviso do INMET em vigor para Niterói agora.'
    out = dict(EST)
    out['fontes'] = {**STATUS, **est_f}
    out['nit'] = d
    out['gerado'] = NOW.strftime('%Y-%m-%dT%H:%M:00-03:00'); out['gerado_txt'] = NOW.strftime('%d/%m/%Y às %Hh%M')
    G = hhmm(NOW); falhas = [k for k, v in out['fontes'].items() if not str(v).startswith('ok')]
    out['lastupd'] = (f'<b>Última atualização automática: {NOW:%d/%m/%Y} às {G}.</b> <span class="src">Coleta a cada 15 minutos. ' +
                      ' · '.join(f'{k}: {v}' for k, v in out['fontes'].items()) + ('. <b>Fontes com falha mantêm o último dado obtido.</b>' if falhas else '') + '</span>')
    est = (d.get('tempo') or {}).get('estagio') or {}
    av = [a for k in ('inmet_calor', 'inmet_vento') for a in (EST.get(k) or []) if 'Niterói' in a.get('ms', []) and a.get('vig')]
    out['stamp'] = (f"<b>{NOW:%d/%m/%Y} · {G}</b><br>Niterói em estágio de {str(est.get('n', '?')).lower()}<br>" +
                    ('INMET: ' + ', '.join(f"{a['tipo'].lower()} ({a['cor']})" for a in av) if av else 'Atualização automática'))
    try: historico(d, EST); STATUS['histórico'] = 'ok'
    except Exception as e: STATUS['histórico'] = 'falhou: ' + str(e)[:100]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
    log('gravado', OUT, os.path.getsize(OUT), 'bytes'); log(json.dumps(STATUS, ensure_ascii=False, indent=1))
    if sum(1 for v in STATUS.values() if v.startswith('ok')) < 3: sys.exit('menos de 3 fontes funcionaram')

if __name__ == '__main__': main()
