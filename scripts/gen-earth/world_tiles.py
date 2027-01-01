"""Second pass: Antarctica from Natural Earth's outline (the composite stops at 60 S), then every tile to zoom 6."""
import json,math,os,sys; sys.path.insert(0,'/tmp')
import numpy as np,cv2
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
from sat import OCEAN
OUT,Q=sys.argv[1],int(sys.argv[2]); N=32768
W=np.load('/tmp/world.npy',mmap_mode='r+')
Y=lambda la:(1-math.asinh(math.tan(math.radians(max(-85.05,la))))/math.pi)/2*N
y0=int(Y(-59.5)); M=np.zeros(((N-y0)//4,N//4),'uint8')
for poly in json.load(open('/tmp/ant.json')):
    cv2.fillPoly(M,[np.array([[(lo+180)/360*N/4,(Y(la)-y0)/4] for lo,la in poly[0]],'int32')],255)
M=cv2.GaussianBlur(M,(0,0),2)
for a in range(0,M.shape[0],256):
    m=cv2.resize(M[a:a+256],None,fx=4,fy=4)[...,None]/255.; W[y0+a*4:y0+a*4+m.shape[0]]=(OCEAN*(1-m)+np.array([226,233,239])*m).astype('uint8')
W.flush(); im=np.asarray(W)
for z in (6,5,4,3,2):
    if z<6: im=np.concatenate([cv2.resize(np.ascontiguousarray(im[i*2048:i*2048+2048]),(im.shape[1]//2,1024),interpolation=cv2.INTER_AREA) for i in range(im.shape[0]//2048)])
    def sv(xy):
        x,y=xy; t=im[y*512:y*512+512,x*512:x*512+512]; p=f'{OUT}/{z}/{x}/{y}.avif'
        if z>3 and np.abs(t.astype('int16')-OCEAN.astype('int16')).max()<14: return 0
        os.makedirs(os.path.dirname(p),exist_ok=True); Image.fromarray(t).save(p,quality=Q,speed=7); return os.path.getsize(p)
    with ThreadPoolExecutor(4) as t: s=[v for v in t.map(sv,[(x,y) for x in range(2**z) for y in range(2**z)]) if v]
    print(z,len(s),sum(s)//1024,'KB',flush=True)
