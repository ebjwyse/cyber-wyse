import json, subprocess, os, sys
from PIL import Image
R='/home/claude/reel/'; O=R+'scenes4/'; os.makedirs(O, exist_ok=True)
FPS=30; ENC=['-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-r',str(FPS)]
T,X=1.8,0.45
RUN={i['slug'] for i in json.load(open(R+'items4.json'))}
TRIM={'rust':10.0}
def run(args, out):
    tmp=out.replace('.mp4','.tmp.mp4'); r=subprocess.run(['ffmpeg','-y','-loglevel','error']+args+ENC+[tmp])
    if r.returncode: raise SystemExit('ffmpeg failed '+out)
    os.replace(tmp,out)
def dur(f): return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f]))
def card(png, d, out):
    run(['-framerate',str(FPS),'-i',png,'-vf',f'format=yuv420p,loop=-1:1,trim=duration={d},setpts=N/{FPS}/TB,fade=t=in:st=0:d=0.35,fade=t=out:st={d-0.35}:d=0.35'], out)
def title_then(slug, src_args, src_filter, S, out):
    total=T+S-X
    fc=(f"[0:v]format=yuv420p,loop=-1:1,trim=duration={T},setpts=N/{FPS}/TB,fps={FPS}[a];[1:v]{src_filter},format=yuv420p,fps={FPS},trim=duration={S},setpts=PTS-STARTPTS[b];"
        f"[a][b]xfade=transition=fade:duration={X}:offset={T-X},fade=t=in:st=0:d=0.25,fade=t=out:st={total-0.35:.3f}:d=0.35[v]")
    run(['-framerate',str(FPS),'-i',R+'cards/t-'+slug+'.png']+src_args+['-filter_complex',fc,'-map','[v]'], out)
def item(slug, out):
    if slug in RUN:
        f=R+(f'rec/{slug}-both.mp4' if slug=='anchor' else f'rec/{slug}.mp4'); S=TRIM.get(slug, dur(f))
        title_then(slug, ['-i',f], 'null', S, out)
    elif slug=='wc26':
        title_then(slug, ['-loop','1','-framerate',str(FPS),'-t','3.5','-i',R+'raw/wc26.jpg'], 'null', 3.5, out)
    else:
        f=R+f'raw2/{slug}-0.jpg'; H=Image.open(f).height; S=3.8; D=max(0,min(260,H-1080))
        title_then(slug, ['-loop','1','-framerate',str(FPS),'-t',str(S),'-i',f], f"crop=1920:1080:0:'{D}*(1-cos(PI*t/{S}))/2'", S, out)
items={i['slug']:i for i in json.load(open(R+'items4.json'))}
NAMES={'agents':'agents-and-governance','trust':'trust-and-evaluation','security':'security','local':'local-ai','builds':'builds-and-experiments'}
for a in (sys.argv[1:] or list(NAMES)):
    lst=[O+f'a-{a}.mp4']; card(R+f'cards/a-{a}.png',3.0,lst[0])
    for it in sorted([i for i in items.values() if i['area']==a], key=lambda i:-int(i['num'])):
        out=O+f"i-{it['slug']}.mp4"; item(it['slug'], out); lst.append(out)
    outro=O+'outro.mp4'
    if not os.path.exists(outro): card(R+'cards/outro.png',4.5,outro)
    lst.append(outro); open(R+f'list4-{a}.txt','w').write(''.join(f"file '{p}'\n" for p in lst))
    final=f'/home/claude/cyber-wyse-real-work-{NAMES[a]}.mp4'
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',R+f'list4-{a}.txt','-c','copy',final],check=True)
    print('VIDEO',a,round(dur(final),1),flush=True)
