import fs from 'fs';
const [,,hyg,lines,geo,out,geo500,ek,ilce]=process.argv;
// --- stars
const parse=l=>{const r=[];let c='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===','&&!q){r.push(c);c=''}else c+=ch}r.push(c);return r};
const L=fs.readFileSync(hyg,'utf8').split('\n');const H=parse(L[0].trim());const ix=k=>H.indexOf(k);
const I=Object.fromEntries(['hip','proper','ra','dec','dist','pmra','pmdec','mag','ci','bayer','flam','con','spect','gl'].map(k=>[k,ix(k)]));
let S=[];
for(const l of L.slice(1)){if(!l.trim())continue;const f=parse(l.trim());const m=+f[I.mag];if(f[I.proper]==='Sol'||!(m<=8))continue;
 S.push({ra:+f[I.ra]*15,dec:+f[I.dec],pr:+f[I.pmra]||0,pd:+f[I.pmdec]||0,m,ci:f[I.ci]===''?0.6:+f[I.ci],d:+f[I.dist],n:f[I.proper],b:f[I.bayer],fl:f[I.flam],c:f[I.con],s:f[I.spect]})}
S.sort((a,b)=>a.m-b.m);
const csv=['ra,dec,pmra,pmdec,mag,ci,ly,name,bayer,con,spect'];
for(const s of S){const ly=s.d>0&&s.d<99999?+(s.d*3.261564).toPrecision(4):'';
 csv.push([s.ra.toFixed(4),s.dec.toFixed(4),Math.round(s.pr)||'',Math.round(s.pd)||'',+s.m.toFixed(2),+s.ci.toFixed(2),ly,s.n,s.b||(s.fl&&s.m<6.5?s.fl:''),s.c,s.m<6.5?s.s.slice(0,8):''].join(','))}
fs.writeFileSync(out+'/stars.csv',csv.join('\n'));
console.log('stars',S.length,fs.statSync(out+'/stars.csv').size);
console.log(S.slice(0,25).map(s=>`${s.n||s.b+s.c} ${s.m} ${(s.d*3.26156).toFixed(0)}ly`).join('; '));
console.log('named',S.filter(s=>s.n).length, S.filter(s=>s.n&&s.m<3.2).map(s=>s.n).join(' '));
// --- constellation lines with nearest star distance
const J=JSON.parse(fs.readFileSync(lines));const bright=S.filter(s=>s.m<6.8);const D=Math.PI/180;const v=(r,d)=>[Math.cos(d*D)*Math.cos(r*D),Math.cos(d*D)*Math.sin(r*D),Math.sin(d*D)];
const bv=bright.map(s=>v(s.ra,s.dec));let worst=0,miss=0,cnt=0;const C={};
for(const f of J.features){const seg=C[f.id]||(C[f.id]=[]);for(const ln of f.geometry.coordinates){seg.push(ln.map(([r,d])=>{const p=v(r,d);let bd=-1,bi=0;bv.forEach((q,i)=>{const c=p[0]*q[0]+p[1]*q[1]+p[2]*q[2];if(c>bd){bd=c;bi=i}});const a=Math.acos(Math.min(1,bd))/D;cnt++;if(a>.1)miss++;worst=Math.max(worst,a);return a<.3?S.indexOf(bright[bi]):[+((r+360)%360).toFixed(3),+d.toFixed(3)]}))}}
console.log('verts',cnt,'>0.1deg',miss,'worst',worst.toFixed(2));
fs.writeFileSync(out+'/constellations.json','[\n'+Object.entries(C).map(([k,s])=>JSON.stringify({id:k,lines:s})).join(',\n')+'\n]');
// --- cities
const TRX={'London':'Londra','Munich':'Münih','Vienna':'Viyana','Rome':'Roma','Athens':'Atina','Thessaloníki':'Selanik','Thessaloniki':'Selanik','Sofia':'Sofya','Moscow':'Moskova','Cairo':'Kahire','Baghdad':'Bağdat','Damascus':'Şam','Aleppo':'Halep','Tehran':'Tahran','Baku':'Bakü','Tbilisi':'Tiflis','Yerevan':'Erivan','Nicosia':'Lefkoşa','Kyrenia':'Girne','Famagusta':'Gazimağusa','Cologne':'Köln','Brussels':'Brüksel','The Hague':'Lahey','Geneva':'Cenevre','Genève':'Cenevre','Zürich':'Zürih','Copenhagen':'Kopenhag','Stockholm':'Stokholm','Lisbon':'Lizbon','Venice':'Venedik','Milan':'Milano','Naples':'Napoli','Florence':'Floransa','Turin':'Torino','Warsaw':'Varşova','Prague':'Prag','Budapest':'Budapeşte','Bucharest':'Bükreş','Belgrade':'Belgrad','Sarajevo':'Saraybosna','Skopje':'Üsküp','Pristina':'Priştine','Tirana':'Tiran','Kyiv':'Kiev','Jeddah':'Cidde','Mecca':'Mekke','Medina':'Medine','Jerusalem':'Kudüs','Beirut':'Beyrut','Beijing':'Pekin','Shanghai':'Şanghay','Seoul':'Seul','Algiers':'Cezayir','Tripoli':'Trablus','Chisinau':'Kişinev','Chişinău':'Kişinev','Bishkek':'Bişkek','Tashkent':'Taşkent','Samarkand':'Semerkant','Almaty':'Almatı','Ashgabat':'Aşkabat','Dushanbe':'Duşanbe','Kabul':'Kabil','New York City':'New York','Nuremberg':'Nürnberg','Edinburgh':'Edinburgh','Amman':'Amman','Riyadh':'Riyad','Kuwait City':'Kuveyt','Mosul':'Musul','Erbil':'Erbil','Kirkuk':'Kerkük','Tabriz':'Tebriz','Batumi':'Batum','Plovdiv':'Filibe','Edirne':'Edirne','Odesa':'Odessa','Saint Petersburg':'St. Petersburg','Singapore':'Singapur','Havana':'Havana','Mexico City':'Meksiko','Antwerpen':'Anvers','Antwerp':'Anvers','Marseille':'Marsilya','Dubai':'Dubai','Abu Dhabi':'Abu Dabi'};
const rd=(p,tr)=>fs.readFileSync(p,'utf8').split('\n').filter(l=>l&&(l.split('\t')[8]==='TR')===tr);
let G=[...rd(geo,false),...rd(geo500,true)].map(l=>l.split('\t')).map(f=>({id:f[0],n:f[1],a:f[2],alt:f[3].split(','),la:+f[4],lo:+f[5],fc:f[7],cc:f[8],adm:f[10],pop:+f[14],tz:f[17]}));
G=G.filter(c=>c.cc==='TR'||c.fc==='PPLC'||c.pop>=60000&&c.fc!=='PPLX'||TRX[c.n]&&c.cc!=='US'||['CY','XK','AZ'].includes(c.cc));
const AD={'İnegol':'İnegöl','Şefaatlı':'Şefaatli','Mihalıçcık':'Mihalıççık','Pulumer':'Pülümür','Şebin Karahisar':'Şebinkarahisar','Marmara Ereğlisi':'Marmaraereğlisi','Uzumlu':'Üzümlü','Urundu':'Üründü','Ucgoz':'Üçgöz','Ucgol':'Üçgöl','Sudugunu':'Sudüğünü','Sucullu':'Sücüllü','Nazimiye':'Nazımiye','Kustulu':'Küstülü','Kucukkoy':'Küçükköy','Huyuklu':'Hüyüklü','Dugurk':'Düğürk','Guduslu':'Güdüşlü','Eskin':'Eşkin','Akin':'Akın','Basaran':'Başaran','Batikent':'Batıkent','Ogurlu':'Öğürlü','Koprucu':'Köprücü','Buyuklu':'Büyüklü','Bucuklu':'Bücüklü','Yaniklar':'Yanıklar','Inonu':'İnönü','Guzeltepe':'Güzeltepe','Sursuru':'Sürsürü','Koprulu':'Köprülü'};
for(const c of G)if(c.cc==='TR'&&AD[c.n])c.n=AD[c.n];
const prov={};for(const c of G)if(c.cc==='TR'&&(c.fc==='PPLA'||c.fc==='PPLC'))prov[c.adm]=c.n==='Istanbul'?'İstanbul':c.n;
for(const c of G){if(c.cc==='TR'&&/^I/.test(c.n)){const x=c.alt.find(z=>z==='İ'+c.n.slice(1));if(x&&!/^(Isparta|Igdir|Iğdır)/.test(c.n))c.n=x;if(c.n==='Igdir')c.n='Iğdır'}if(c.cc!=='TR'&&c.cc!=='US'&&TRX[c.n])c.n=TRX[c.n];else if(c.cc==='US'&&c.n==='New York City')c.n='New York'}
// ilçe merkezleri aynı adlı köylerin önüne geçsin
const il=c=>({Antakya:'Hatay','Adapazarı':'Sakarya','İzmit':'Kocaeli'})[prov[c.adm]]||prov[c.adm];
for(const l of fs.readFileSync(ek,'utf8').trim().split('\n')){const [n,pr,la,lo]=l.split(','),adm=Object.keys(prov).find(a=>il({adm:a})===pr);if(!adm)throw new Error(l);
  const km=c=>Math.hypot(c.la-la,(c.lo-lo)*Math.cos(la*Math.PI/180))*111.2,y=G.filter(c=>c.cc==='TR'&&!c.ek).map(c=>[km(c),c]).sort((a,b)=>a[0]-b[0]);const own=y.find(q=>q[1].adm===adm);if(own[0]>9||y[0][1].adm!==adm)console.log('KONTROL',n,pr,'en yakin',y[0][1].n,prov[y[0][1].adm],y[0][0].toFixed(1)+'km','| ildeki en yakin',own[1].n,own[0].toFixed(1)+'km');
  G=G.filter(c=>!(c.cc==='TR'&&c.n===n&&km(c)<5));
  G.push({n,a:n.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i'),alt:[],la:+la,lo:+lo,fc:'PPLA2',cc:'TR',adm,pop:100000,tz:'Europe/Istanbul',ek:1})}
const ID=new Set(fs.readFileSync(ilce,'utf8').trim().split('\n').flatMap(l=>{const [i,r]=l.split(':');return r.split(' ').map(d=>d+'|'+i)}));
const w=c=>c.cc!=='TR'?c.pop:ID.has(c.n+'|'+il(c))?Math.max(c.pop,60000):/^PPLA2?$/.test(c.fc)?Math.max(c.pop,15000):c.pop;G.sort((a,b)=>w(b)-w(a));{const s=new Set();G=G.filter(c=>{if(c.cc!=='TR')return true;const k=c.n+'|'+c.adm;if(s.has(k))return false;s.add(k);return true})}
const cc=['name,region,cc,lat,lon,tz,pop,ascii'];for(const c of G){let r=c.cc==='TR'?({Antakya:'Hatay','Adapazarı':'Sakarya','İzmit':'Kocaeli'})[prov[c.adm]]||prov[c.adm]||'':'';if(r===c.n)r='';if(/,/.test(c.n))continue;cc.push([c.n,r,c.cc,c.la.toFixed(3),c.lo.toFixed(3),c.tz,c.pop,c.a!==c.n&&!/,/.test(c.a)?c.a:''].join(','))}
fs.writeFileSync(out+'/cities.csv',cc.join('\n'));console.log('cities',cc.length,fs.statSync(out+'/cities.csv').size);
console.log('TR provinces',Object.keys(prov).length,Object.values(prov).join(' '));
