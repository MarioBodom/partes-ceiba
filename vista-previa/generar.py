import re, os, sys
# Genera las vistas previas (artefactos) a partir de las pantallas reales de servidor/public:
#   python3 vista-previa/generar.py   -> vista-previa/out/web/index.html y vista-previa/out/app/{index,movil}.html
D = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(D, '..', 'servidor', 'public')
OUT = os.path.join(D, 'out')
rd = lambda p: open(p, encoding='utf-8').read()
def sub(s, a, b, count=None):
    n = s.count(a)
    assert n > 0, f'no encontrado: {a[:60]}'
    if count is not None: assert n == count, f'{a[:40]}: {n} != {count}'
    return s.replace(a, b)
def body(html):
    b = html[html.index('<body>') + 6:]
    return b[:b.index('<script')]
def style(html):
    m = re.search(r'<style>(.*?)</style>', html, re.S)
    return m.group(1) if m else ''
def comun(clave):
    s = rd(f'{PUB}/comun.js')
    s = sub(s, "const CLAVE = location.pathname.startsWith('/responsable') ? 'partes_sesion_resp' : 'partes_sesion_tec';", f"const CLAVE = '{clave}';")
    s = sub(s, "const urlFoto = (id) => `/api/fotos/${id}.jpg?token=${encodeURIComponent((sesion() || {}).token || '')}`;", "const urlFoto = (id) => (window.Demo || window.parent.Demo).urlFoto(id);")
    return sub(s, 'localStorage', 'Almacen')
estilos = rd(f'{PUB}/estilos.css')
ayudas = rd(f'{D}/ayudas.js')
servidor = rd(f'{D}/servidor-demo.js')
parecidos = rd(f'{PUB}/parecidos.js')
recurrentes = rd(f'{PUB}/recurrentes.js')
idioma = sub(rd(f'{PUB}/idioma.js'), 'localStorage', 'Almacen')
tema = sub(rd(f'{PUB}/tema.js'), 'localStorage', 'Almacen')
def con_idioma(defecto=None):  # idioma.js (con el idioma por defecto de la vista previa)
    return (f"<script>window.IDIOMA_DEFECTO = '{defecto}';</script>\n" if defecto else '') + f'<script>{guard(idioma)}</script>'
def guard(js):  # cierra </script> accidental
    assert '</script' not in js
    return js

