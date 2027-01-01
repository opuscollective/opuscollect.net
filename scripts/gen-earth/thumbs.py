# one small picture per 1-degree square of the ESA WorldCover Sentinel-2 composite: 96 px a side, RGB+NIR
import rasterio,os,sys,time,re,numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor,ThreadPoolExecutor
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='1',VSI_CACHE='TRUE',GDAL_INGESTED_BYTES_AT_OPEN='65536',GDAL_HTTP_TIMEOUT='40')
B='/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/'
def one(k):
    n=re.search(r'_([NS]\d\d[EW]\d{3})_',k).group(1); p='/tmp/s2/%s.npy'%n
    if os.path.exists(p): return 0
    try:
        with rasterio.open(B+k) as d: a=d.read(out_shape=(4,750,750)).astype('float32')
        ok=(a[0]>0).astype('float32'); f=lambda x:cv2.resize(x,(96,96),interpolation=cv2.INTER_AREA)
        w=f(ok); np.save(p,np.stack([f(a[i]*ok)/np.maximum(w,1e-3) for i in range(4)]+[w*1000]).astype('uint16')); return 1
    except Exception as e: return str(e)[:80]
def batch(ks):
    with ThreadPoolExecutor(24) as t: return list(t.map(one,ks))
if __name__=='__main__':
    ks=[l.strip() for l in open('/tmp/keys.txt') if l.strip()]; lim=int(sys.argv[1]); ks=[k for k in ks if int(re.search(r'_([NS])(\d\d)',k).group(2))<=84 ][:lim]
    t=time.time(); c=[ks[i:i+100] for i in range(0,len(ks),100)]; bad=0;n=0
    with ProcessPoolExecutor(4) as p:
        for r in p.map(batch,c):
            n+=len(r); bad+=sum(isinstance(x,str) for x in r); print(n,bad,int(time.time()-t),[x for x in r if isinstance(x,str)][:1],flush=True)
