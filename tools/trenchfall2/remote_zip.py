"""List or extract selected members of a remote zip over HTTP range requests.
remote_zip.py URL --list [regex]   |   remote_zip.py URL --get regex outdir"""
import sys,re,io,time,zipfile,urllib.request,os
class HTTPFile(io.RawIOBase):
    B=1<<20
    def __init__(s,u):
        s.u=u;s.pos=0;s.c={};r=s._o({'Range':'bytes=0-0'})
        if r.status!=206: raise SystemExit('no range support')
        s.n=int(r.headers['Content-Range'].split('/')[1]);s.got=0
    def _o(s,h):
        for i in range(6):
            try: return urllib.request.urlopen(urllib.request.Request(s.u,headers={'User-Agent':'asset-fetch/1.0',**h}),timeout=40)
            except Exception as e: err=e;time.sleep(1+i)
        raise err
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.pos
    def seek(s,o,w=0):s.pos=o if w==0 else (s.pos+o if w==1 else s.n+o);return s.pos
    def _b(s,i):
        if i not in s.c:
            a=i*s.B;b=min(s.n,a+s.B)-1;d=s._o({'Range':f'bytes={a}-{b}'}).read();s.got+=len(d)
            if len(s.c)>12:s.c.pop(next(iter(s.c)))
            s.c[i]=d
        return s.c[i]
    def read(s,n=-1):
        if n<0:n=s.n-s.pos
        out=b''
        while n>0 and s.pos<s.n:
            i,o=divmod(s.pos,s.B);d=s._b(i)[o:o+n];out+=d;s.pos+=len(d);n-=len(d)
        return out
    def readinto(s,b):
        d=s.read(len(b));b[:len(d)]=d;return len(d)
f=HTTPFile(sys.argv[1]);z=zipfile.ZipFile(f);rx=re.compile(sys.argv[3] if len(sys.argv)>3 else '.',re.I)
m=[i for i in z.infolist() if rx.search(i.filename) and not i.is_dir()]
if sys.argv[2]=='--list':
    for i in m:print(f'{i.compress_size/1e6:7.2f}MB {i.filename}')
else:
    root=os.path.realpath(sys.argv[4])
    for i in m:
        p=os.path.realpath(os.path.join(root,i.filename))
        if not p.startswith(root+os.sep):continue
        if os.path.exists(p) and os.path.getsize(p)==i.file_size:continue
        os.makedirs(os.path.dirname(p),exist_ok=True);open(p,'wb').write(z.read(i))
print(len(m),'files',round(sum(i.compress_size for i in m)/1e6,1),'MB; transferred',round(f.got/1e6,1),'MB')
