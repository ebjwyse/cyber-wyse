import json, subprocess, os, sys
R='/home/claude/reel/rec/'
def build(slug, out, lead=0.0):
    d=R+slug+'/'; fr=json.load(open(d+'frames.json'))
    lines=[]
    for i,(fn,ts) in enumerate(fr):
        dur = (fr[i+1][1]-ts) if i+1 < len(fr) else 0.6
        lines.append(f"file '{d}{fn}'\nduration {max(dur,0.001):.4f}\n")
    lines.append(f"file '{d}{fr[-1][0]}'\n")
    open(d+'list.txt','w').write(''.join(lines))
    tmp=out.replace('.mp4','.tmp.mp4')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','concat','-safe','0','-i',d+'list.txt','-vf','scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0a0a0c,fps=30,format=yuv420p','-c:v','libx264','-crf','18','-preset','veryfast','-r','30',tmp],check=True)
    os.replace(tmp,out)
if __name__=='__main__':
    for s in sys.argv[1:]: build(s, R+s+'.mp4'); print('built', s)
