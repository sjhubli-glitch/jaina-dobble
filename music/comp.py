# Source of the mp3 files in this folder (not used by the game itself).
import numpy as np,subprocess
from scipy.signal import fftconvolve,lfilter,butter,sosfilt
SR=32000;rng=np.random.default_rng(5)
RAT=[1,9/8,5/4,3/2,5/3]
hz=lambda d:261.63*RAT[d%5]*2.**(d//5)
R=None
class Mix:
    def __init__(s,sec): s.n=int(sec*SR);s.t=int(6*SR);s.d=np.zeros((s.n+s.t,2));s.w=np.zeros((s.n+s.t,2))
    def add(s,x,t,v=1,pan=0,send=.3):
        i=int(t*SR)
        if i<0:x=x[-i:];i=0
        x=x[:max(0,len(s.d)-i)]
        a=(pan+1)*np.pi/4
        st=np.stack([x*np.cos(a),x*np.sin(a)],1)*v
        s.d[i:i+len(x)]+=st;s.w[i:i+len(x)]+=st*send
    def out(s,loop=True):
        k=int(2.6*SR);tt=np.arange(k)/SR;ir=np.stack([lfilter([.3],[1,-.7],rng.standard_normal(k))*np.exp(-tt*2.7)*np.minimum(1,tt/.015) for _ in 'lr'],1);ir/=np.sqrt((ir**2).sum(0))
        y=s.d+np.stack([fftconvolve(s.w[:,c],ir[:,c])[:len(s.w)] for c in(0,1)],1)*.9
        if loop:
            z=y[:s.n].copy();m=min(s.t,s.n);z[:m]+=y[s.n:s.n+m];return z
        return y
cache={}
def ks(f,sec,br,damp=.95):
    k=(round(f,2),sec,br,damp)
    if k not in cache:
        N=int(SR/f-.5);fr=SR/f-.5-N;C=(1-fr)/(1+fr)
        ex=lfilter([br],[1,br-1],rng.standard_normal(N));ex-=ex.mean()
        p=max(1,int(N*.18));ex=ex-np.roll(ex,p)                      # pluck position
        x=np.zeros(int(sec*SR));x[:N]=ex;g=.001**(1/(f*sec*damp))
        # loop filter: g*(.5+.5z^-1) and allpass for exact tuning
        b=np.convolve([.5,.5],[C,1])*g;a=np.zeros(N+3);a[0]=1;a[1]=C;a[N:N+3]-=b
        y=lfilter([1,C],a,x);y*=np.minimum(1,(len(y)-np.arange(len(y)))/900);cache[k]=y/abs(y).max()
    return cache[k]
def soft(x,ms):
    n=int(ms*SR/1000);x=x.copy();x[:n]*=np.linspace(0,1,n)**.7;return x
def santoor(m,f,t,v,pan=-.2,sec=2.4,send=.45):
    m.add(soft(ks(f*1.0012,sec,.32),2.5),t,v*.5,pan-.12,send);m.add(soft(ks(f*.9988,sec,.32),2.5),t+.004,v*.5,pan+.12,send)
def tan(m,f,t,v): x=soft(ks(f,5.,.22),9);m.add(x,t,v,.15,.35);m.add(soft(ks(f*1.0015,5.,.5),30),t+.02,v*.25,-.25,.4)
def tone(f,sec,dec,ph=0): t=np.arange(int(sec*SR))/SR;return np.sin(2*np.pi*f*t+ph)*np.exp(-t*dec)*np.minimum(1,t/.0015)
def ge(v=1):
    t=np.arange(int(.6*SR))/SR;f=78+38*np.exp(-t*16);p=2*np.pi*np.cumsum(f)/SR
    return (np.sin(p)+.45*np.sin(2*p)*np.exp(-t*5)+.2*np.sin(3*p)*np.exp(-t*9))*np.exp(-t*7)*np.minimum(1,t/.004)
NOI=sosfilt(butter(2,[900,3600],'band',fs=SR,output='sos'),rng.standard_normal(SR))
def na():
    f=523.26;x=sum(a*tone(f*h,.4,d) for h,a,d in((1,.35,12),(2,.6,16),(3,.35,22),(4,.12,30)));n=int(.012*SR);x[:n]+=NOI[:n]*.35*np.linspace(1,0,n);return x
def tin(): return sum(a*tone(523.26*h,.8,d) for h,a,d in((1,.7,6),(2,.3,9),(3,.1,14)))
def ti():
    n=int(.07*SR);t=np.arange(n)/SR;return NOI[2000:2000+n]*np.exp(-t*70)*.8+tone(330,.07,55)*.4
def tab(m,b,t,v):
    v*=1+rng.uniform(-.08,.08);t+=rng.uniform(-.004,.004)
    if b in('dha','dhi','ge'): m.add(ge(),t,v*.9,-.08,.12)
    if b in('dha','na'): m.add(na(),t,v*.5,.12,.22)
    if b in('dhi','tin'): m.add(tin(),t,v*.5,.12,.25)
    if b in('ti','ke'): m.add(ti(),t,v*.5,.1 if b=='ti' else -.1,.15)
def manj(m,t,v): m.add(sum(a*tone(f,1.6,d) for f,a,d in((2616.3,1,3.2),(2621,.6,3.4),(5236,.3,7),(3924,.3,5))),t,v,.35,.6)
def chime(m,f,t,v,pan=0): m.add(sum(a*tone(f*h,2.2,d) for h,a,d in((1,1,2.6),(2,.35,4),(3,.12,7),(4.2,.05,11))),t,v,pan,.55)
def wind(m,notes,q,v,kind='flute',t0=0,pan=.05,send=.5):
    n=int(sum(b for _,b in notes)*q*SR);F=np.zeros(n);A=np.zeros(n);V=np.zeros(n);i=0;last=hz(5);pos=0
    for d,b in notes:
        j=min(n,int((pos+b)*q*SR));L=j-i
        if d is None: F[i:j]=last
        else:
            f=hz(d+5);new=last!=f
            F[i:j]=f
            if b>=1.5 and L>SR//4: F[i:i+int(.07*SR)]=f*9/8 if rng.random()<.5 else f      # kan (grace note)
            e=np.interp(np.arange(L)/L,[0,.15,.6,1],[.8,1,.92,.72]);e[:int(.03*SR)]*=.78;A[i:j]=e
            if b>=1.5: V[i:j]=np.clip((np.arange(L)/L-.3)*2.5,0,1)
            last=f
        i=j;pos+=b
    def sm(x,tau): a=np.exp(-1/(tau*SR));return lfilter([1-a],[1,-a],x-x[0])+x[0]
    f=np.exp(sm(sm(np.log(F),.018),.014));A=sm(sm(A,.03),.02);V=sm(V,.08);t=np.arange(n)/SR
    f=f*2**((V*(14 if kind=='flute' else 20)*np.sin(2*np.pi*5*t+.6*np.sin(.7*t))+3*np.sin(2*np.pi*.9*t))/1200);p=2*np.pi*np.cumsum(f)/SR
    if kind=='flute':
        x=np.sin(p)+.34*A*np.sin(2*p)+.16*A*np.sin(3*p)+.05*np.sin(4*p)
        br=sosfilt(butter(2,[1200,5000],'band',fs=SR,output='sos'),rng.standard_normal(n))*.035;x=(x+br)*A*(1+.05*V*np.sin(2*np.pi*5*t))
    else:
        x=np.zeros(n)
        for h in range(1,14):
            g=1/h**.6*(np.exp(-((h*f-1250)/700)**2)+.45*np.exp(-((h*f-2700)/900)**2)+.22);x+=g*np.sin(h*p+h)*(h*f<14000)
        x=x*A*.55
    m.add(x,t0,v,pan,send)
def pad(m,deg,t,L,v):
    n=int(L*1.35*SR);tt=np.arange(n)/SR;e=np.interp(tt,[0,L*.35,L*.8,L*1.35],[0,1,.9,0])
    for d in deg:
        for c,pa in((-2,-.6),(2,.6)):
            f=hz(d)*2**(c/1200);x=sum(np.sin(2*np.pi*f*h*tt+h*c)/h**2.2 for h in range(1,5));m.add(x*e,t,v*.5,pa,.5)
CH={0:[0,2,3],3:[-2,1,3],4:[-1,0,2]}
def chk(l,b): s=sum(x[1] for x in l);assert abs(s-b)<1e-9,(s,b)
def tanp(m,q,bars,v,bpb=4):
    for b in range(bars):
        for k,d in enumerate((-2,0,0,-5)): tan(m,hz(d),(b*bpb+k*bpb/4)*q,v*(1.15 if k==3 else 1))
def bars(txt):  # one bar per '|', each token degree:beats , '-' = rest
    o=[]
    for i,bar in enumerate(txt.split('|')):
        z=[((R if a[0]=='-' and a[1:2]==':' else int(a.split(':')[0])),float(a.split(':')[1])) for a in bar.split()]
        assert abs(sum(x[1] for x in z)-4)<1e-9,(i,bar);o+=z
    return o
P={}
def mk_home():
    q=60/66;m=Mix(64*q);tanp(m,q,16,.2)
    for b,c in enumerate([0,0,4,3,0,4,3,0,4,4,3,3,0,3,4,0]): pad(m,CH[c],b*4*q,4*q,.035)
    wind(m,bars('2:3 1:1|2:1.5 3:.5 2:1 1:1|0:3 1:1|-1:1 1:1 1:2|2:1.5 3:.5 4:2|5:2 4:1 3:1|3:1.5 2:.5 1:2|2:3 -:1|4:1 5:1 6:2|5:1.5 4:.5 5:2|4:1 3:1 4:.5 3:.5 2:1|3:3 -:1|2:1.5 3:.5 2:1 1:1|1:1 2:1 1:2|-1:1 0:1 1:.5 0:.5 -1:1|0:3 -:1'),q,.17)
    for b in range(0,16,2): manj(m,b*4*q,.014)
    for b in range(16):
        n=CH[[0,0,4,3,0,4,3,0,4,4,3,3,0,3,4,0][b]]
        for k,i in enumerate((0,1,2,1)): santoor(m,hz(n[i]+5),(b*4+k+.5)*q,.075)
    return m
def mk_lobby():
    q=60/80;m=Mix(64*q);tanp(m,q,16,.13);ch=[0,4,3,0,0,4,3,0,4,3,4,3,0,4,3,0]
    for b,c in enumerate(ch):
        pad(m,CH[c],b*4*q,4*q,.028)
        for k in range(8): santoor(m,hz(CH[c][(0,2,1,2,0,2,1,2)[k]]+5),(b*4+k*.5)*q,.07 if k%2 else .1,.3)
        manj(m,b*4*q,.012);manj(m,(b*4+2)*q,.007)
    t=0
    for d,b in bars('2:1 3:.5 4:.5 3:1 2:1|4:1 5:.5 4:.5 3:2|1:1 2:.5 3:.5 2:1 1:1|2:1 1:.5 -1:.5 0:2|2:1 3:.5 4:.5 5:1 4:1|5:1 6:.5 5:.5 4:2|3:1 4:.5 3:.5 2:1 1:1|0:1 1:.5 -1:.5 0:2|7:1.5 6:.5 5:2|6:1 5:.5 4:.5 3:2|5:1.5 4:.5 5:1 4:1|3:1 4:.5 3:.5 1:2|2:1 3:.5 4:.5 3:1 2:1|4:1 3:.5 2:.5 4:2|3:1 2:.5 1:.5 -1:1 1:1|0:2 -:2'):
        if d is not None:
            santoor(m,hz(d+5),t*q,.3,-.1)
            if b>=2:
                for k in range(1,int(b*4)-2): santoor(m,hz(d+5),(t+.5+k*.25)*q,.07*(1-k/(b*4)),-.1,1.2)
        t+=b
    return m
def mk_lobby_t():
    q=60/80;m=Mix(16*q)
    for b in range(4):
        for k,(s,v) in enumerate([('dha',.5),('ge',.25),('na',.3),('ti',.25),('na',.3),('ke',.2),('dhi',.42),('na',.3)]): tab(m,s,(b*4+k*.5+(.03 if k%2 else 0))*q,v)
    return m
def mk_round():
    q=60/96;m=Mix(64*q);ch=[0,0,4,4,3,3,0,0,4,4,3,3,0,4,3,0]
    for b,c in enumerate(ch):
        pad(m,CH[c],b*4*q,4*q,.026)
        for x,d in((0,0),(1.5,0),(2,1),(3.5,0)): m.add(soft(ks(hz(CH[c][d]-5),1.3,.16),6),(b*4+x)*q,.24,0,.1)
        for k,(s,v) in enumerate([('dha',.3),(0,0),('na',.17),('ti',.13),('tin',.2),(0,0),('ge',.24),('na',.15)]):
            if s: tab(m,s,(b*4+k*.5+(.03 if k%2 else 0))*q,v)
        for k in range(8): santoor(m,hz(CH[c][(0,1,2,1,0,1,2,1)[k]]+5),(b*4+k*.5)*q,.055 if k%4 else .085,.35,1.6)
        manj(m,b*4*q,.009)
    t=0
    for d,b in bars('2:.5 3:.5 2:1 1:.5 2:.5 0:1|2:.5 3:.5 4:1 3:2|4:.5 5:.5 4:1 3:.5 4:.5 2:1|4:1 3:.5 2:.5 4:2|3:.5 4:.5 3:1 2:.5 3:.5 1:1|3:1 2:.5 1:.5 3:2|2:.5 1:.5 0:1 1:.5 2:.5 3:1|2:1 1:.5 -1:.5 0:2|5:.5 6:.5 5:1 4:.5 5:.5 3:1|5:1 6:.5 7:.5 5:2|6:.5 5:.5 4:1 3:.5 4:.5 3:1|4:1 3:.5 2:.5 1:2|2:.5 3:.5 4:1 5:.5 4:.5 3:1|4:.5 3:.5 2:1 4:2|3:.5 2:.5 1:1 2:.5 1:.5 -1:1|0:2 -:2'):
        if d is not None: santoor(m,hz(d+5),(t+(.03 if t%1 else 0))*q,.27,-.1,2)
        t+=b
    return m
def mk_round_t():
    q=60/96;m=Mix(16*q)
    pat='dha ti ti na ge na ti na dha ti ge na tin na ke na'.split()
    for b in range(4):
        for k in range(16):
            s=pat[k]
            if b==3 and k>=8: s='dha ti na dha ti na dha na'.split()[k-8]
            tab(m,s,(b*4+k*.25)*q,(.46 if k%4==0 else .24)*(1+.1*b))
        for k in range(4): santoor(m,hz((5,8,5,8)[k]+0),(b*4+k+.5)*q,.1,.3,1);manj(m,(b*4+k)*q,.013)
    return m
def mk_shaant():
    q=60/58;m=Mix(48*q);tanp(m,q,12,.2)
    for b,c in enumerate([0,0,3,3,4,4,0,0,3,4,3,0]): pad(m,CH[c],b*4*q,4*q,.036)
    wind(m,bars('2:2.5 1:.5 0:1|0:3 -:1|1:1.5 2:.5 1:2|-1:1 1:3|2:1 3:1 4:2|4:1 3:1 2:2|1:1 2:.5 1:.5 0:2|0:3 -:1|3:2 2:1 1:1|2:1 1:1 -1:2|1:2 -1:1 1:1|0:3 -:1'),q,.13)
    return m
def mk_win():
    q=60/104;m=Mix(24*q)
    for b,c in enumerate([0,4,3,0,0]):
        L=4*q*(1.6 if b==4 else 1);pad(m,CH[c],b*4*q,L,.035)
        for d in(0,1,2): santoor(m,hz(CH[c][d]+5),(b*4+d*.12)*q,.14,.3)
    for b in range(4):
        for k,(s,v) in enumerate([('dha',.45),('ti',.2),('na',.3),('dha',.3),('dhi',.36),('ti',.2),('na',.32),('na',.26)]): tab(m,s,(b*4+k*.5)*q,v)
        for k in range(4): manj(m,(b*4+k)*q,.016 if k%2==0 else .01)
    tab(m,'dha',16*q,.5)
    L=bars('0:.5 1:.5 2:1 3:.5 4:.5 5:1|4:.5 5:.5 6:1 5:2|6:.5 5:.5 4:1 3:.5 4:.5 3:1|5:.5 4:.5 5:.5 6:.5 7:2|5:4')
    wind(m,L,q,.11,'shehnai');wind(m,L,q,.07,'flute',pan=-.2)
    for k,d in enumerate((5,7,8,10,12)): chime(m,hz(d),(16+k*.33)*q,.07,-.3+.15*k)
    return m
def mk_end():
    q=60/80;m=Mix(14*q);tanp(m,q,3,.13)
    for b,c in enumerate([4,3,0]): pad(m,CH[c],b*4*q,4*q,.035)
    t=0
    for d,b in bars('4:1 5:.5 4:.5 3:1 2:1|3:1 2:.5 1:.5 2:1 1:1|0:1 2:1 3:1 5:1'):
        santoor(m,hz(d+5),t*q,.32,-.1,3);t+=b
    wind(m,[(2,3),(1,1),(1,2),(2,1),(1,1),(0,3),(R,1)],q,.08)
    return m
def master(y,rms,loop):
    n=len(y);x=np.concatenate([y]*3) if loop else y
    raw=subprocess.run(['ffmpeg','-loglevel','error','-f','f32le','-ar','32000','-ac','2','-i','-','-af','highpass=f=60,acompressor=threshold=0.25:ratio=2:attack=12:release=200,alimiter=limit=0.85:level=false:latency=true','-f','f32le','-'],input=(x*(.16/np.sqrt((x**2).mean()))).astype(np.float32).tobytes(),capture_output=True,check=True).stdout
    x=np.frombuffer(raw,np.float32).reshape(-1,2).astype(float)
    if loop:x=x[n:2*n]
    x=x*rms/np.sqrt((x**2).mean());return x*min(1,.9/abs(x).max())
if __name__=='__main__':
    for n,f,r,l in(('home',mk_home,.11,1),('lobby',mk_lobby,.11,1),('lobby_t',mk_lobby_t,.06,1),('round',mk_round,.115,1),('round_t',mk_round_t,.09,1),('shaant',mk_shaant,.095,1),('win',mk_win,.105,0),('end',mk_end,.095,0)):
        m=f();y=master(m.out(l),r,l)
        if not l:
            k=int(2*SR);e=np.where(abs(y).max(1)>.003)[0][-1]+1;y=y[:e];y[-k:]*=np.linspace(1,0,k)[:,None]
        np.save(n+'.npy',y);x=y.mean(1);T=(x**2).mean()
        print(n,round(len(y)/SR,2),'pk',round(abs(y).max(),2),'rms',round(float(np.sqrt((y**2).mean())),3),{f'{a}-{b}':round(float(10*np.log10((sosfilt(butter(4,[a,b],"band",fs=SR,output="sos"),x)**2).mean()/T)),1) for a,b in((50,200),(200,500),(500,1000),(1000,3000),(3000,12000))})
