import hashlib,json,os,re,subprocess,sys
from pathlib import Path
import shutil,tempfile

root=Path('pages-review/experiencia')
staging=Path(sys.argv[1])
release='tasman-web-optimized-v1'
def digest(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def run(*args): return subprocess.check_output(args,text=True)
def probe(p):
    data=json.loads(run('ffprobe','-v','error','-show_streams','-show_format','-of','json',str(p)))
    v=next(s for s in data['streams'] if s['codec_type']=='video')
    a=[(s['codec_name'],s['sample_rate'],s['channels'],s['duration']) for s in data['streams'] if s['codec_type']=='audio']
    return v,a,data['format']['duration']
def audio(p):
    return run('ffmpeg','-v','error','-i',str(p),'-map','0:a','-c','copy','-f','streamhash','-hash','sha256','-')
def checked_replace(path,pattern,new):
    s,n=re.subn(pattern,new,path.read_text())
    assert n==1,(path,n)
    path.write_text(s)
media=json.loads((root/'media-release.json').read_text())
public=json.loads((root/'public-manifest.json').read_text())
expected={'vadeo':'6a78a968455b14a6','storm':'b00de2fa3073fc9b','cargo':'278cd9ed28520ae4','trailer':'3fee0b93010d1ffb','interior':'f93e391253970578','intro':'d3eeb5eb5b686606','xtrek':'0477550516af9fd9'}
assert {k:v['sha256'][:16] for k,v in media['clips'].items()}==expected,'Approved source media changed'
stats={}
with tempfile.TemporaryDirectory() as td:
    for name,entry in media['clips'].items():
        src=root/entry['file']
        assert digest(src)==entry['sha256'],f'LFS media unavailable or changed: {src}'
        if name in {'intro','xtrek'}: continue
        tmp=Path(td)/(name+'.mp4')
        subprocess.run(['ffmpeg','-v','error','-nostdin','-y','-threads','2','-i',str(src),'-map','0:v:0','-map','0:a','-map_metadata','0','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-threads:v','2','-fps_mode','passthrough','-video_track_timescale','12288','-c:a','copy','-movflags','+faststart',str(tmp)],check=True)
        v0,a0,d0=probe(src);v1,a1,d1=probe(tmp)
        for key in ('width','height','r_frame_rate','avg_frame_rate','nb_frames','duration'):
            assert v0[key]==v1[key],(name,key,v0[key],v1[key])
        assert a0==a1 and d0==d1 and audio(src)==audio(tmp),name
        assert v1['codec_name']=='h264' and v1['pix_fmt']=='yuv420p' and v1['profile'] in ('High','Main','Constrained Baseline'),name
        assert tmp.stat().st_size < src.stat().st_size * .5,name
        sha=digest(tmp); dest=f'media/{name}.{sha[:16]}.mp4'
        shutil.copyfile(tmp,root/dest)
        public['files'].pop(entry['file'],None)
        entry.update(file=dest,sha256=sha)
        public['files'][dest]=sha
        stats[name]=dict(before=src.stat().st_size,after=tmp.stat().st_size,sha256=sha,file=dest)
(root/'experience.js').write_text((staging/'experience.js').read_text())
checked_replace(root/'experience.js',r'media-sources\.js\?v=[^\x27\x22]+',f'media-sources.js?v={release}')
checked_replace(root/'index.html',r'experience\.js\?v=[^\x27\x22]+',f'experience.js?v={release}')
(root/'media-release.json').write_text(json.dumps(media,ensure_ascii=False,indent=2)+'\n')
(root/'media-sources.js').write_text('export const mediaSources = '+json.dumps(media['clips'],ensure_ascii=False,indent=2)+';\n')
public.update(release=release,clips=media['clips'])
for p in ['experience.js','index.html','media-release.json','media-sources.js']:
    public['files'][p]=digest(root/p)
(root/'public-manifest.json').write_text(json.dumps(public,ensure_ascii=False,indent=2)+'\n')
(staging/'report.json').write_text(json.dumps(stats,indent=2)+'\n')
print(json.dumps(stats,indent=2),flush=True)
