"""index.json: what tiles exist. Every one to zoom 6; whole boxes [x0,y0,x1,y1) past it."""
import os,sys,json
R=sys.argv[1]; low,boxes={},{}
for z in sorted(int(d) for d in os.listdir(R) if d.isdigit()):
    T={(int(x),int(y[:-5])) for x in os.listdir(f'{R}/{z}') for y in os.listdir(f'{R}/{z}/{x}')}
    if z<=6: low[z]=sorted(f'{x}_{y}' for x,y in T); continue
    left=set(T); B=[]
    while left:
        x0,y0=min(left); x1=x0
        while (x1+1,y0) in left: x1+=1
        y1=y0
        while all((x,y1+1) in left for x in range(x0,x1+1)): y1+=1
        b={(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)}; left-=b; B.append([x0,y0,x1+1,y1+1])
    boxes[z]=B
json.dump({'low':low,'boxes':boxes},open(R+'/index.json','w'),separators=(',',':')); print({z:len(b) for z,b in boxes.items()},os.path.getsize(R+'/index.json'))
