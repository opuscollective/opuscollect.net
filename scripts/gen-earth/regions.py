"""Cuts the nine test cities into map tiles: 512 px, Web Mercator. Bands get smaller and sharper toward the centre."""
import sys,os; sys.path.insert(0,'/tmp')
import rasterio,numpy as np,cv2,math,io,json
from PIL import Image
from concurrent.futures import ThreadPoolExecutor,ProcessPoolExecutor
from rasterio.windows import Window
from sat import *
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='4',VSI_CACHE='TRUE',GDAL_NUM_THREADS='2')
CITY={'bhm':(33.5186,-86.8104),'atl':(33.749,-84.388),'nyc':(40.7128,-74.006),'lax':(34.0522,-118.2437),'sea':(47.6062,-122.3321),'lon':(51.5074,-.1278),'par':(48.8566,2.3522),'nbo':(-1.2921,36.8219),'tyo':(35.6762,139.6503)}
KEYS={k.split('_v200_')[1][:7]:k.strip() for k in open('/tmp/keys.txt') if 'v200_' in k}
BANDS=[(8,(7,8),4.6,1.0),(10,(9,10),1.15,1.0),(12,(11,12),.27,1.0),(13,(13,),.11,1.0)]
OUT=sys.argv[1]; Q=int(sys.argv[2])
X=lambda lng,z:(lng+180)/360*2**z
Y=lambda lat,z:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**z
LAT=lambda y,z:np.degrees(np.arctan(np.sinh(np.pi*(1-2*y/2**z))))
def name(la,lo): return f"{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}"
def mosaic(w,s,e,n,ppd):
    W,H=int(round((e-w)*ppd)),int(round((n-s)*ppd)); A=np.zeros((4,H,W),'float32'); jobs=[(la,lo) for la in range(math.floor(s),math.ceil(n)) for lo in range(math.floor(w),math.ceil(e))]
    def one(j):
        la,lo=j; k=KEYS.get(name(la,lo))
        if not k: return
        x0,x1,y0,y1=max(w,lo),min(e,lo+1),max(s,la),min(n,la+1)
        px0,px1=int(round((x0-w)*ppd)),int(round((x1-w)*ppd)); py0,py1=int(round((n-y1)*ppd)),int(round((n-y0)*ppd))
        if px1<=px0 or py1<=py0: return
        with rasterio.open('/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/'+k) as d:
            N=d.width
            A[:,py0:py1,px0:px1]=d.read(window=Window((x0-lo)*N,(la+1-y1)*N,(x1-x0)*N,(y1-y0)*N),out_shape=(4,py1-py0,px1-px0),resampling=rasterio.enums.Resampling.average if ppd<6000 else rasterio.enums.Resampling.bilinear)
    with ThreadPoolExecutor(12) as t: list(t.map(one,jobs))
    return A
def merc(x0,y0,x1,y1,z):
    w,e=x0/2**z*360-180,x1/2**z*360-180; n,s=LAT(y0,z),LAT(y1,z); pw,ph=(x1-x0)*512,(y1-y0)*512
    ppd=pw/(e-w); pad=4/ppd; A=mosaic(w-pad,s-pad,e+pad,n+pad,ppd)
    lat=LAT(y0+(np.arange(ph)+.5)/512,z); my=((n+pad-lat)*ppd-.5).astype('float32'); mx=(np.arange(pw)+4).astype('float32')
    MX,MY=np.meshgrid(mx,my); B=np.stack([cv2.remap(A[i],MX,MY,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) for i in range(4)])
    return B
def paint(B,z,lat):
    ok=(B[0]>0).astype('float32'); w=water(B,ok); m=156543*math.cos(math.radians(lat))/2**(z+1); f=max(1,int(600/m/6)); h,wd=w.shape
    small=cv2.resize(w,(max(1,wd//f),max(1,h//f)),interpolation=cv2.INTER_AREA); d=cv2.resize(cv2.GaussianBlur(small,(0,0),2600/m/f),(wd,h))
    k=np.clip((d-.72)/.27,0,1)**1.3*w; k=np.maximum(k,1-ok); rgb=tone(B[:3]); return rgb*(1-k[...,None])+OCEAN*k[...,None]
def save(img,z,x,y):
    p=f'{OUT}/{z}/{x}'; os.makedirs(p,exist_ok=True); Image.fromarray(np.clip(img+.5,0,255).astype('uint8')).save(f'{p}/{y}.avif',quality=Q,speed=6); return os.path.getsize(f'{p}/{y}.avif')
def city(c):
    la,lo=CITY[c]; tot={}
    for z,zs,half,_ in BANDS:
        hy=half*math.cos(math.radians(la))*(.9 if z>=12 else 1); lowest=min(zs)
        x0,x1=int(X(lo-half,lowest)),int(X(lo+half,lowest))+1; y0,y1=int(Y(la+hy,lowest)),int(Y(la-hy,lowest))+1; k=2**(z-lowest)
        img=paint(merc(x0*k,y0*k,x1*k,y1*k,z),z,la).astype('float32')
        if z==8 and os.path.exists('/tmp/world.npy'):
            W=np.load('/tmp/world.npy',mmap_mode='r'); s=2**(8-6); wx=W[y0*k//s*512:y1*k//s*512,x0*k//s*512:x1*k//s*512] if (x0*k)%s==0 and (y0*k)%s==0 and (x1*k)%s==0 and (y1*k)%s==0 else None
            if wx is None:
                gx,gy=np.meshgrid((np.arange(img.shape[1])+.5)/4+x0*k*128-.5,(np.arange(img.shape[0])+.5)/4+y0*k*128-.5); a,b=int(gy[0,0])-2,int(gx[0,0])-2; sub=np.asarray(W[a:int(gy[-1,-1])+4,b:int(gx[-1,-1])+4]).astype('float32'); wx=cv2.remap(sub,(gx-b).astype('float32'),(gy-a).astype('float32'),cv2.INTER_LINEAR)
            else: wx=cv2.resize(np.asarray(wx).astype('float32'),(img.shape[1],img.shape[0]),interpolation=cv2.INTER_LINEAR)
            H,Wd=img.shape[:2]; r=lambda n:np.clip(np.minimum(np.arange(n),np.arange(n)[::-1])/380,0,1); m=np.minimum.outer(r(H),r(Wd)); m=(m*m*(3-2*m))[...,None]; img=img*m+wx*(1-m)
        for zz in sorted(zs,reverse=True):
            f=2**(z-zz); im=img if f==1 else cv2.resize(img,(img.shape[1]//f,img.shape[0]//f),interpolation=cv2.INTER_AREA); n=0
            X0,Y0=x0*2**(zz-lowest),y0*2**(zz-lowest)
            for j in range(im.shape[0]//512):
                for i in range(im.shape[1]//512): n+=save(im[j*512:j*512+512,i*512:i*512+512],zz,X0+i,Y0+j)
            tot[zz]=(im.shape[0]*im.shape[1]//512//512,n//1024)
    return c,tot
if __name__=='__main__':
    cs=sys.argv[3].split(',')
    with ProcessPoolExecutor(3) as p:
        for r in p.map(city,cs): print(*r,sum(v[1] for v in r[1].values())//1024,'MB',flush=True)