# ---------------- Web de Joaquín
resp_html = rd(f'{PUB}/responsable/index.html')
resp_js = rd(f'{PUB}/responsable/responsable.js')
resp_js = sub(resp_js, '!confirm(', '!await Dialogo.confirmar(', 6)
resp_js = sub(resp_js, "location.href = `/api/exportar.xlsx?desde=${r.desde}&hasta=${r.hasta}&token=${encodeURIComponent(s.token)}`;", 'window.verCsv(r.desde, r.hasta);')
web = f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Partes · Web de Joaquín</title>
<meta name="claude:search" content="Vista previa interactiva de la web del responsable de mantenimiento de un hotel para gestionar partes de trabajo. Se crean trabajos, se ve en directo cómo los técnicos los aceptan, empiezan y completan, se filtran por periodo y técnico y se exportan para Excel. Funciona con datos de ejemplo y un panel para simular a los técnicos.">
<style>
{estilos}
{style(resp_html)}
.demo-barra {{ background: #f2b632; color: #2b2100; font-size: 14px; padding: 8px 16px; text-align: center; }}
.demo-flot {{ position: fixed; right: 18px; bottom: 18px; z-index: 40; background: #1d2430; color: #fff; border: 0; border-radius: 999px; padding: 14px 20px; font-weight: 600; box-shadow: 0 6px 20px rgba(0,0,0,.25); cursor: pointer; }}
.demo-panel {{ position: fixed; top: 0; right: 0; bottom: 0; width: min(380px, 100%); background: var(--superficie); color: var(--texto); z-index: 60; box-shadow: -8px 0 30px rgba(0,0,0,.2); padding: 16px; overflow: auto; }}
.demo-cab {{ display: flex; justify-content: space-between; align-items: center; font-size: 18px; }}
.demo-cab button {{ background: none; border: 0; font-size: 20px; cursor: pointer; width: 44px; height: 44px; }}
.demo-panel h3 {{ font-size: 13px; text-transform: uppercase; color: var(--gris); margin: 18px 0 8px; }}
.demo-nota {{ font-size: 13px; color: var(--gris); margin: 6px 0; }}
.demo-tec {{ display: inline-flex; align-items: center; gap: 6px; margin: 0 14px 8px 0; font-size: 15px; }}
.demo-tec input {{ width: 18px; height: 18px; }}
.demo-fila {{ border-top: 1px solid var(--borde); padding: 10px 0; display: flex; flex-direction: column; gap: 6px; }}
.demo-acc {{ display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }}
.demo-acc select {{ padding: 8px; border: 1px solid var(--borde); border-radius: 8px; background: var(--campo); }}
.demo-acc .btn {{ padding: 8px 12px; }}
#demo-reset {{ margin-top: 18px; width: 100%; }}
.demo-tabla {{ overflow: auto; max-height: 55vh; margin-bottom: 12px; }}
.demo-tabla table {{ font-size: 12px; }}
.demo-tabla th, .demo-tabla td {{ padding: 6px; white-space: nowrap; }}
@media (max-width: 700px) {{ table {{ font-size: 13px; }} th, td {{ padding: 7px 6px; }} .contenedor {{ padding: 10px; overflow-x: auto; }} }}
</style>
<script>{guard(ayudas)}</script>
<script>{guard(tema)}</script>
</head>
<body>
<div class="demo-barra">Vista previa con datos de ejemplo: no está conectada al servidor del hotel. PIN de Joaquín y Dirección (administradores): <b>4321</b> · Los demás responsables: <b>1234</b></div>
{body(resp_html)}
<button id="demo-abrir" class="demo-flot">Simular técnicos y hora</button>
<aside id="demo-panel" class="demo-panel oculto" aria-label="Simular técnicos y hora">
  <div class="demo-cab"><b>Simular técnicos y hora</b><button id="demo-cerrar" aria-label="Cerrar">✕</button></div>
  <p class="demo-nota">Haz lo que haría un técnico desde su móvil y mira cómo cambia la lista de Joaquín.</p>
  <h3>Con la app y la sesión iniciada</h3>
  <div id="demo-tecs"></div>
  <p class="demo-nota">Son los que salen en verde arriba y los que reciben los avisos.</p>
  <h3>Tareas recurrentes</h3>
  <p class="demo-nota">Salen solas a su hora. Para no esperar, haz como si ya fuera la hora de una.</p>
  <div id="demo-rec"></div>
  <h3>Trabajos abiertos</h3>
  <div id="demo-trab"></div>
  <button id="demo-reset" class="btn">Volver a los datos de ejemplo</button>
</aside>
<div id="demo-csv" class="modal-fondo oculto"><div class="modal" style="max-width:900px">
  <h2>Exportar a Excel</h2>
  <p class="demo-nota">En la web real se descarga un archivo que se abre con Excel. Aquí puedes ver lo que llevaría y copiarlo.</p>
  <div class="demo-tabla"></div>
  <div class="botones"><button class="btn" id="demo-csv-cerrar">Cerrar</button><button class="btn btn-primario" id="demo-copiar">Copiar</button></div>
</div></div>
{con_idioma()}
<script>{guard(parecidos)}</script>
<script>{guard(recurrentes)}</script>
<script>{guard(servidor)}
window.Demo = crearServidorDemo('demo_partes_web_v8');
const fetchOriginal = window.fetch;
window.fetch = (u, i) => (String(u).startsWith('/api/') ? Demo.fetch(u, i) : fetchOriginal(u, i));
window.WebSocket = Demo.WS;
</script>
<script>{guard(comun('demo_partes_resp'))}</script>
<script>{guard(resp_js)}</script>
<script>{guard(rd(f'{D}/web-panel.js'))}</script>
</body>
</html>
'''
os.makedirs(f'{OUT}/web', exist_ok=True)
open(f'{OUT}/web/index.html', 'w').write(web)

# ---------------- App Android
app_html = rd(f'{PUB}/app/index.html')
app_js = rd(f'{PUB}/app/app.js')
app_js = sub(app_js, '!confirm(', '!await Dialogo.confirmar(', 2)
app_js = sub(app_js, "alert(", 'Dialogo.aviso(', 1)
app_js = sub(app_js, 'localStorage', 'Almacen')
app_js = sub(app_js, "const CLAVE_CODIGO = 'partes_codigo';", "const CLAVE_CODIGO = 'demo_partes_codigo';")
app_js = sub(app_js, '${C.esc(location.host)}', '192.168.0.50:8085')
puente = '''
var P = window.parent;
if (!P || P === window || !P.Demo) { document.body.innerHTML = '<p style="padding:20px">Abre la vista previa completa.</p>'; throw new Error('sin escena'); }
window.fetch = function (u, i) { return P.Demo.fetch(u, i); };
window.WebSocket = function (url) { return new P.Demo.WS(url); };
window.AndroidApp = {
  sesionIniciada: function (t, n) { P.Movil.sesionIniciada(t, n); },
  sesionCerrada: function () { P.Movil.sesionCerrada(); },
  notificacionesPermitidas: function () { return P.Movil.notifPermitidas !== false; },
  bateriaOptimizada: function () { return P.Movil.bateriaOptimizada; },
  pedirPermisoNotificaciones: function () { P.Movil.pedirNotif(); },
  pedirExcluirBateria: function () { P.Movil.pedirBateria(); },
  quitarAviso: function (id) { P.Movil.quitar(id); },
  cambiarServidor: function () { Dialogo.aviso('En la app real aquí se cambia la dirección del servidor (ahora 192.168.0.50:8085).'); },
  cambiarIdioma: function (id) { if (P.Movil.cambiarIdioma) P.Movil.cambiarIdioma(id); },
  actualizacionesPermitidas: function () { return P.Movil.instalarPermitido; },
  pedirPermisoActualizar: function () { P.Movil.pedirActualizar(); },
  fotos: function () { return true; },
  version: function () { return '1.4'; }
};
'''
movil = f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Partes Ceiba</title>
<style>
{estilos}
{style(app_html)}
</style>
<script>{guard(ayudas)}</script>
<script>{guard(tema)}</script>
</head>
<body>
{body(app_html)}
<script>{guard(puente)}</script>
{con_idioma('pt')}
<script>{guard(comun('demo_partes_tec'))}</script>
<script>{guard(app_js)}</script>
</body>
</html>
'''
escena = f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Partes · App de técnicos</title>
<meta name="claude:search" content="Vista previa interactiva de la app Android de partes de mantenimiento de un hotel, dentro de un móvil dibujado. El técnico entra con su nombre, recibe avisos de trabajos nuevos incluso con la pantalla bloqueada y los acepta, empieza y completa. Un panel lateral permite crear trabajos como el responsable y simular a otros técnicos. Funciona con datos de ejemplo.">
<style>
{estilos}
{rd(f'{D}/escena.css')}
</style>
</head>
<body>
{rd(f'{D}/escena.html')}
<script>{guard(ayudas)}</script>
{con_idioma('pt')}
<script>{guard(recurrentes)}</script>
<script>{guard(servidor)}</script>
<script>{guard(comun('demo_partes_escena'))}</script>
<script>{guard(rd(f'{D}/escena.js'))}</script>
</body>
</html>
'''
os.makedirs(f'{OUT}/app', exist_ok=True)
open(f'{OUT}/app/index.html', 'w').write(escena)
open(f'{OUT}/app/movil.html', 'w').write(movil)
print('ok', [ (p, os.path.getsize(p)) for p in [f'{OUT}/web/index.html', f'{OUT}/app/index.html', f'{OUT}/app/movil.html']])
