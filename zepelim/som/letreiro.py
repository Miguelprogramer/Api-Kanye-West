# Letreiros, etapas e legendas: escreve quadros RGBA crus (1600x900) na saída.
import sys,json,re,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
W,H,FPS=1600,900,24
T=json.load(open('som/tempos.json'));ini=T['ini']+[T['T']];NQ=int(round(T['T']*FPS))
def fonte(t,p=600):
    f=ImageFont.truetype('som/Fredoka.ttf',t);f.set_variation_by_axes([p,100]);return f
ESC=(24,38,66);AM=(255,190,30);VM=(214,48,36);BR=(255,255,255)
def sombra(im,r=10,dy=5,a=90):
    g=Image.new('RGBA',(im.width+4*r,im.height+4*r),(0,0,0,0));m=Image.new('L',g.size,0);m.paste(im.getchannel('A'),(2*r,2*r+dy));m=m.filter(ImageFilter.GaussianBlur(r)).point(lambda v:v*a//255)
    g.paste((10,20,40,255),(0,0,*g.size),m);g.alpha_composite(im,(2*r,2*r));return g
def novo(w,h):return Image.new('RGBA',(int(w),int(h)),(0,0,0,0))
def supers(fn,w,h):  # desenha em dobro para bordas lisas
    im=novo(w*2,h*2);fn(ImageDraw.Draw(im),im);return im.resize((int(w),int(h)),Image.LANCZOS)
def etapa(n,tit,sub):
    f1,f2,f3=fonte(84,700),fonte(76,700),fonte(46,500);w=max(f2.getlength(tit),f3.getlength(sub))/2+150
    def d(g,im):
        g.rounded_rectangle((0,0,w*2-1,211),70,fill=(255,255,255,238));g.ellipse((26,26,186,186),fill=AM);g.text((106,104),str(n),font=f1,fill=ESC,anchor='mm')
        g.text((216,80),tit,font=f2,fill=ESC,anchor='lm');g.text((216,152),sub,font=f3,fill=(86,98,122),anchor='lm')
    return sombra(supers(d,w,106))
def titulo():
    def d(g,im):
        g.text((1020,62),'Como se constrói um',font=fonte(104,600),fill=BR,anchor='rm',stroke_width=12,stroke_fill=ESC)
        g.text((1020,222),'ZEPELIM',font=fonte(236,700),fill=AM,anchor='rm',stroke_width=18,stroke_fill=ESC)
    return sombra(supers(d,522,180),8,6,110)
def cracha():
    def d(g,im):
        g.rounded_rectangle((0,0,599,187),56,fill=(255,255,255,240));g.rounded_rectangle((0,0,33,187),16,fill=VM)
        g.text((70,70),'Miguelito',font=fonte(92,700),fill=ESC,anchor='lm');g.text((72,142),'chefe da construção',font=fonte(46,500),fill=(86,98,122),anchor='lm')
    return sombra(supers(d,300,94))
def legenda(tx):
    f=fonte(84,600);l=f.getlength(tx)
    def d(g,im):g.text((l/2+30,66),tx,font=f,fill=BR,anchor='mm',stroke_width=11,stroke_fill=ESC)
    return sombra(supers(d,l/2+30,66),6,3,90)
def compara():
    k=4.1  # pontos por metro (em dobro)
    def d(g,im):
        g.rounded_rectangle((0,0,1139,519),64,fill=(255,255,255,240))
        x0=66;y=138;L=245.3*k
        pts=[];R=34*k/2*1.25
        for i in range(81):
            u=i/80;r=R*max(0,1-abs(2*u**.9-1)**2.6)**.5 if abs(2*u**.9-1)<1 else 0;pts.append((x0+u*L,r))
        g.polygon([(a,y-b) for a,b in pts]+[(a,y+b) for a,b in pts[::-1]],fill=(150,164,186))
        g.polygon([(x0+14,y-76),(x0+84,y-76),(x0+130,y-30),(x0+60,y-20)],fill=VM);g.polygon([(x0+14,y+76),(x0+84,y+76),(x0+130,y+30),(x0+60,y+20)],fill=VM)
        g.text((x0+L*.53,y),'245 metros',font=fonte(74,700),fill=BR,anchor='mm')
        yy=262;h=68*k*.62
        for j in range(2):
            a=x0+j*(105*k+8);b=a+105*k
            g.rounded_rectangle((a,yy,b,yy+h),8,fill=(62,160,74))
            for q in range(0,6,2):g.rectangle((a+q*105*k/6,yy,a+(q+1)*105*k/6,yy+h),fill=(76,176,86))
            g.rectangle((a+10,yy+10,b-10,yy+h-10),outline=BR,width=4);g.line(((a+b)/2,yy+10,(a+b)/2,yy+h-10),fill=BR,width=4);c=((a+b)/2,yy+h/2);g.ellipse((c[0]-34,c[1]-34,c[0]+34,c[1]+34),outline=BR,width=4)
            for s,e in((a+10,1),(b-10,-1)):g.rectangle((min(s,s+e*46),c[1]-44,max(s,s+e*46),c[1]+44),outline=BR,width=4)
        g.text((x0+L/2,yy+h+38),'2 campos de futebol: 210 metros',font=fonte(50,600),fill=ESC,anchor='mm')
    return sombra(supers(d,570,260))
def assenta(x):
    x=min(max(x,0),1);return 1-(1-x)**3*np.cos(x*6)
itens=[] # (imagem, x, y, de, até, direção)
itens.append((titulo(),W-620,54,.25,2.75,(0,-1)))
itens.append((cracha(),70,H-330,2.75,5.45,(-1,0)))
ET=[('Anéis','duralumínio: leve e resistente'),('Vigas','ligam do nariz até a cauda'),('Balões de gás','vários, lado a lado'),('Tecido e verniz','refletem o calor do sol'),('Lemes, cabine e motores','para dirigir e andar'),('Hélio','mais leve que o ar')]
for i,(a,b) in enumerate(ET):
    de=ini[i+1]+.1;ate=ini[i+2]-.12
    itens.append((etapa(i+1,a,b),36,30,de,ate,(-1,0)))
itens.append((etapa(7,'Voo!','as cordas se soltam'),36,30,ini[7]+.1,ini[7]+3.9,(-1,0)))
itens.append((compara(),W-650,24,ini[7]+4.4,ini[8]-.15,(1,0)))
# legendas: frases curtas, com a troca puxada para a pausa mais próxima da fala
FR=[["Oi, pessoal! Eu sou o Miguelito,","e hoje eu vou te mostrar","como se constrói um zepelim!"],
["Tudo começa pelos anéis.","São rodas gigantes, feitas de duralumínio,","um metal leve e muito resistente."],
["Depois, vigas bem compridas","ligam um anel no outro, do nariz até a cauda.","Pronto: esse é o esqueleto!"],
["Dentro dele vão os balões de gás, lado a lado.","Se um furar, os outros continuam","segurando o zepelim no ar."],
["Aí a gente veste tudo com um tecido bem esticado.","Por cima, vai um verniz prateado,","que reflete o calor do sol."],
["Na cauda, entram os lemes, que dão a direção.","Embaixo, vai a cabine.","E dos lados, os motores!"],
["Agora, o grande segredo:","a gente enche os balões com hélio,","um gás mais leve que o ar."],
["Soltem as cordas!","Olha só, ele flutua!","O maior de todos tinha 245 metros.","É mais que dois campos de futebol!"],
["E aí, gostou? Eu sou o Miguelito.","Até a próxima construção!"]]
PESO={"O maior de todos tinha 245 metros.":58}
boca=np.array([int(x) for x in open('trilha.txt').read().split('\n')[1].split()])/100
leg=[]
for s,fr in enumerate(FR):
    a=T['fala'][s];d=T['dur'][s]-.05;p=np.array([PESO.get(x,len(x)+2.5*len(re.findall('[,.!?:]',x))) for x in fr],float);c=np.concatenate([[0],np.cumsum(p)/p.sum()])*d+a
    for j in range(1,len(c)-1):
        k0=int(round(c[j]*FPS));ks=range(max(0,k0-11),k0+12);e=[boca[max(0,k-1):k+2].sum()+.02*abs(k-k0) for k in ks];c[j]=(list(ks)[int(np.argmin(e))]+.6)/FPS
    for j,x in enumerate(fr):leg.append((legenda(x),c[j],c[j+1] if j+1<len(fr) else c[j+1]+.35));print(f'{c[j]:6.2f} {c[j+1]:6.2f} {x}',file=sys.stderr)
def quadro(n):
    t=n/FPS;im=novo(W,H)
    for g,x,y,a,b,(dx,dy) in itens:
        if a<=t<b:
            k=assenta((t-a)/.55);s=min(1,max(0,(t-b+.28)/.28));desl=(1-k)+s*s
            cola(im,g,int(x+dx*desl*(g.width+80)),int(y+dy*desl*(g.height+80)))
    for g,a,b in leg:
        if a<=t<b:cola(im,g,(W-g.width)//2,H-128)
    return im
def cola(im,g,x,y):
    x0,y0=max(0,x),max(0,y);x1,y1=min(W,x+g.width),min(H,y+g.height)
    if x1>x0 and y1>y0:im.alpha_composite(g.crop((x0-x,y0-y,x1-x,y1-y)),(x0,y0))
if __name__=='__main__':
    for n in (range(NQ) if len(sys.argv)<2 else map(int,sys.argv[1:])):sys.stdout.buffer.write(quadro(n).tobytes())
