# Narração com Kokoro (voz livre, roda sem internet). Uso: python som/fala.py pm_alex 0.96
import json,sys,numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
k=Kokoro('som/voz/kokoro-v1.0.onnx','som/voz/voices-v1.0.bin')
F=[
('abre',"Oi, pessoal! Eu sou o Miguelito, e hoje eu vou te mostrar como se constrói um zepelim!"),
('aneis',"Tudo começa pelos anéis. São rodas gigantes, feitas de duralumínio, um metal leve e muito resistente."),
('vigas',"Depois, vigas bem compridas ligam um anel no outro, do nariz até a cauda. Pronto: esse é o esqueleto!"),
('gas',"Dentro dele vão os balões de gás, lado a lado. Se um furar, os outros continuam segurando o zepelim no ar."),
('pano',"Aí a gente veste tudo com um tecido bem esticado. Por cima, vai um verniz prateado, que reflete o calor do sol."),
('pecas',"Na cauda, entram os lemes, que dão a direção. Embaixo, vai a cabine. E dos lados, os motores!"),
('helio',"Agora, o grande segredo: a gente enche os balões com hélio, um gás mais leve que o ar."),
('voo',"Sôltem as cordas! Olha só, ele flutua! O maior de todos tinha duzentos e quarenta e cinco metros. É mais que dois campos de futebol!"),
('fim',"E aí, gostou? Eu sou o Miguelito. Até a próxima construção!"),
]
voz=sys.argv[1];vel=float(sys.argv[2])
out={}
for n,t in F:
    a,sr=k.create(t,voice=voz,speed=vel,lang='pt-br');sf.write(f'som/f_{voz}_{n}.wav',a,sr);out[n]=len(a)/sr
    print(n,round(len(a)/sr,2),k.tokenizer.phonemize(t,'pt-br'))
print('total',sum(out.values()))
