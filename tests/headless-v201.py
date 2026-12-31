#!/usr/bin/env python3
"""Armwrestling Sim v2.0.1 — Carga masiva tolerante."""
import os, sys, time, subprocess, json
from playwright.sync_api import sync_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS='/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS,exist_ok=True)
fails=[]
def check(cond,msg):
 print(('OK   ' if cond else 'FAIL ')+msg)
 if not cond: fails.append(msg)

EXACT=[
 '1,Ismael Pons Ferrer,39,25.5 P,1.81 m,84 kg',
 '2,Luis Lozano Rubio,30,25.2 D,1.78 m,79 kg',
 '3,Gerard Núñez Vega,36,25.1 P,1.85 m,88 kg',
 '4,Adrián Cortés Fuentes,58,24.9 M,1.76 m,82 kg',
 '7,Luis Acosta Rubio,37,24.4 D,1.87 m,91 kg'
]
EXPECTED=[
 ['Ismael Pons Ferrer',39,181,84],
 ['Luis Lozano Rubio',30,178,79],
 ['Gerard Núñez Vega',36,185,88],
 ['Adrián Cortés Fuentes',58,176,82],
 ['Luis Acosta Rubio',37,187,91]
]
def dec(s):
 # Convierte los decimales de las medidas conservando las comas separadoras.
 return s.replace('25.5','25,5').replace('25.2','25,2').replace('25.1','25,1').replace('24.9','24,9').replace('24.4','24,4').replace('1.81','1,81').replace('1.78','1,78').replace('1.85','1,85').replace('1.76','1,76').replace('1.87','1,87')

def variant(sep, decimal=False):
 return chr(10).join(sep.join(dec_fields(l) if decimal else l.split(',')) for l in EXACT)

def dec_fields(l):
 return [dec(x) for x in l.split(',')]

variants={
 'coma':'\n'.join(EXACT),
 'punto y coma':variant(';'),
 'tabulador':variant('\t'),
 'barra vertical':variant(' | '),
 'web':'\n'.join(f"{c[0]}. {c[1]} · {c[2]} años · " + ' · '.join(dec(x) for x in c[3:]) for c in (l.split(',') for l in EXACT)),
 'decimales con coma':'\n'.join(','.join(dec_fields(l)) for l in EXACT),
 'decimales y coma con espacio':'\n'.join(', '.join(dec_fields(l)) for l in EXACT),
 'decimales y punto y coma':variant(';',True),
 'cabecera':'#,'+'Nombre,Edad,IMC,Altura,Peso\n'+'\n'.join(EXACT),
 'cabecera reordenada':'Nombre;Peso;Altura;Edad\n'+'\n'.join(f'{n};{w};{h};{a}' for n,a,h,w in EXPECTED),
 'sin unidades':'\n'.join(f'{n},{a},{h},{w}' for n,a,h,w in EXPECTED),
}
# Quitar numeración de cabecera: ambas formas se prueban.

