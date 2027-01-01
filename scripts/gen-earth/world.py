"""The whole Earth at 32768 px (zoom 6, 512 px tiles) from the one-degree pictures; then its tiles for zoom 2 to 5, and zoom 6 near the nine cities."""
import sys,os,math,glob,re; sys.path.insert(0,'/tmp')
import numpy as np,cv2
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
from sat import *
OUT,Q=sys.argv[1],int(sys.argv[2]); P=96; TOP,BOT=84,-61
N=32768
LAT=np.degrees(np.arctan(np.sinh(np.pi*(1-2*(np.arange(N)+.5)/N)))); MX0=((np.arange(N)+.5)/N*360*P-.5).astype('float32')
ICE=np.array([232,238,243],'float32')
def strip(j):
    W=np.load('/tmp/world.npy',mmap_mode='r+'); r=slice(j*512,j*512+512); lat=LAT[r]
    top=min(TOP,math.ceil(lat.max()+.2)); bot=max(BOT,math.floor(lat.min()-.2))
    if top<=bot: W[r]=ICE if lat.mean()<0 else OCEAN; return
    A=np.zeros((5,(top-bot)*P,360*P),'uint16')
    for la in range(bot,top):
        for lo in range(-180,180):
            f=f"/tmp/s2/{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}.npy"
            if os.path.exists(f): A[:,(top-la-1)*P:(top-la)*P,(lo+180)*P:(lo+181)*P]=np.load(f)
    ok=A[4].astype('float32')/1000; w=water(A,ok); d=cv2.GaussianBlur(w,(0,0),1.6); k=np.maximum(np.clip((d-.72)/.27,0,1)**1.3*w,1-ok)[...,None]
    im=(tone(A[:3])*(1-k)+OCEAN*k).astype('float32'); del A,ok,w,d,k
    my=((top-lat)*P-.5).astype('float32')
    for q in range(4):
        s=slice(q*8192,q*8192+8192); mx,yy=np.meshgrid(MX0[s],my); W[r,s]=np.clip(np.concatenate([cv2.remap(im[:,c0:c0+9000],mx-c0,yy,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) for c0 in [max(0,int(MX0[s][0])-20)]])+.5,0,255).astype('uint8')
    if lat.min()<-60:
        f=np.clip((-64-lat)/6,0,1)[:,None,None]; W[r]=(W[r]*(1-f)+ICE*f).astype('uint8')
CITY=[(33.5186,-86.8104),(33.749,-84.388),(40.7128,-74.006),(34.0522,-118.2437),(47.6062,-122.3321),(51.5074,-.1278),(48.8566,2.3522),(-1.2921,36.8219),(35.6762,139.6503)]
if __name__=='__main__':
    np.lib.format.open_memmap('/tmp/world.npy',mode='w+',dtype='uint8',shape=(N,N,3)).flush()
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as p: list(p.map(strip,range(64)))
    W=np.load('/tmp/world.npy',mmap_mode='r')
    near=set()
    for la,lo in CITY:
        x=(lo+180)/360*64; y=(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*64
        near|={(int(x+i),int(y+j)) for i in (-1.5,-.5,.5,1.5) for j in (-1.5,-.5,.5,1.5)}
    im=np.asarray(W); tot={}
    for z in (6,5,4,3,2):
        if z<6: im=np.concatenate([cv2.resize(np.ascontiguousarray(im[i*2048:i*2048+2048]),(im.shape[1]//2,1024),interpolation=cv2.INTER_AREA) for i in range(im.shape[0]//2048)])  if im.shape[0]>=2048 else im
        def sv(xy):
            x,y=xy; t=im[y*512:y*512+512,x*512:x*512+512]
            if z==6 and xy not in near: return 0
            if z>3 and np.abs(t.astype('float32')-OCEAN).max()<14: return 0
            p=f'{OUT}/{z}/{x}'; os.makedirs(p,exist_ok=True); Image.fromarray(t).save(f'{p}/{y}.avif',quality=Q,speed=6); return os.path.getsize(f'{p}/{y}.avif')
        with ThreadPoolExecutor(4) as t: s=[v for v in t.map(sv,[(x,y) for x in range(2**z) for y in range(2**z)]) if v]
        print(z,len(s),sum(s)//1024,'KB',flush=True)
    v=np.asarray(W[::16,::16]); Image.fromarray(v).save('/tmp/worldview.jpg',quality=88)
