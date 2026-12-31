"""Flatten Bambu Lab system presets into data/profiles.json.

Usage: python3 scripts/flatten_profiles.py path/to/BambuStudio
"""
import json,os,sys
B=os.path.join(sys.argv[1],'resources/profiles/BBL')
OUT=os.path.join(os.path.dirname(__file__),'../data/profiles.json')
idx={}
for t in('machine','process','filament'):
    for r,_,fs in os.walk(f'{B}/{t}'):
        for f in fs:
            if f.endswith('.json'):
                d=json.load(open(os.path.join(r,f)))
                if isinstance(d,dict) and 'name' in d: idx[t,d['name']]=d
META={'type','name','inherits','from','setting_id','instantiation','description','include','filament_id','compatible_printers','upward_compatible_machine','url','version','is_custom_defined'}
def flat(t,n):
    d=idx[t,n]; o=flat(t,d['inherits']) if d.get('inherits') else {}
    inc=d.get('include',[]); inc=[inc] if isinstance(inc,str) else inc
    for i in inc: o.update(flat(t,i))
    o.update({k:v for k,v in d.items() if k not in META}); return o
def fid(n):
    d=idx['filament',n]; return d.get('filament_id') or (fid(d['inherits']) if d.get('inherits') else '')
P={'A2L':('Bambu Lab A2L 0.4 nozzle','A2L'),'A1':('Bambu Lab A1 0.4 nozzle','A1'),'A1 mini':('Bambu Lab A1 mini 0.4 nozzle','A1M')}
L={'0.12':'0.12mm Fine','0.16':'0.16mm Optimal','0.20':'0.20mm Standard','0.24':'0.24mm Draft','0.28':'0.28mm Extra Draft'}
L2={'A2L':{'0.12':'0.12mm High Quality','0.16':'0.16mm Standard','0.20':'0.20mm Standard','0.24':'0.24mm Standard'}} # no 0.28 preset for the A2L
F={'PLA Basic':'Bambu PLA Basic','PLA Matte':'Bambu PLA Matte','PLA Generic':'Generic PLA','PETG HF':'Bambu PETG HF','PETG Generic':'Generic PETG'}
out={}
for p,(m,s) in P.items():
    mac=flat('machine',m); e={'machine':m,'mc':mac,'process':{},'filament':{}}
    for h,n in L2.get(p,L).items():
        for q in ({'P1S':['P1P','X1C']}.get(s,[s])):
            nm=f'{n} @BBL {q}'
            if ('process',nm) in idx and m in idx['process',nm].get('compatible_printers',[]): e['process'][h]={'name':nm,'c':flat('process',nm)};break
        else: print('missing process',p,h)
    for h,n in F.items():
        c=[k[1] for k,d in idx.items() if k[0]=='filament' and (k[1]==n or k[1].startswith(n+' @')) and m in d.get('compatible_printers',[]) and d.get('instantiation')=='true']
        if c: e['filament'][h]={'name':c[0],'id':fid(c[0]),'c':flat('filament',c[0])}
        print(p,h,c)
    out[p]=e
    print(p,mac['printable_area'],mac['printable_height'],mac.get('bed_exclude_area'),mac.get('extruder_variant_list'),{h:(v['id'],len(v['c'].get('filament_extruder_variant',[]))) for h,v in e['filament'].items()})
json.dump(out,open(OUT,'w'),ensure_ascii=False,separators=(',',':'))