srv=subprocess.Popen([sys.executable,'-m','http.server','8821'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try:
 with sync_playwright() as p:
  b=p.chromium.launch()
  ctx=b.new_context(viewport={'width':1440,'height':900},timezone_id='Atlantic/Canary',locale='es-ES')
  pg=ctx.new_page()
  errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
  pg.on('dialog',lambda d:d.accept())
  pg.goto('http://127.0.0.1:8821/'); pg.wait_for_timeout(1000)
  check(pg.inner_text('.ver').strip().startswith('v2.'),'badge v2.0.2')
  pg.click('[data-view=setup]'); pg.wait_for_timeout(200)
  pg.click('#btn-open-bulk'); pg.wait_for_timeout(200)

  def paste(txt):
   pg.fill('#bulk-text',txt)
   return pg.evaluate("""() => {
     const r=window.ABulk.parse(document.querySelector('#bulk-text').value,{defSex:document.querySelector('#bulk-def-sex').value});
     return r;
   }""")

  for label,txt in variants.items():
   r=paste(txt)
   data=[[x['data']['name'],x['data']['age'],x['data']['height'],x['data']['weight']] for x in r['rows']]
   check(not r['errors'] and data==EXPECTED and all(x['data']['sex']=='M' and not x['sexGiven'] for x in r['rows']),
         f'{label}: 0 errores y datos correctos' + ('' if not r['errors'] and data==EXPECTED else f' -> {data}, {r["errors"]}'))
   check(pg.locator('#bulk-preview .bulk-detected tbody tr').count()==5, f'{label}: vista previa de 5 competidores')

  pg.select_option('#bulk-def-sex','F')
  r=paste('\n'.join(EXACT))
  check(not r['errors'] and all(x['data']['sex']=='F' for x in r['rows']),'campo 24.9 M no cambia el sexo por defecto')

  r=paste('1,Ana Gil,30,24.9 M,170,65,M\n2,Luis Paz,33,25 P,180,80,Hombre\n3,Eva Sol,28,23 D,168,60,Mujer\n4,Juan Rey,40,26 P,182,90')
  check(not r['errors'] and [x['data']['sex'] for x in r['rows']]==['M','M','F','F'],'sexo explícito y sexo por defecto')

  compare=pg.evaluate("""() => {
    const out=[];
    for(const code of ['25,5 P','24,9 M','24,4 D']){
      const a=ABulk.parse('1. Ana Gil · 30 años · '+code+' · 1,70 m · 65 kg',{defSex:'M'});
      const b=ABulk.parse('1,Ana Gil,30,'+code+',170,65',{defSex:'M'});
      const canon=r=>JSON.stringify(r.rows[0]&&Object.fromEntries(Object.entries(r.rows[0].data).sort())); out.push(canon(a)===canon(b));
    }
    return out;
  }""")
  check(all(compare),'campo P/M/D igual que en el formato web')

  r=paste('1,Ismael Pons Ferrer,1.81 m,84 kg\n2. Luis Lozano Rubio · 1,78 m · 79 kg\n3) Gerard Núñez Vega;185 cm;88 kg;25,1 P')
  check(not r['errors'] and len(r['rows'])==3 and all(x['data']['age']==29 for x in r['rows']) and len(r['warnings'])==3,'líneas sin edad ni campo opcional: se importan con avisos')
  color=pg.locator('#bulk-preview .bulk-warnings').evaluate("e=>getComputedStyle(e).color")
  check(color=='rgb(252, 211, 77)','avisos amarillos en la vista previa')

  r=paste('1,39,25.5 P,1.81 m,84 kg\n2,Sin Medidas,39\n3,Ana Gil,1.70 m')
  check(len(r['errors'])==2 and len(r['rows'])==1 and r['rows'][0]['data']['name']=='Ana Gil','solo rechaza líneas sin nombre o sin medidas deducibles')

  r=paste(pg.evaluate('() => ABulk.templateCSV()'))
  check(not r['errors'] and len(r['rows'])==4,'plantilla CSV completa compatible')

  # Prefijar un competidor previo para comprobar el reemplazo sin perder a Alba.
  pg.select_option('#bulk-def-sex','M')

  # Añadir un perfil anterior.
  pg.select_option('#bulk-mode','append'); pg.uncheck('#bulk-auto-tourney')
  paste('Anterior Competidor,180,80,30' + chr(10) + 'Alba,F,170,66,26')
  pg.click('#btn-bulk-import'); pg.wait_for_timeout(400)
  alba=pg.evaluate("() => {const a=AApp.getState().profiles.find(p=>p.protected || p.name==='Alba'); return a?JSON.stringify(a):null}")
  check(alba is not None,'Alba existe antes de importar')

  pg.click('[data-view=setup]')
  pg.click('#btn-open-bulk')
  pg.select_option('#bulk-mode','replace')
  pg.check('#bulk-auto-tourney')
  paste('\n'.join(EXACT))
  pg.locator('#bulk-preview').scroll_into_view_if_needed()
  pg.wait_for_timeout(200)
  txt=pg.inner_text('#bulk-preview')
  check(all(n in txt for n,_,_,_ in EXPECTED) and 'error' not in txt.lower(),'vista previa muestra los nombres correctos sin errores')
  check(pg.evaluate('document.documentElement.scrollWidth-window.innerWidth')<=0,'hscroll: 0')
  pg.locator('#dlg-bulk').screenshot(path=os.path.join(SHOTS,'v201-bulk-import-ok.png'))

  pg.click('#btn-bulk-import'); pg.wait_for_timeout(700)
  st=pg.evaluate("""() => {
    const s=AApp.getState();
    return {profiles:s.profiles.map(p=>p.name),data:s.profiles.filter(p=>!p.protected).map(p=>[p.name,p.age,p.height,p.weight]),
      alba: (()=>{const a=s.profiles.find(p=>p.protected||p.name==='Alba');return a?JSON.stringify(a):null})(),
      tourney:s.tourney};
  }""")
  check(alba is not None and st['alba']==alba,'Reemplazar lista conserva a 🔒 Alba intacta')
  check('Anterior Competidor' not in st['profiles'] and all(any(e==d for d in st['data']) for e in EXPECTED),'importación real con datos correctos')
  t=st['tourney']
  names=list((t or {}).get('names',{}).values())
  check(bool(t) and all(n in names for n,_,_,_ in EXPECTED),'torneo automático creado con los competidores importados')
  check(not errors,f'0 errores JS: {errors}')
  b.close()
finally:
 srv.terminate()
print(f'RESULTADO v2.0.1: {len(fails)} fallos')
sys.exit(1 if fails else 0)
