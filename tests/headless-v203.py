#!/usr/bin/env python3
"""Armwrestling Sim v2.0.3 — el cinturón es solo del campeón del torneo."""
import os, sys, time, subprocess, json, copy
from playwright.sync_api import sync_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS='/workspace/armwrestling-sim-shots'
os.makedirs(SHOTS,exist_ok=True)
fails=[]
def check(cond,msg):
 print(('OK   ' if cond else 'FAIL ')+msg,flush=True)
 if not cond: fails.append(msg)

srv=subprocess.Popen([sys.executable,'-m','http.server','8823'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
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
  pg.goto('http://127.0.0.1:8823/'); pg.wait_for_timeout(800)
  check(pg.inner_text('.ver').strip().startswith('v2.'),'badge v2.0.3')

  def click(sel):
   pg.locator(sel).first.dispatch_event('click')

  def tournament(edition, champ=None, alba=False):
   # Simular atletas recuperados para poder disputar otro torneo con el mismo campeón.
   pg.evaluate("() => {const m=AApp.getState().medSusp; Object.keys(m).forEach(k=>delete m[k]);}")
   pg.click('[data-view=setup]'); pg.click('#btn-open-bulk')
   pg.select_option('#bulk-mode','replace')
   pg.check('#bulk-auto-tourney')
   pg.select_option('#bulk-t-format','single')
   pg.fill('#bulk-t-edition',edition)
   lines=['Ismael Pons Ferrer;1,81;84;39','Luis Lozano Rubio;1,78;79;30']
   if alba: lines=['Alba;F;1,70;66;26','Luis Lozano Rubio;1,78;79;30']
   pg.fill('#bulk-text','Nombre;Altura;Peso;Edad\n'+'\n'.join(lines))
   if alba:
    pg.fill('#bulk-text','Alba;170 cm;66 kg;26 años;F\nLuis Lozano Rubio;178 cm;79 kg;30 años')
   pg.click('#btn-bulk-import'); pg.wait_for_timeout(500)
   pg.click('[data-view=tourney]')
   if champ: force(champ)
   click('#btn-sim-all')
   pg.wait_for_function("() => AApp.getState().tourney && AApp.getState().tourney.done && AApp.getState().tourney.recordedInHof",timeout=30000)
   pg.wait_for_timeout(400)
   unforce()
   return snapshot()

  def force(name):
   pg.evaluate("""name => {
     if (!window.__origSim) window.__origSim=ASim.simulateMatch;
     ASim.simulateMatch=function(a,b,o){
       let r;
       for(let i=0;i<30;i++){
         r=window.__origSim(a,b,o);
         if(r.summary.winnerName===name) return r;
       }
       const idx=a.name===name?0:1;
       const s=r.summary;
       s.winner=idx; s.loser=1-idx;
       s.winnerName=[a,b][idx].name; s.loserName=[a,b][1-idx].name;
       s.scores=idx===0?[3,0]:[0,3];
       return r;
     };
   }""",name)

  def unforce():
   pg.evaluate("() => {if(window.__origSim) ASim.simulateMatch=window.__origSim;}")

  def snapshot():
   return pg.evaluate("""() => {
    const s=AApp.getState(), t=s.tourney;
    const champ=t&&t.champion?t.names[t.champion]:null;
    const prof=n=>s.profiles.find(p=>p.name===n);
    const person=n=>{
      const p=prof(n)||{}, c=p.career||{}, k=n?AElo.normName(n):'', e=s.elo[k];
      return {wins:c.wins||0,losses:c.losses||0,titles:c.titles||0,elo:e?e.rating:1000,eloMatches:e?e.matches:0};
    };
    const h=champ?AHof.getH2H(s.h2h,champ,'Alba'):null;
    return JSON.parse(JSON.stringify({
      champ,belt:s.reigningBelt,hof:s.hof,maxDefenses:s.records&&s.records.maxBeltDefenses,
      fights:s.fights.map(f=>({id:f.id,context:f.context,winnerName:f.winnerName})),
      c:person(champ),a:person('Alba'),h2h:h?h.total:0,
      albaExists:!!prof('Alba')
    }));
   }""")

  def exhibition(winner):
   pg.click('[data-view=tourney]')
   before=snapshot()
   force(winner)
   pg.click('#btn-challenge-alba')
   fo=pg.inner_text('#faceoff-body')
   pg.click('#btn-fo-start')
   pg.click('#btn-skip-end')
   pg.wait_for_function("n => {const s=AApp.getState();return s.fights.length===n && s.activeMatch && s.activeMatch.committed;}",arg=len(before['fights'])+1,timeout=30000)
   pg.wait_for_timeout(400)
   unforce()
   ctxfight=pg.inner_text('#sb-context')
   pg.click('[data-view=tourney]')
   after=snapshot()
   label='gana Alba' if winner=='Alba' else 'gana el campeón'
   check(after['fights'][0]['winnerName']==winner,label+': resultado registrado')
   check(after['belt']==before['belt'] and after['belt']['holder']==before['champ'],label+': cinturón y defensas sin cambios')
   check(after['maxDefenses']==before['maxDefenses'],label+': récord de defensas sin cambios')
   check(after['hof']['history']==before['hof']['history'],label+': historial de campeones HOF sin cambios')
   medals=lambda s:{k:[v.get('titles',0),v.get('silver',0),v.get('bronze',0)] for k,v in s['hof']['players'].items() if v.get('titles') or v.get('silver') or v.get('bronze')}
   check(medals(after)==medals(before) and after['c']['titles']==before['c']['titles'] and after['a']['titles']==before['a']['titles'],label+': títulos sin cambios')
   check(len(after['hof']['challenges'])==len(before['hof']['challenges'])+1,label+': registro propio de desafíos')
   if winner=='Alba':
    check(after['a']['wins']==before['a']['wins']+1 and after['c']['losses']==before['c']['losses']+1,label+': récord actualizado')
   else:
    check(after['c']['wins']==before['c']['wins']+1 and after['a']['losses']==before['a']['losses']+1,label+': récord actualizado')
   check(after['h2h']==before['h2h']+1 and after['a']['eloMatches']==before['a']['eloMatches']+1 and after['c']['eloMatches']==before['c']['eloMatches']+1 and after['a']['elo']!=before['a']['elo'],label+': H2H y ELO actualizados')
   check('exhibición' in fo.lower() and 'no vale título' in ctxfight.lower(),label+': cara a cara y combate indican exhibición')
   return after

  pg.click('[data-view=setup]'); pg.click('#btn-open-bulk')
  pg.uncheck('#bulk-auto-tourney')
  pg.fill('#bulk-text','Alba;F;1,70;66;26')
  pg.click('#btn-bulk-import'); pg.wait_for_timeout(500)
  check(snapshot()['albaExists'],'Alba importada')

  first=tournament('Edición #1','Ismael Pons Ferrer')
  champ=first['champ']
  check(champ=='Ismael Pons Ferrer' and first['belt']['holder']==champ,'primer torneo entrega el cinturón')
  second=tournament('Edición #2',champ)
  check(second['belt']['holder']==champ and second['belt']['defenses']==1,'segundo torneo cuenta como una defensa real')

  exhibition('Alba')
  after=exhibition(champ)

  podium=pg.inner_text('.podium-banner')
  chron=pg.inner_text('.chronicle-card')
  card=pg.inner_text('.alba-card')
  check(champ in podium and champ in chron and 'exhibición' in chron,'podio y crónica mantienen al campeón')
  check('No se juega el cinturón' in card,'tarjeta aclara que no se juega el cinturón')
  check('Desafío por el título' not in pg.content() and 'SUPERCOMBATE POR EL TÍTULO' not in pg.content(),'sin textos de desafío por el título')
  pg.click('[data-view=hof]')
  check(pg.locator('#hof-belt-host .belt-holder').inner_text().strip()==champ,'Salón de la Fama muestra al campeón del torneo')
  check(pg.evaluate("() => {const c=ABroadcast.buildChronicle(AApp.getState().tourney);return c.champion===AApp.getState().reigningBelt.holder && ABroadcast.generatePosterDataURL(c).startsWith('data:image/png');}"),'póster PNG del campeón')

  check(pg.evaluate("""() => {
    const s=AApp.getState(), b=s.reigningBelt;
    return AHof.updateBelt(b,'Alba',b.holder,'D','Desafío por el título vs 🔒 Alba')===b;
  }"""),'HOF ignora cualquier intento de cambiar el cinturón por una exhibición')

  # Datos guardados por versiones anteriores.
  clean=pg.evaluate("async () => await ADb.exportAll()")
  def legacy(data):
   d=copy.deepcopy(data); m=d['meta']
   label='Desafío por el título vs 🔒 Alba'
   m['reigningBelt']={'holder':'Alba','defenses':2,'arm':'D','sinceTs':int(time.time()*1000),'lastDefenseTs':int(time.time()*1000),'lastVictim':champ,'lastContext':label}
   m['records']['maxBeltDefenses']={'defenses':2,'by':'Alba','arm':'D','ts':int(time.time()*1000)}
   for c in m['hof']['challenges']: c.pop('exhibition',None)
   if m['tourney'].get('albaChallenge'): m['tourney']['albaChallenge'].pop('exhibition',None)
   for f in d['fights']:
    if f.get('isAlbaChallenge'):
     f['context']=label; f.pop('isAlbaChallenge',None); f.pop('exhibition',None)
   return d

  old=legacy(clean)
  pg.evaluate("async d => await ADb.importAll(d)",old)
  pg.reload(); pg.wait_for_timeout(1000)
  mig=snapshot()
  check(mig['belt'] and mig['belt']['holder']==champ and mig['belt']['defenses']==1,'cargar datos antiguos devuelve el cinturón y recalcula defensas')
  check(mig['maxDefenses']==second['maxDefenses'] or (mig['maxDefenses'] and mig['maxDefenses']['by']==champ and mig['maxDefenses']['defenses']==1),'cargar datos antiguos recalcula el récord de defensas')
  check(mig['albaExists'] and [f['id'] for f in mig['fights']]==[f['id'] for f in after['fights']],'migración conserva a Alba y todos sus combates')
  check(len(mig['hof']['challenges'])==2 and mig['hof']['players']==after['hof']['players'],'migración conserva los desafíos y el HOF')
  stored=pg.evaluate("async () => await ADb.exportAll()")
  check(stored['meta']['reigningBelt']['holder']==champ and not any('Desafío por el título' in f['context'] for f in stored['fights']),'migración guardada en IndexedDB')

  # El campeón ganaba el reto y sumaba una defensa falsa; después se jugó otro torneo con el mismo campeón.
  old2=legacy(clean)
  old2['meta']['reigningBelt']={'holder':champ,'defenses':3,'arm':'D','sinceTs':1,'lastDefenseTs':2,'lastVictim':'Luis Lozano Rubio','lastContext':'Edición #2'}
  pg.click('[data-view=setup]')
  pg.set_input_files('#inp-import-json',{'name':'legacy.json','mimeType':'application/json','buffer':json.dumps(old2).encode()})
  pg.wait_for_timeout(1000)
  imp=snapshot()
  check(imp['belt'] and imp['belt']['holder']==champ and imp['belt']['defenses']==1,'importar JSON recalcula defensas aunque el último torneo fuera posterior al reto')
  check(imp['maxDefenses'] and imp['maxDefenses']['by']==champ and imp['maxDefenses']['defenses']==1,'importar JSON corrige el récord de defensas')

  pg.click('[data-view=setup]')
  pg.set_input_files('#inp-import-json',{'name':'legacy-alba.json','mimeType':'application/json','buffer':json.dumps(old).encode()})
  pg.wait_for_timeout(1000)
  imp=snapshot()
  check(imp['belt']['holder']==champ and imp['albaExists'] and len(imp['fights'])==len(old['fights']),'importar JSON con Alba campeona restaura el cinturón sin borrar combates')

  pg.reload();pg.wait_for_timeout(800)
  again=snapshot()
  check(again['belt']==imp['belt'] and again['maxDefenses']==imp['maxDefenses'],'recargar no vuelve a alterar los datos migrados')

  # Captura con el cinturón y la tarjeta de exhibición.
  pg.click('[data-view=tourney]')
  pg.wait_for_timeout(300)
  # Mostrar ambos elementos juntos en una captura de la pestaña.
  box=pg.evaluate("""() => {
    const top=document.querySelector('#tourney-belt-host').getBoundingClientRect();
    const bottom=document.querySelector('.alba-card').getBoundingClientRect();
    return {x:Math.max(0,top.left+scrollX-12),y:Math.max(0,top.top+scrollY-12),width:top.width+24,height:bottom.bottom-top.top+24};
  }""")
  pg.screenshot(path=os.path.join(SHOTS,'v203-alba-exhibition.png'),clip=box,full_page=True)
  hs=pg.evaluate('document.documentElement.scrollWidth-window.innerWidth')
  check(hs<=0,f'hscroll: {hs}')

  # Alba sí conserva el cinturón si gana un torneo completo.
  won=tournament('Edición #3','Alba',True)
  check(won['champ']=='Alba' and won['belt']['holder']=='Alba','Alba obtiene el cinturón si gana el torneo')
  pg.reload();pg.wait_for_timeout(800)
  check(snapshot()['belt']['holder']=='Alba','Alba conserva el cinturón legítimamente ganado tras recargar')

  check(not errors,f'0 errores JS: {errors}')
  hs=pg.evaluate('document.documentElement.scrollWidth-window.innerWidth')
  check(hs<=0,f'hscroll final: {hs}')
  b.close()
finally:
 srv.terminate()
print(f'RESULTADO v2.0.3: {len(fails)} fallos')
sys.exit(1 if fails else 0)
