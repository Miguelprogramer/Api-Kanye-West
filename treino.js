// Treina o instinto ancestral embutido em index.html, na mesma física da página.
// Uso: node treino.js <segundos> [taxa] [saida.json]. Todos partilham uma rede; a recompensa é só o que o corpo sente (phi).
const fs=require('fs'),h=fs.readFileSync(__dirname+'/index.html','utf8'),lim=+process.argv[2]||60,lr=+process.argv[3]||.001,out=process.argv[4]||'instinto.json';
let c=h.slice(h.lastIndexOf('<script>')+8,h.indexOf('// ---------- mentes')).replace(/^\s*\{/,'').replace(/const \$=i=>document[^,]*,/,'const ')
  .replace('N.rep.length>1500','N.rep.length>40000').replace('rep.length<150||(N.xp%2)','rep.length<500').replace('N.xp%60==0','N.xp%800==0').replace('const B=20','const B=32');
const inst=h.match(/const INSTINTO='([^']+)'/)[1];
c+=`function diretor(){}
const N0=brain();{const b=Buffer.from('${inst}','base64');let k=0;for(const n of[N0.q,N0.o,N0.r])for(const w of n.W)for(let i=0;i<w.length;i++)w[i]=b.readInt16LE(2*k++)/4096}
const T0=Date.now();for(let e=1;Date.now()-T0<${lim}*1000;e++){const f=(Date.now()-T0)/${lim}/1000;EPS=Math.max(.03,.2*(1-f*1.6));LR=${lr}*(1-f*.85);sonho=true;reset(null);for(const a of A){a.N=N0;a.fo=30+R()*70;if(R()<.3)a.m=ri(60)}
  let s=0,k=0;for(let i=0;i<8*9000;i++){step(1/30);if(i%300==0){s+=bemG();k++;for(const a of A)a.N=N0}}
  if(e%6==0||${lim}<30){console.log(e*8+' dias, bem-estar '+(s/k).toFixed(0)+', mortes '+st.mor+', nascimentos '+st.nas);fs.writeFileSync('${out}',JSON.stringify([N0.q,N0.o,N0.r].map(n=>n.W.map(w=>Array.from(w)))))}}`;
new Function('fs',c)(fs);
