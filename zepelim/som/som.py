# monta a narração no tempo certo, mede a boca quadro a quadro e compõe a música
import numpy as np,soundfile as sf,json
from scipy.signal import butter,sosfilt,sosfiltfilt
SR=48000;FPS=24
N=['abre','aneis','vigas','gas','pano','pecas','helio','voo','fim']
ANTES=[.55,.45,.35,.35,.4,.35,.4,.5,.5];DEPOIS=[.35,.95,.75,.6,.85,.9,.7,2.3,1.5]
t=0;ini=[];partes=[];fala0=[]
from scipy.signal import resample_poly
for n,a,d in zip(N,ANTES,DEPOIS):
    x,sr=sf.read(f'som/f_pm_alex_{n}.wav');y=resample_poly(x,2,1)
    e=np.abs(y)>.01;i0=np.argmax(e);i1=len(y)-np.argmax(e[::-1]);y=y[max(0,i0-600):i1+2400]
    ini.append(t);fala0.append(t+a);partes.append((int((t+a)*SR),y));t+=a+len(y)/SR+d
T=np.ceil(t*FPS)/FPS;L=int(T*SR);voz=np.zeros(L)
for i,y in partes:voz[i:i+len(y)]+=y[:L-i]
voz*=.9/np.abs(voz).max()
# boca: energia da fala (200-4000 Hz) e timbre (agudo = boca larga, grave = redonda)
bp=lambda x,a,b:sosfiltfilt(butter(3,[a,b],'band',fs=SR,output='sos'),x)
q=int(T*FPS);h=SR//FPS
env=lambda x:np.array([np.sqrt((x[max(0,int((k+.5)*h)-1000):int((k+.5)*h)+1000]**2).mean()) for k in range(q)])
e=env(bp(voz,250,3500));e/=np.percentile(e[e>.01],92);b=np.clip(e,0,1.15)**.75
b=np.where(b<.1,0,b);lo=env(bp(voz,250,750));hi=env(bp(voz,1500,3200));w=np.clip(.5+.38*np.log10((hi+1e-4)/(lo+1e-4))+.35,0,1)
k=np.array([.2,.6,.2]);b=np.convolve(b,k,'same');w=np.convolve(w,np.ones(5)/5,'same')
b=np.where(b<.035,0,b)
open('trilha.txt','w').write(' '.join(str(int(round(x*1000))) for x in ini+[T])+'\n'+' '.join(str(int(np.clip(x*100,0,110))) for x in b)+'\n'+' '.join(str(int(x*100)) for x in w)+'\n')
json.dump({'ini':ini,'fala':fala0,'T':T,'dur':[len(y)/SR for _,y in partes]},open('som/tempos.json','w'))
# música própria: dedilhado alegre (corda pinçada), baixo e assobio leve
BPM=104;s8=60/BPM/2;rng=np.random.default_rng(4);mus=np.zeros((L+SR*3,2))
def corda(f,d,br=.5):
    n=int(d*SR);p=int(SR/f);buf=rng.uniform(-1,1,p);buf=np.convolve(buf,np.ones(5)/5,'same');o=np.zeros(n)
    for i in range(0,n,p):
        m=min(p,n-i);o[i:i+m]=buf[:m];buf=.996*(br*buf+(1-br)*np.roll(buf,1))
    return o*np.exp(-np.arange(n)/SR*2.2)
def sino(f,d):
    u=np.arange(int(d*SR))/SR;return (np.sin(2*np.pi*f*u)+.35*np.sin(2*np.pi*f*4*u)*np.exp(-u*18)+.15*np.sin(2*np.pi*f*2*u))*np.exp(-u*5.5)
def toca(x,t0,g,pan):
    i=int(t0*SR)
    if i>=len(mus):return
    x=x[:len(mus)-i];mus[i:i+len(x),0]+=x*g*(1-pan);mus[i:i+len(x),1]+=x*g*pan
