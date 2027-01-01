"""Shared: colour and water treatment for the Sentinel-2 composite (reflectance x 10000, B04 B03 B02 B08)."""
import numpy as np,cv2
OCEAN=np.array([12,29,50],'float32')
def tone(a):  # a: 3,h,w reflectance*1e4 -> h,w,3 float 0..255: shadows opened, snow and desert kept from burning out
    r=np.maximum(a.astype('float32')/1e4-0.008,0); y=(1-np.exp(-r*5.2))/(1-np.exp(-.5*5.2)); y=np.clip(y,0,1)**.80*255
    y=np.moveaxis(y,0,-1); g=y.mean(-1,keepdims=True); return np.clip(g+(y-g)*1.08,0,255)
def water(a,ok):  # 1 where open water or nothing was recorded
    n=a[3].astype('float32'); gr=a[1].astype('float32'); return (((n<700)&(gr>n*1.02))|(ok<.5)).astype('float32')
def sea(rgb,w,sigma): # open water far from a shore becomes one calm ocean; rivers, lakes and shores stay as they are
    d=cv2.GaussianBlur(w,(0,0),sigma) if sigma>=.6 else w
    k=np.clip((d-.72)/.27,0,1)**1.3*w; return rgb*(1-k[...,None])+OCEAN*k[...,None]
