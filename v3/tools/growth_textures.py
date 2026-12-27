"""The pictures of the Moss & vines painter (v3/js/growth3d.js, Mr D 2026-12-27), made from CC0 scans of real plants.

  python3 v3/tools/growth_textures.py <folder with the scans>

The folder holds the five Sketchfab downloads (CREDITS.md, "Moss & vines"), each renamed to the first six characters of its id:
c5fab9.glb (Fern Moss), ef418b.glb (Apple Moss), f136f7.glb (Rose Moss), f51b74.glb (Boston Ivy), b1d89a.glb (Wisteria).
Needs numpy, scipy and Pillow. Writes v3/assets/env/growth_moss_{fern,cushion,star}.jpg and growth_vines.png.

A moss carpet = hundreds of looks down on one scanned clump, each turned, tilted and scaled by its own dice, laid over each other by
real height and wrapped at the edges, then shaded where it is deep and evened out so no spot stands out as a landmark.
The vine picture = row 1 the scanned leaves in green, row 2 as they are in autumn, below two sides of the wisteria flower and its leaf."""
import io, json, os, struct, sys
import numpy as np
from multiprocessing import Pool
from PIL import Image
from scipy import ndimage as nd
SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'env')
Image.MAX_IMAGE_PIXELS=None
def load(p):
    b=open(os.path.join(SRC,p+'.glb'),'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]
    T={5121:np.uint8,5123:np.uint16,5125:np.uint32,5126:np.float32}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); c=C[a['type']]; t=T[a['componentType']]; s=np.dtype(t).itemsize*c; st=v.get('byteStride',s)
        if st==s: return np.frombuffer(B,t,a['count']*c,o).reshape(-1,c)
        return np.lib.stride_tricks.as_strided(np.frombuffer(B,np.uint8,offset=o),(a['count'],st),(1*st,1))[:,:s].copy().view(t).reshape(-1,c)
    def img(i,mode='RGB'):
        im=j['images'][j['textures'][i]['source']]; v=j['bufferViews'][im['bufferView']]; return np.asarray(Image.open(io.BytesIO(B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert(mode))
    mats=[]
    for m in j['materials']:
        q=m.get('pbrMetallicRoughness',{}); t=q.get('baseColorTexture'); 
        if t is None: t=m.get('extensions',{}).get('KHR_materials_pbrSpecularGlossiness',{}).get('diffuseTexture')
        if t is None: t=m.get('emissiveTexture')
        mats.append(None if t is None else img(t['index'],'RGBA'))
    out=[]
    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix']).reshape(4,4).T
        M=np.eye(4); x,y,z,w=nd.get('rotation',[0,0,0,1]); M[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]; M[:3,:3]*=np.array(nd.get('scale',[1,1,1])); M[:3,3]=nd.get('translation',[0,0,0]); return M
    def walk(i,P):
        nd=j['nodes'][i]; M=P@mat(nd)
        if 'mesh' in nd:
            for pr in j['meshes'][nd['mesh']]['primitives']:
                a=pr['attributes']; v=acc(a['POSITION'])@M[:3,:3].T+M[:3,3]; f=acc(pr['indices']).reshape(-1,3).astype(np.int64); out.append((v.astype(np.float32),acc(a['TEXCOORD_0']) if 'TEXCOORD_0' in a else np.zeros((len(v),2),np.float32),f,pr.get('material',0)))
        for c in nd.get('children',[]): walk(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4))
    return out,mats
def cloud(p,k=3,skip=lambda v,m:False):
    """points sampled on the faces: xyz, rgb"""
    P,mats=load(p); X=[];K=[];rng=np.random.default_rng(1)
    for v,uv,f,m in P:
        if skip(v,m) or mats[m] is None: continue
        t=mats[m]; H,W=t.shape[:2]
        for i in range(k):
            r=rng.random((len(f),2)); r[r.sum(1)>1]=1-r[r.sum(1)>1]; a=(1-r.sum(1))[:,None]; b=r[:,:1]; c=r[:,1:]
            X.append((v[f[:,0]]*a+v[f[:,1]]*b+v[f[:,2]]*c).astype(np.float32)); q=uv[f[:,0]]*a+uv[f[:,1]]*b+uv[f[:,2]]*c
            K.append(t[(q[:,1]%1*H).astype(int)%H,(q[:,0]%1*W).astype(int)%W])
    return np.concatenate(X),np.concatenate(K)
def splat(X,K,S,view='y',box=None,pad=1.04):
    """ortho picture looking down -axis: rgba, depth"""
    ax={'y':(0,2,1),'z':(0,1,2),'x':(2,1,0)}[view]; a,b,d=X[:,ax[0]],X[:,ax[1]],X[:,ax[2]]
    if box is None: ca,cb=(a.min()+a.max())/2,(b.min()+b.max())/2; h=max(np.ptp(a),np.ptp(b))/2*pad
    else: ca,cb,h=box
    x=((a-ca)/h*.5+.5)*S; y=((b-cb)/h*.5+.5)*S
    if view!='y': y=S-y
    x=x.astype(int); y=y.astype(int); ok=(x>=0)&(x<S)&(y>=0)&(y<S); i=(y*S+x)[ok]; d=d[ok]; o=np.argsort(d,kind='stable'); im=np.zeros((S*S,4),np.uint8); z=np.full(S*S,-np.inf,np.float32); k=K[ok][o].copy(); k[:,3]=255; im[i[o]]=k; z[i[o]]=d[o]
    return im.reshape(S,S,4),z.reshape(S,S)

# ---- the moss carpets
S=1024
# scan, stamp half-size px range, count, squash of brown, grade (gain rgb, sat)
SP={'fern':('c5fab9',(120,200),150,(.92,1.12,1.25),.86),'cushion':('ef418b',(90,150),260,(.98,1.1,1.15),.92),'star':('f136f7',(150,230),110,(.95,1.12,1.2),.88)}
def tnoise(rng,f,oct=3):
    o=np.zeros((S,S))
    for k in range(oct):
        n=rng.random((f*2**k,)*2); o+=nd.zoom(np.pad(n,2,mode='wrap'),S/(f*2**k),order=3,mode='grid-wrap',grid_mode=True)[int(2*S/(f*2**k)):][:S,int(2*S/(f*2**k)):][:,:S]*.5**k
    return (o-o.min())/np.ptp(o)
def job(name):
    p,(a,b),n,gain,sat=SP[name]; rng=np.random.default_rng(7)
    X,K=cloud(p,4,skip=lambda v,m:len(v)<100)
    med=np.median(X,0); X=X-med; r=np.percentile(np.hypot(X[:,0],X[:,2]),97); X/=r
    kf=K.astype(np.float32); green=kf[:,1]>kf[:,0]*(.93 if name!='star' else .86); keep=green&(np.hypot(X[:,0],X[:,2])<1.15)&(X[:,1]>-.35); X,K=X[keep],K[keep]
    if name=='cushion': # leave most of the fruit stalks out of the carpet
        h=X[:,1]; ok=h<np.percentile(h,97); X,K=X[ok],K[ok]
    print(name,len(X),r,flush=True)
    lum=tnoise(rng,3); col=np.zeros((S,S,3),np.float32); Z=np.full((S,S),-9,np.float32)
    bank=[]
    for i in range(28):
        sz=int(rng.uniform(a,b)); th=rng.uniform(0,2*np.pi); tl,tm=rng.normal(0,.16,2); c,s=np.cos(th),np.sin(th); Q=X.copy(); Q[:,0]=X[:,0]*c-X[:,2]*s; Q[:,2]=X[:,0]*s+X[:,2]*c; Q[:,1]=X[:,1]+Q[:,0]*tl+Q[:,2]*tm
        sel=rng.random(len(Q))<min(1,sz*sz*4*9/len(Q)); im,z=splat(Q[sel],K[sel],sz*2,'y',(0,0,1.15))
        # fill pinholes
        hole=im[...,3]==0; w=nd.uniform_filter((~hole).astype(np.float32),3); f=hole&(w>.45); 
        if f.any():
            zz=np.where(hole,-9,z); nb=nd.maximum_filter(zz,3); idx=nd.distance_transform_edt(hole,return_distances=False,return_indices=True); im[f]=im[idx[0][f],idx[1][f]]; z[f]=z[idx[0][f],idx[1][f]]; im[f,3]=255
        bank.append((sz,im,z))
    # stratified spots so no hole and no cluster
    g=int(np.ceil(np.sqrt(n))); pts=[((i+rng.uniform(0,1))/g*S,(j+rng.uniform(0,1))/g*S) for i in range(g) for j in range(g)]; rng.shuffle(pts)
    for rnd in range(2):
      for (y,x) in pts:
        sz,im,z=bank[rng.integers(len(bank))]; 
        k=rng.integers(4); im=np.rot90(im,k); z=np.rot90(z,k)
        if rng.random()<.5: im=im[:,::-1]; z=z[:,::-1]
        yy=(np.arange(2*sz)+int(y)-sz)%S; xx=(np.arange(2*sz)+int(x)-sz)%S; ix=np.ix_(yy,xx); d=np.hypot(*np.mgrid[-1:1:2j*sz,-1:1:2j*sz])
        h=z*(sz/b)*.55-d*d*.22+rng.normal(0,.04)+lum[int(y)%S,int(x)%S]*.45; on=(im[...,3]>0)&(h>Z[ix]); t=1+rng.normal(0,.06,3)*[1,.5,1]; t*=1+rng.normal(0,.07)
        c=col[ix]; c[on]=im[on][:,:3]*t; col[ix]=c; q=Z[ix]; q[on]=h[on]; Z[ix]=q
    miss=Z<-8; print('miss',miss.mean())
    if miss.any(): idx=nd.distance_transform_edt(miss,return_distances=False,return_indices=True); col[miss]=col[idx[0][miss],idx[1][miss]]*.35; Z[miss]=np.percentile(Z[~miss],2)
    lo,hi=np.percentile(Z,[1,99.5]); Zn=np.clip((Z-lo)/(hi-lo),0,1)
    ao=np.zeros((S,S))
    for sg in(4,12,30): ao+=np.clip((nd.gaussian_filter(Zn,sg,mode='wrap')-Zn)*2.4,-.35,.75)
    col*=np.clip(1.06-ao*.55,.22,1.3)[...,None]
    # even out: no spot of the tile may stand out as a landmark
    L=col.mean(2); bl=np.stack([nd.gaussian_filter(col[...,i],70,mode='wrap') for i in range(3)],2); col*=(bl.mean((0,1))/bl)**.8
    col*=np.array(gain); m=col.mean(2,keepdims=True); col=m+(col-m)*sat; col*=88/col.mean()
    Image.fromarray(np.clip(col,0,255).astype(np.uint8)).save(os.path.join(OUT,f'growth_moss_{name}.jpg'),quality=84)

# ---- the vine picture
def fill(im,z,S):
    hole=im[...,3]==0; w=nd.uniform_filter((~hole).astype(np.float32),3); f=hole&(w>.5); idx=nd.distance_transform_edt(hole,return_distances=False,return_indices=True); im[f]=im[idx[0][f],idx[1][f]]; im[f,3]=255; return im
def bleed(im):
    hole=im[...,3]<128; idx=nd.distance_transform_edt(hole,return_distances=False,return_indices=True); o=im.copy(); o[...,:3]=im[...,:3][idx[0],idx[1]]; return o
def down(im,w,h):
    a=im[...,3:]/255.; c=Image.fromarray(np.clip(bleed(im)[...,:3],0,255).astype(np.uint8)).resize((w,h),Image.LANCZOS); al=Image.fromarray(im[...,3]).resize((w,h),Image.BOX); return np.dstack([np.asarray(c),np.asarray(al)])
def grade(im,g,s,br=1.):
    c=im[...,:3].astype(np.float32)*np.array(g)*br; m=c.mean(2,keepdims=True); im=im.copy(); im[...,:3]=np.clip(m+(c-m)*s,0,255); return im
def leaves(_):
    X,K=cloud('f51b74',4,skip=lambda v,m:len(v)<100); im,z=splat(X,K,1800,'z'); im=fill(im,z,1800); l,n=nd.label(im[...,3]>0); sz=np.bincount(l.ravel()); sz[0]=0; ids=sz.argsort()[::-1][:4]; out=[]
    for i in ids:
        ys,xs=np.where(l==i); a=im[ys.min():ys.max()+1,xs.min():xs.max()+1].copy(); a[l[ys.min():ys.max()+1,xs.min():xs.max()+1]!=i]=0
        # stalk down: is the thin end at the bottom?  all tips point up in this scan
        H,W=a.shape[:2]; s=max(H,W); q=np.zeros((s,s,4),np.uint8); q[(s-H):, (s-W)//2:(s-W)//2+W]=a; out.append(q)
    return 'leaf',out
def wist(_):
    X,K=cloud('b1d89a',3,skip=lambda v,m:len(v)<100); im,z=splat(X,K,1600,'z'); im=fill(im,z,1600); l,n=nd.label(im[...,3]>0); sz=np.bincount(l.ravel()); sz[0]=0; ids=sz.argsort()[::-1][:2]; out=[]
    for i in ids:
        ys,xs=np.where(l==i); b=(slice(ys.min(),ys.max()+1),slice(xs.min(),xs.max()+1)); a=im[b].copy(); a[l[b]!=i]=0; out.append(a)
    m=X[:,0]>np.percentile(X[:,0],45); xc=[np.where(l==i)[1].mean() for i in ids]
    # the flower from its side as well
    r=ids[int(np.argmax(xc))]; ys,xs=np.where(l==r); h=max(np.ptp(X[:,0]),np.ptp(X[:,1]))/2*1.04; ca=(X[:,0].min()+X[:,0].max())/2; x0,x1=[(v/1600*2-1)*h+ca for v in(xs.min(),xs.max())]
    F=X[:,0]>x0; im2,z=splat(X[F],K[F],1600,'x',((X[F][:,2].min()+X[F][:,2].max())/2,(X[:,1].min()+X[:,1].max())/2,h)); im2=fill(im2,z,1600); l,n=nd.label(im2[...,3]>0); sz=np.bincount(l.ravel()); sz[0]=0; i=sz.argmax(); ys,xs=np.where(l==i); b=(slice(ys.min(),ys.max()+1),slice(xs.min(),xs.max()+1)); a=im2[b].copy(); a[l[b]!=i]=0; out.append(a)
    return 'w',out,xc
def rot(a,deg): 
    im=Image.fromarray(bleed(a)).rotate(deg,Image.BICUBIC,expand=True); a=np.asarray(im).copy(); ys,xs=np.where(a[...,3]>128); a=a[ys.min():ys.max()+1,xs.min():xs.max()+1]; return a
def fit(a,w,h,bottom=False,top=False):
    H,W=a.shape[:2]; k=min((w-6)/W,(h-6)/H); d=down(a,int(W*k),int(H*k)); o=np.zeros((h,w,4),np.uint8); y=3 if top else h-3-d.shape[0]; x=(w-d.shape[1])//2; o[y:y+d.shape[0],x:x+d.shape[1]]=d; return o

if __name__=='__main__':
    P=Pool(4); M=P.map_async(job,list(SP)); L=P.apply_async(leaves,(0,)); W=P.apply_async(wist,(0,))
    V=np.zeros((1024,1024,4),np.uint8)
    for i,q in enumerate(L.get()[1]):
        f=fit(q,256,256); V[256:512,i*256:i*256+256]=grade(f,(1,.95,.95),1.0,.95)
        # summer: the same leaf in green, veins and blotches kept (its own light and dark)
        g=f.copy().astype(np.float32); c=g[...,:3]; lum=c@[.3,.59,.11]; m=lum[f[...,3]>128]; n=np.clip((lum-m.mean())/(m.std()+1e-3),-2.2,2.6); red=np.clip((c[...,0]-c[...,1])/60,-.5,1.5)
        base=np.array([46,84,30],np.float32); hi=np.array([26,30,14],np.float32); g[...,:3]=np.clip(base+n[...,None]*hi*.62-red[...,None]*np.array([-3,4,2]),6,230); V[:256,i*256:i*256+256]=g.astype(np.uint8)
    _,w,xc=W.get(); fl,lf=(w[0],w[1]) if xc[0]>xc[1] else (w[1],w[0])
    V[512:,:192]=fit(fl,192,512,top=True); V[512:,192:384]=fit(w[2],192,512,top=True); V[512:,384:640]=fit(rot(lf,-22),256,512,top=True)
    V[512:,:384]=grade(V[512:,:384],(1.12,1.05,1.12),1.1,1.05); V[512:,384:640]=grade(V[512:,384:640],(.95,1.12,1.0),.95,1.1)
    Image.fromarray(bleed(V)).save(os.path.join(OUT,'growth_vines.png')); M.get()