m=lambda n:440*2**((n-69)/12)
AC=[[48,60,64,67,72],[45,57,60,64,69],[41,57,60,65,69],[43,55,59,62,67]]  # C Am F G
MEL=[[76,None,79,None,76,74,72,None],[72,None,76,None,74,72,69,None],[69,72,None,74,None,72,69,None],[71,None,74,None,79,None,74,None]]
bar=0;tt=0
while tt<T:
    ac=AC[bar%4]
    for i,j in enumerate([1,3,2,4,1,3,2,4]):toca(corda(m(ac[j]),1.1),tt+i*s8+rng.uniform(0,.008),.17,.35 if i%2 else .62)
    for i in (0,4):
        u=np.arange(int(.9*SR))/SR;toca(np.sin(2*np.pi*m(ac[0])*u)*np.exp(-u*3.2)+.3*np.sin(4*np.pi*m(ac[0])*u)*np.exp(-u*5),tt+i*s8,.28,.5)
    if bar%8>=2:
        for i,n in enumerate(MEL[bar%4]):
            if n:toca(sino(m(n),.9),tt+i*s8,.085,.56)
    for i in range(8):
        n=int(.05*SR);r=rng.normal(0,1,n)*np.exp(-np.arange(n)/SR*90);r=np.diff(r,prepend=0);toca(r,tt+i*s8,.03 if i%2 else .05,.45)
    bar+=1;tt+=8*s8
mus=mus[:L]
# efeitos: martelo, tecido, gás, motores
fx=np.zeros((L,2))
def poe(x,t0,g,pan=.5):
    i=int(t0*SR);x=x[:max(0,L-i)];fx[i:i+len(x),0]+=x*g*(1-pan);fx[i:i+len(x),1]+=x*g*pan
def clinque(f):
    u=np.arange(int(.35*SR))/SR;return sum(a*np.sin(2*np.pi*f*r*u)*np.exp(-u*d) for a,r,d in((1,1,16),(.6,2.76,24),(.4,5.4,40)))
def sopro(d,a,b,at=.3):
    n=int(d*SR);x=sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),rng.normal(0,1,n));u=np.linspace(0,1,n);return x*np.minimum(u/at,1)*np.minimum((1-u)/.35,1)
fim=ini[1:]+[T]
for s,a,z in zip(N,ini,fim):
    d=z-a
    if s in('aneis','vigas'):
        for k in np.arange(a+.3,z-.2,.5*2):poe(clinque(1500+200*(int(k*2)%3)),k,.05,.3+.4*(int(k*3)%2))
    if s=='aneis':
        for k in range(13):poe(sopro(.35,90,260,.1),a+.35+k*(d*.84)/13+.38,.22)
    if s=='gas':
        for k in range(12):
            u=np.arange(int(.16*SR))/SR;poe(np.sin(2*np.pi*(240+k*16)*u*(1+u*2.2))*np.exp(-u*22),a+.3+k*d*.55/12+.1,.16)
    if s=='pano':poe(sopro(d*.45,500,3000,.4),a+.2,.05);poe(sopro(d*.4,2500,8000,.4),a+d*.52,.03)
    if s=='pecas':
        for f in(.27,.52,.84):poe(sopro(.3,80,300,.05),a+d*f,.35);poe(clinque(900),a+d*f+.04,.06)
    if s=='helio':poe(sopro(d*.8,3000,9000,.2),a+.5,.035)
    if s in('voo','fim'):
        u=np.arange(int(d*SR))/SR;x=sum(np.sin(2*np.pi*46*r*u+r)/r for r in range(1,9))*(1+.25*np.sin(2*np.pi*11.5*u));en=np.minimum(u/1.5,1) if s=='voo' else .45*np.ones_like(u);poe(sosfilt(butter(2,500,fs=SR,output='sos'),x)*en,a,.035)
# a música abaixa quando ele fala
ve=np.sqrt(np.convolve(voz**2,np.ones(9600)/9600,'same'));duck=1-.62*np.clip(ve/.06,0,1);duck=np.convolve(duck,np.ones(7200)/7200,'same')
fade=np.minimum(1,np.minimum(np.arange(L)/SR/.4,(L-np.arange(L))/SR/1.6))
mix=voz[:,None]*.95+mus*(duck*fade)[:,None]*.9+fx*(.55+.45*duck)[:,None]*fade[:,None]
mix=np.tanh(mix*1.05)/1.05;sf.write('som/som.wav',mix,SR)
print('T',T,'quadros',q,[round(x,2) for x in ini],'boca media',b.mean(),'larga',w.min(),w.max(),'pico',np.abs(mix).max(),'rms voz/musica',voz[voz!=0].std(),(mus[:,0]*duck).std())
