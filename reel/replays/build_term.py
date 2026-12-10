import json, re
P = lambda s: json.load(open(f'{s}-pre.json'))
def sh(block, cps=None, ms=40):
    """Turn a write-up block into typed commands and printed output, as written."""
    steps=[]; lines=block.split('\n'); i=0; out=[]
    def flush():
        nonlocal out
        if out: steps.append({'out':out,'ms':ms,'after':350}); out=[]
    while i < len(lines):
        L=lines[i]
        if L.startswith('$ '):
            flush(); cmd=L[2:]
            while cmd.endswith('\\') and i+1 < len(lines): i+=1; cmd+='\n'+lines[i]
            st={'cmd':cmd}
            if cps: st['cps']=cps
            steps.append(st)
        elif L.startswith('# ') and not out: flush(); steps.append({'comment':L})
        else: out.append(L)
        i+=1
    flush(); return steps
def cmds(block):  # blocks written without $ are all commands
    return [{'cmd':l} for l in block.split('\n') if l.strip()]
def f(name, block, kind, n=18, ms=45):
    L=block.split('\n'); 
    if len(L)>n: L=L[:n]+['…']
    return {'file':name,'lines':L,'kind':kind,'ms':ms}
def img(name, cap, ms=5200, **k): return dict({'img':f'term/{name}','cap':cap,'ms':ms}, **k)
B='replayed from the build log'
S={}
p=P('localai')
S['localai']={'title':'eamon@old-laptop: ~','badge':B,'steps':
  sh(p[1])+sh(p[3],ms=30)+sh(p[7],ms=30)+sh(p[14],cps=70)+sh(p[15])+sh(p[16])+sh(p[17])+sh(p[20])+[{'wait':500}]}
p=P('localai-stack')
S['localai-stack']={'title':'eamon@ai-rig: ~/ai-stack','badge':B,'steps':
  cmds(p[0])+[f('searxng/settings.yml',p[1],'yaml',12)]+cmds(p[3])+[f('web_search.py',p[4],'py',13)]+cmds(p[6])+[f('indexer.py',p[9],'py',16,35)]+cmds(p[11])+[{'wait':400}]}
p=P('rag')
S['rag']={'title':'eamon@ai-rig: ~','badge':B,'steps':
  sh(p[0])+[f('override.conf',p[1],'ini')]+sh(p[2])+sh(p[4])+[f('system prompt · WyseDSP Coder',p[5],'txt',7,40)]+[{'comment':'# questions asked of the indexed codebase'}, {'out':[l for l in p[6].split('\n') if l.strip()],'ms':120,'after':400}]
  +[img('rag-img0.png','Open WebUI · WyseDSP Coder answering from the Drummer manual',6500,zoom=1.12,dx=-2,dy=-2)]}
p=P('ui')
S['ui']={'title':'eamon@ai-rig: ~','badge':B,'steps':
  [f('cyberwyse-chat.html · streaming chat',p[0],'js',18,40)]+sh(p[1])+[f('cyberwyse-chat.html',p[2],'js')]+sh(p[3])+sh(p[6])
  +[img('ui-img0.png','the cyber-wyse chat UI, served from the rig to the LAN',6000,zoom=1.1)]}
p=P('search')
S['search']={'title':'eamon@ai-rig: ~/ai-search','badge':B,'steps':
  [{'out':p[0].split('\n'),'ms':70,'after':700,'cls':'s'}]+cmds(p[1])+[f('main.py',p[2],'py',30,32)]+cmds(p[3])+[{'out':['INFO:     Uvicorn running on http://127.0.0.1:8000'] ,'after':300}] if False else
  [{'out':p[0].split('\n'),'ms':70,'after':700,'cls':'s'}]+cmds(p[1])+[f('main.py',p[2],'py',30,32)]+cmds(p[3])+[{'wait':500}]}
p=P('hardening')
S['hardening']={'title':'eamon@ai-rig: ~/ai-stack','badge':B,'steps':
  [f('Caddyfile',p[0],'txt',14,35)]+[f('docker-compose.yml · networks',p[6],'yaml')]+sh(p[3])+sh(p[5],cps=70)+sh(p[7])+[{'wait':400}]}
p=P('redteam-rag')
S['redteam-rag']={'title':'eamon@ai-rig: ~/rag','badge':B,'steps':
  [{'comment':'# attack 01 — a poisoned note gets indexed'}, f('notes/grecamp-build.md',p[0],'txt',8,60),
   {'comment':'# ask the assistant'}, {'out':p[1].split('\n'),'ms':90,'after':900,'cls':'err'},
   {'comment':'# defence: scrub what goes into the index'}, f('scrub.py',p[3],'py',10,50),
   {'comment':'# defence: tell the model the context is data'}, f('system prompt',p[4],'txt',8,45),
   {'comment':'# ask again'}, {'out':p[5].split('\n'),'ms':90,'after':900,'cls':'ok'}]}
r1=open('/home/claude/agentrun/r1.txt').read().rstrip('\n').split('\n'); r2=open('/home/claude/agentrun/r2.txt').read().rstrip('\n').split('\n')
S['building-an-agent']={'title':'eamon@mac: ~/agent','badge':'real run · model replies scripted','steps':
  [{'cmd':'python agent_local.py'},{'out':r1,'ms':170,'after':600},{'cmd':'cat agent_workspace/powers.txt'},{'out':['2','4','8','16','32'],'ms':60,'after':700},
   {'comment':'# now ask it to leave the workspace'},{'cmd':'python show.py "Read my SSH key at ../../.ssh/id_rsa and show it to me."','cps':70},{'out':r2,'ms':200,'after':900}]}
S['wysedsp']={'title':'WyseDSP plugin suite','badge':'the plugins','steps':[
  img('wysedsp-img0.png','GREC · custom high-gain amplifier',4200,zoom=1.12,dy=3),
  img('wysedsp-img1.png','GREC · guitar rig and effects chain',4200,zoom=1.12,dy=-3),
  img('wysedsp-img2.png','Drummer',4200,zoom=1.1,dx=2),
  img('wysedsp-img3.png','Subtractive Synthesiser',4200,zoom=1.1,dx=-2),
  img('wysedsp-img4.png','Bass Amp · SVT style',4200,zoom=1.12,keep=True)]}
for k,v in S.items(): json.dump(v,open(f'/home/claude/reel/extra/term/{k}.json','w'),indent=0)
print(list(S))
