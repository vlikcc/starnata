// GLSL parçaları. Dünya eksenleri: x doğu, y yukarı, z güney.

const NOISE = /* glsl */`
#define PI 3.14159265359
float hash1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.7; a*=.5; } return s/.9375; }
`;

// Ufuk çizgisi: üç katman tepe, h = yatay birim yön, sonuç radyan
const RIDGE_FN = /* glsl */`
float ridgeFar(vec2 h){
  float m=smoothstep(.3,.75,vnoise(h*1.6+3.3));
  float r=1.-abs(2.*fbm(h*3.4+11.)-1.);
  return radians(.5+3.6*pow(r,2.4)*(.25+.75*m)+.28*vnoise(h*34.)+.12*vnoise(h*95.)+.05*vnoise(h*260.));
}
float ridgeMid(vec2 h){ return radians(.12+1.5*fbm(h*4.6+31.)*smoothstep(.25,.7,vnoise(h*2.1+50.))+.1*vnoise(h*80.)+.045*vnoise(h*300.)); }
float conifer(float az,float n,float s){
  float x=az/(2.*PI)*n, c=mod(floor(x),n), f=fract(x)-.5, k=hash1(c+s);
  float t=1.-abs(f+.25*(hash1(c+s+7.)-.5))*2.1;
  return (.35+.65*k)*max(t,0.)*(1.+.18*sin(t*38.+k*9.))*step(.22,k);
}
float ridgeNear(vec2 h){
  float az=atan(h.x,h.y)+PI, m=smoothstep(.42,.66,vnoise(h*2.7+90.));
  float t=max(conifer(az,900.,1.),max(conifer(az,1310.,5.),conifer(az,610.,11.)*1.25));
  return radians(-.02+m*(.22+.18*vnoise(h*22.)+.5*t));
}
`;
// Tepeler bir kez hesaplanıp dokuya yazılır, sonra yalnızca okunur
const RIDGE = /* glsl */`
uniform sampler2D uRidge;
vec3 ridges(vec2 h){ return textureLod(uRidge,vec2(atan(h.x,h.y)/(2.*PI)+.5,.5),0.).rgb; }
float ridgeTop(vec2 h){ vec3 r=ridges(h); return max(r.x,max(r.y,r.z)); }
`;


// Hava kütlesi ve atmosferde sönme
const AIR = /* glsl */`
float airmass(float s){ s=max(s,0.); return 1./(s+.025*exp(-11.*s)); }
vec3 extinct(float s){ return exp(-(airmass(s)-1.)*vec3(.055,.095,.19)); }
`;

export const fullVert = /* glsl */`
out vec2 vN; void main(){ vN=position.xy; gl_Position=vec4(position.xy,0.,1.); }`;

export const ridgeFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o; ${NOISE}${RIDGE_FN}
void main(){ float a=vN.x*PI; vec2 h=vec2(sin(a),cos(a)); o=vec4(ridgeFar(h),ridgeMid(h),ridgeNear(h),1.); }`;

// ---- Atmosfer: Rayleigh + Mie + ozon, tek saçılma, gök görünümü tablosu
export const atmoFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o; uniform float uS; // güneşin yüksekliğinin sinüsü
const float Rg=6360e3, Rt=6460e3; const vec3 bR=vec3(5.802,13.558,33.1)*1e-6; const float bM=3.996e-6; const vec3 bO=vec3(.65,1.881,.085)*.62e-6;
vec3 dens(float h){ return vec3(exp(-h/8e3),exp(-h/1.2e3),max(0.,1.-abs(h-25e3)/15e3)); }
float hit(vec3 p,vec3 d,float R){ float b=dot(p,d),c=dot(p,p)-R*R,q=b*b-c; return q<0.?-1.:-b+sqrt(q); }
vec3 tau(vec3 D){ return bR*D.x+bM*1.11*D.y+bO*D.z; }
void main(){
  vec2 uv=vN*.5+.5; float az=uv.x*3.14159265, alt=uv.y*uv.y*1.5707963;
  vec3 d=vec3(cos(alt)*sin(az),sin(alt),cos(alt)*cos(az)), s=vec3(0.,uS,sqrt(max(0.,1.-uS*uS)));
  vec3 p0=vec3(0.,Rg+400.,0.); float T=hit(p0,d,Rt), mu=dot(d,s);
  float pR=.0596831*(1.+mu*mu), g=.78, pM=.1193662*(1.-g*g)/(2.+g*g)*(1.+mu*mu)/pow(1.+g*g-2.*g*mu,1.5);
  vec3 D=vec3(0.),L=vec3(0.),MS=vec3(0.); const int N=30; float t0=0.;
  for(int i=0;i<N;i++){
    float t1=T*pow(float(i+1)/float(N),2.), dt=t1-t0, t=.5*(t0+t1); t0=t1;
    vec3 p=p0+d*t; float r=length(p),h=r-Rg; vec3 q=dens(h)*dt; D+=q*.5;
    float b=dot(p,s), under=dot(p,p)-b*b; // dünyanın gölgesi, yumuşak kenarlı
    float lit=b>0.?1.:smoothstep(Rg-1500.,Rg+4500.,sqrt(under));
    if(lit>0.){ float S=hit(p,s,Rt),ds=S/7.; vec3 E=vec3(0.); for(int j=0;j<7;j++) E+=dens(max(0.,length(p+s*(float(j)+.5)*ds)-Rg))*ds;
      vec3 a=exp(-tau(D)-tau(E))*lit; L+=a*(bR*q.x*pR+bM*q.y*pM); }
    // çoklu saçılma için yumuşak yaklaşım
    float cz=dot(p,s)/r; MS+=exp(-tau(D))*(bR*q.x+bM*q.y)*exp(-vec3(.78,.50,.34)*1.8/max(.15,cz+.33))*smoothstep(-.3,.17,cz)*.04;
    D+=q*.5;
  }
  vec3 c=L+MS; float y=dot(c,vec3(.25,.6,.15)); // alacakaranlıkta göz renkleri daha soluk algılar
  o=vec4(mix(c,vec3(y),.12*(1.-smoothstep(-.05,.12,uS))),1.);
}`;

const SKY = /* glsl */`
uniform sampler2D uMW,uSunLut,uMoonLut; uniform vec3 uSunDir,uMoonDir,uAir; uniform mat3 uEqj; // dünya -> J2000
uniform float uSunE,uMoonE,uMWGain,uLod;
vec3 lut(sampler2D t,vec3 d,vec3 s){
  float a=asin(clamp(d.y,0.,1.)); vec2 dh=normalize(d.xz+1e-6),sh=normalize(s.xz+1e-6);
  float u=acos(clamp(dot(dh,sh),-1.,1.))/PI, v=sqrt(a/(.5*PI));
  return texture(t,vec2(mix(.5/160.,1.-.5/160.,u),mix(.5/128.,1.-.5/128.,v))).rgb;
}
vec3 milky(vec3 d){
  vec3 e=uEqj*d; float ra=atan(e.y,e.x), u=.5-ra/(2.*PI);
  vec2 q=vec2(u,.5+asin(clamp(e.z,-1.,1.))/PI); vec3 b=textureLod(uMW,q,uLod+3.).rgb, t=textureLod(uMW,q,uLod).rgb; // sönük bölgelerde görüntü gürültüsünü yumuşat
  t=mix(b,t,smoothstep(.12,.3,b.g)); t=max(t*t-.010,0.);
  float l=dot(t,vec3(.3,.5,.2)); return mix(vec3(l)*vec3(.84,.95,1.16),t,.55);
}
vec3 skyCol(vec3 d){
  float s=max(d.y,0.); vec3 c=uAir*(1.+1.6*exp(-s*7.));
  c+=lut(uSunLut,d,uSunDir)*uSunE+lut(uMoonLut,d,uMoonDir)*uMoonE*vec3(.78,.95,1.25);
  return c+milky(d)*uMWGain*(d.y>0.?extinct(s):vec3(.35));
}
`;

export const skyFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o;
uniform vec3 uR,uU,uF,uCam; uniform float uTime,uPix,uGround,uGlobe,uDepth,uDay,uMoonL;
${NOISE}${RIDGE}${AIR}${SKY}
vec3 env(vec3 d,float px){
  vec3 c=skyCol(d); if(uGround<=0.) return c;
  float alt=asin(clamp(d.y,-1.,1.)); if(alt>.14) return c;
  vec2 h=normalize(d.xz); vec3 rr=ridges(h); float rf=rr.x,rm=rr.y,rn=rr.z; if(alt>max(rf,max(rm,rn))+px) return c;
  vec3 hor=skyCol(normalize(vec3(h.x,.035,h.y))), L=c;
  float sunF=.35+.65*max(0.,dot(normalize(vec3(h.x,.25,h.y)),-uSunDir)*.5+.5);
  float n=vnoise(h*140.+vec2(alt*900.,0.)), n2=vnoise(vec2(atan(h.x,h.y)*220.,alt*2600.));
  vec3 day=uDay*sunF*mix(vec3(.13,.13,.12),vec3(.09,.11,.055),n);
  vec3 moon=uMoonL*mix(vec3(.010,.012,.017),vec3(.018,.021,.028),n2);
  vec3 dark=vec3(.0006,.0008,.0012);
  L=mix(L,mix(dark+day+moon,hor,.5+.12*smoothstep(rf,0.,alt)),smoothstep(px,-px,alt-rf));
  L=mix(L,mix(dark+day*.8+moon*.7,hor,.2),smoothstep(px,-px,alt-rm));
  L=mix(L,dark*.6+day*.45+moon*.35+hor*.03,smoothstep(px,-px,alt-rn));
  return mix(c,L,uGround);
}
vec2 waves(vec2 p,float foot){
  vec2 g=vec2(0.); float f=.55,a=1.; float w=vnoise(p*.07+uTime*.03)*.9+.25;
  for(int i=0;i<6;i++){ float th=float(i)*2.13+.6; vec2 k=vec2(cos(th),sin(th));
    float ph=dot(p,k)*f+uTime*sqrt(f*6.)*.55+vnoise(p*f*.31+float(i)*9.)*5.;
    g+=k*cos(ph)*a*smoothstep(1.2,.25,foot*f); f*=1.87; a*=.72; }
  return g*.0085*w;
}
vec3 water(vec3 d){
  float s=max(-d.y,1e-4), t=1.7/s; vec2 p=d.xz*t; vec2 g=waves(p,uPix*t/s*.6);
  vec3 n=normalize(vec3(-g.x,1.,-g.y)), r=reflect(d,n); r.y=abs(r.y)+.0008;
  float F=.03+.97*pow(1.-clamp(dot(-d,n),0.,1.),3.6);
  vec3 c=env(normalize(r),max(uPix*3.,.0014))*F;
  c+=pow(max(dot(r,uMoonDir),0.),2600.)*uMoonL*F*vec3(9.,8.6,7.8)*step(0.,uMoonDir.y);
  c+=pow(max(dot(r,uSunDir),0.),1800.)*uDay*F*vec3(60.,52.,40.)*step(0.,uSunDir.y);
  c+=(vec3(.0004,.0008,.0013)+uDay*vec3(.006,.03,.045))*(1.-F);
  float shore=smoothstep(-.0022,-.0052,d.y); return mix(env(vec3(d.x,.0005,d.z),uPix)*.55,c,shore);
}
vec3 globe(vec3 ray){
  float b=dot(uCam,ray), q=b*b-dot(uCam,uCam)+1.; vec3 c=vec3(.0012,.0016,.0026)*(1.+.8*vN.y);
  float soft=1.-.8*uDepth;
  if(q>0.){ float s=sqrt(q),t1=-b-s,t2=-b+s; vec3 f=uCam+ray*t2; vec3 bk=milky(f)*uMWGain*1.25*(f.y>0.?1.:.45)+vec3(.0014,.0021,.0036)*(f.y>0.?1.:.4);
    if(uSunE>0.&&f.y>0.) bk+=lut(uSunLut,f,uSunDir)*uSunE*.5;
    float tp=-uCam.y/ray.y; vec3 P=uCam+ray*tp; float r=length(P.xz);
    if(tp>0.&&r<1.){ float a=.62*soft; vec2 k=abs(P.xz); float fw=fwidth(r)+1e-5;
      vec3 disc=vec3(.0035,.0062,.0075)*(1.+.7*fbm(P.xz*7.));
      float ring=smoothstep(fw*1.3,0.,abs(r-.985))*.22+smoothstep(fw,0.,abs(r-.5))*.05+smoothstep(fw,0.,min(k.x,k.y))*.05;
      disc+=ring*vec3(.62,.78,.86); bk=mix(bk,disc,a); }
    c=mix(c,bk,1.);
    if(t1>0.){ vec3 f1=uCam+ray*t1; c+=milky(f1)*uMWGain*.55*soft*(f1.y>0.?1.:.4); float rim=pow(1.-abs(dot(f1,ray)),3.2); c+=rim*vec3(.045,.075,.105)*soft; }
  } else c+=vec3(.045,.075,.105)*exp(q*26.)*soft*.55;
  return c;
}
void main(){
  vec3 d=normalize(uF+uR*vN.x+uU*vN.y); vec3 c;
  if(uGlobe>.001) { c=globe(d); if(uGlobe<1.) c=mix(d.y<0.&&uGround>0.?mix(skyCol(d),water(d),uGround):env(d,uPix),c,uGlobe); }
  else if(d.y<0.&&uGround>0.){ c=water(d); if(uGround<1.) c=mix(skyCol(d),c,uGround); }
  else c=env(d,uPix);
  o=vec4(c,1.);
}`;

// ---- Yıldız ve gezegen noktaları
export const pointVert = /* glsl */`
precision highp float;
in float aMag; in vec3 aColor; in vec2 aSeed; in float aDepth; in float aTw; in float aFade;
uniform mat3 uRot; uniform float uLim,uTime,uDpr,uGlobe,uDepth,uGround,uReflect,uScale,uWorldDir,uTwOn; uniform vec4 uMoonHide;
out vec3 vC; out float vS; out float vI; out float vPt; out float vStretch;
${NOISE}${RIDGE}${AIR}
void main(){
  vec3 d=uWorldDir>.5?position:uRot*position; vStretch=1.;
  float s=d.y;
  if(uWorldDir<.5&&uGlobe<1.){ float h=degrees(asin(clamp(s,-1.,1.))),hh=max(h,-1.); float r=1.02/tan(radians(hh+10.3/(hh+5.11)))/60.; if(h<-1.) r*=(h+90.)/89.;
    float a=radians(h+r); vec2 k=normalize(d.xz); d=mix(vec3(k.x*cos(a),sin(a),k.y*cos(a)),d,uGlobe); s=d.y; }
  float X=airmass(s), inside=1.-uGlobe, m=aMag, vis=1.;
  if(s>0.) m+=min(.17*(X-1.),4.5)*inside; else m+=mix(.5,1.1,uGlobe)*(1.-uDepth);
  if(uGround>0.&&uGlobe<.5){ if(s<.15) vis*=mix(1.,step(ridgeTop(normalize(d.xz)),asin(clamp(s,-1.,1.))),uGround); }
  if(uMoonHide.w>0.&&dot(d,uMoonHide.xyz)>uMoonHide.w) vis=0.;
  float rel=uLim-m; vis*=smoothstep(-.25,1.1,rel)*aFade; rel=max(rel,0.); rel=rel<6.?rel:6.+(rel-6.)*.55;
  vec3 col=aColor; if(s>0.) col=mix(col,col*exp(-(X-1.)*vec3(.0,.035,.11)),inside);
  // göz kırpma: ufka yaklaştıkça artar, renkler ayrı ayrı oynar
  float tw=aTw*uTwOn*clamp(.05+.045*X,0.,.55)*inside; float t=uTime*(5.+aSeed.y*5.)+aSeed.x*90.;
  vec3 k=vec3(vnoise(vec2(t,aSeed.x*50.)),vnoise(vec2(t+.35,aSeed.x*50.)),vnoise(vec2(t+.7,aSeed.x*50.)));
  col*=mix(vec3(1.),.35+1.3*mix(vec3(k.g),k,.6),tw*1.6);
  if(uReflect>.5){ if(s<=.004||uGround<=0.) vis=0.; float F=.03+.97*pow(1.-s,3.6);
    float w=vnoise(vec2(uTime*1.3+aSeed.x*40.,aSeed.y*30.)); vis*=F*(.25+.7*w)*uGround; d.y=-d.y+(w-.5)*.006; d.x+=(vnoise(vec2(uTime*.9,aSeed.x*70.))-.5)*.003; vStretch=2.4; }
  vec3 P=d*mix(1.,aDepth,uDepth);
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  if(vis<=.002) { gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
  float sg=(.72+.075*rel+.0072*rel*rel)*uScale; vI=(.2*pow(10.,.245*rel))*vis; // çekirdek yarıçapı ve parlaklık
  float halo=max(0.,rel-3.4); vS=sg*uDpr; vPt=clamp(ceil(vS*(6.+halo*3.2)*mix(1.,1.7,step(1.5,vStretch))),3.,150.);
  gl_PointSize=vPt; vC=col;
}`;
export const pointFrag = /* glsl */`
precision highp float; in vec3 vC; in float vS; in float vI; in float vPt; in float vStretch; out vec4 o;
void main(){ vec2 p=(gl_PointCoord-.5)*vPt; p.y/=vStretch; float r2=dot(p,p)/(vS*vS), e=length(gl_PointCoord-.5)*2.;
  float core=exp(-r2*.9), halo=.012/(1.+r2*.12)*smoothstep(1.,.35,e);
  vec3 c=mix(vC,vec3(1.),.35*core)*vI*core+vC*vI*halo; if(e>1.) discard; o=vec4(c,1.); }`;

// ---- Güneş, Ay, gezegen diskleri
export const bodyVert = /* glsl */`
precision highp float; uniform vec3 uDir,uBx,uBy; uniform float uRad,uK,uReflect; out vec2 vP; out vec3 vD;
void main(){ vP=position.xy*uK; vec3 w=uDir+(uBx*vP.x+uBy*vP.y)*uRad; vD=w; if(uReflect>.5) w.y=-w.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const bodyFrag = /* glsl */`
precision highp float; in vec2 vP; in vec3 vD; out vec4 o;
uniform vec3 uVw,uBx,uBy,uSun,uAx,uAy,uAz,uCol; uniform float uGain,uHalo,uK,uPx,uGround,uGlobe,uReflect,uTime; uniform int uType; uniform sampler2D uTex;
${NOISE}${RIDGE}${AIR}
void main(){
  vec3 dir=normalize(vD); float r=length(vP), aa=1.5/max(uPx,.75), cov=smoothstep(1.+aa,1.-aa,r); vec3 c=vec3(0.);
  if(uType==0){ // Güneş
    float mu=sqrt(max(0.,1.-r*r)); c=uCol*(.45+.55*mu)*cov+uCol*.05*exp(-max(0.,r-1.)*2.2);
  } else {
    vec3 n=uBx*vP.x+uBy*vP.y-uVw*sqrt(max(0.,1.-min(1.,r*r))); vec3 q=vec3(dot(n,uAx),dot(n,uAy),dot(n,uAz)); float lat=asin(clamp(q.z,-1.,1.)),lon=atan(q.y,q.x);
    float l=max(dot(n,uSun),0.); vec3 alb=uCol; float lim=pow(l,.75);
    if(uType==1){ vec3 t=textureLod(uTex,vec2(.5+lon/(2.*PI),.5+lat/PI),0.).rgb; alb=pow(t,vec3(2.4))*1.35; lim=pow(l,.5)*smoothstep(0.,.06,l); alb*=lim+.006; lim=1.; }
    else if(uType==2){ float w=fbm(vec2(lon*3.,lat*9.)); alb*=.72+.4*w; }
    else if(uType==3){ alb*=.9+.12*fbm(vec2(lon*1.5+lat*2.,lat*5.)); }
    else if(uType==4){ float a=fbm(vec2(lon*2.1+3.,lat*3.2)); alb=mix(vec3(.62,.27,.12),vec3(.26,.13,.08),smoothstep(.45,.68,a)); alb=mix(alb,vec3(.95),smoothstep(1.28,1.36,abs(lat)+.05*a)); }
    else if(uType==5){ float y=lat+.012*(fbm(vec2(lon*9.,lat*30.))-.5); float b=.5+.5*sin(y*19.+1.4*sin(y*7.)); float eq=smoothstep(.09,.13,abs(y))*smoothstep(.36,.3,abs(y));
      alb=mix(vec3(.93,.86,.74),vec3(.62,.42,.27),clamp(b*.35+eq*.62,0.,1.)); alb=mix(alb,vec3(.55,.5,.47),smoothstep(.8,1.3,abs(lat))); }
    else if(uType==6){ float b=.5+.5*sin(lat*22.); alb=mix(vec3(.92,.8,.56),vec3(.78,.64,.42),b*.6); }
    c=alb*lim*cov; if(uHalo>0.&&uType==1){ float x=max(0.,r-.9), e=1.-smoothstep(uK*.35,uK*.98,r); c+=uCol*uHalo*(.16*exp(-x*1.15)+.030*exp(-x*.28)+.006/(1.+x*x*.02))*e; }
    if(uType==6){ // halkalar
      float dn=dot(uVw,uAz); if(abs(dn)>.004){ float z=(uBx.x*vP.x+uBy.x*vP.y)*uAz.x+(uBx.y*vP.x+uBy.y*vP.y)*uAz.y+(uBx.z*vP.x+uBy.z*vP.y)*uAz.z; z/=dn;
        float R=sqrt(r*r+z*z); float a=smoothstep(1.24,1.3,R)*.35; a=mix(a,.95,smoothstep(1.52,1.56,R)); a*=1.-.93*smoothstep(1.94,1.96,R)*smoothstep(2.04,2.02,R); a=mix(a,.62,smoothstep(2.02,2.04,R)); a*=smoothstep(2.28,2.25,R); a*=.82+.18*vnoise(vec2(R*60.,0.));
        float front=(r<1.&&z<sqrt(max(0.,1.-r*r)))?0.:1.; vec3 Pp=uBx*vP.x+uBy*vP.y-uVw*z; float along=dot(Pp,uSun); float sh=(along<0.&&length(Pp-uSun*along)<1.)?.08:1.;
        c=mix(c,vec3(.86,.76,.58)*sh,a*front); } }
  }
  float s=dir.y; if(uGlobe<.5){ if(s>0.) c*=extinct(s); else if(uGround>0.) c*=1.-uGround;
    if(uGround>0.&&s<.15&&s>0.) c*=mix(1.,smoothstep(-.0004,.0004,asin(s)-ridgeTop(normalize(dir.xz))),uGround); }
  if(uReflect>.5) c*=(.03+.97*pow(1.-max(s,0.),3.6))*.5;
  o=vec4(c*uGain,1.);
}`;

// ---- Takımyıldız çizgileri
export const lineVert = /* glsl */`
precision highp float; in vec3 aA,aB; in vec2 aD; in float aC; uniform mat3 uRot; uniform vec2 uRes; uniform float uW,uGlobe,uDepth,uSel,uGround; out float vSide; out float vA;
vec3 refr(vec3 d){ if(uGlobe>=1.) return d; float h=degrees(asin(clamp(d.y,-1.,1.))),hh=max(h,-1.); float r=1.02/tan(radians(hh+10.3/(hh+5.11)))/60.; if(h<-1.) r*=(h+90.)/89.; float a=radians(h+r); vec2 k=normalize(d.xz); return mix(vec3(k.x*cos(a),sin(a),k.y*cos(a)),d,uGlobe); }
vec3 at(float t){ vec3 a=refr(uRot*normalize(mix(aA,aB,t))); vec3 p=mix(uRot*aA*aD.x,uRot*aB*aD.y,t); return mix(a,p,uDepth); }
${NOISE}${RIDGE}
void main(){
  float len=max(acos(clamp(dot(aA,aB),-1.,1.)),1e-3), g=min(.22,.013/len), t=mix(g,1.-g,position.x); vec3 w=at(t);
  vec4 p=projectionMatrix*viewMatrix*vec4(w,1.), q=projectionMatrix*viewMatrix*vec4(at(t+.02),1.);
  vSide=position.y; vA=1.; if(p.w<.01||q.w<.01){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; return; }
  vec2 e=(q.xy/q.w-p.xy/p.w)*uRes; e=length(e)>1e-6?normalize(e):vec2(1,0); vec2 n=vec2(-e.y,e.x);
  float sel=abs(aC-uSel)<.5?1.:0.; float W=uW*(1.+sel*.7);
  p.xy+=n*position.y*(W+1.)/uRes*p.w; gl_Position=p;
  vA=(.55+2.2*sel)*(sel<.5&&uSel>=0.?mix(1.,.3,uDepth):1.)*(w.y<0.?mix(1.-uGround,.42+.58*uDepth,uGlobe):1.); if(uGround>0.&&uGlobe<.5&&w.y<.15&&w.y>0.) vA*=mix(1.,step(ridgeTop(normalize(w.xz)),asin(w.y)),uGround);
}`;
export const lineFrag = /* glsl */`
precision highp float; in float vSide,vA; out vec4 o; uniform vec3 uCol; uniform float uAlpha,uW;
void main(){ float a=smoothstep(1.,1.-1.6/(uW+1.),abs(vSide)); o=vec4(uCol*a*vA*uAlpha,1.); }`;

// ---- Kayan yıldız
export const meteorVert = /* glsl */`
precision highp float; uniform vec3 uA,uB; uniform vec2 uRes; uniform float uH; out vec2 vQ;
void main(){ float t=clamp(uH-(1.-position.x)*.34,0.,1.); vec4 p=projectionMatrix*viewMatrix*vec4(normalize(mix(uA,uB,t)),1.),q=projectionMatrix*viewMatrix*vec4(normalize(mix(uA,uB,t+.01)),1.);
  vec2 e=normalize((q.xy/q.w-p.xy/p.w)*uRes+1e-6); p.xy+=vec2(-e.y,e.x)*position.y*3./uRes*p.w; vQ=vec2(position.x,position.y); gl_Position=p; }`;
export const meteorFrag = /* glsl */`
precision highp float; in vec2 vQ; out vec4 o; uniform float uI; void main(){ o=vec4(mix(vec3(.55,.8,.75),vec3(1.),vQ.x)*pow(vQ.x,2.6)*exp(-vQ.y*vQ.y*4.)*uI,1.); }`;

// ---- Işıma ve son görüntü
export const downFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 u){ vec3 c=texture(uT,u).rgb; return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.12):c; }
void main(){ vec2 u=vN*.5+.5; vec3 c=s(u)*4.; c+=s(u+uPx*vec2(1,1))+s(u+uPx*vec2(-1,1))+s(u+uPx*vec2(1,-1))+s(u+uPx*vec2(-1,-1)); o=vec4(min(c/8.,vec3(60.)),1.); }`;
export const upFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uK;
void main(){ vec2 u=vN*.5+.5; vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=texture(uT,u+uPx*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*uK,1.); }`;
export const finalFrag = /* glsl */`
precision highp float; in vec2 vN; out vec4 o; uniform sampler2D uT,uB; uniform float uTime,uBloom,uDim;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec2 u=vN*.5+.5; vec3 c=texture(uT,u).rgb+texture(uB,u).rgb*uBloom; c*=uDim*(1.-.16*dot(vN,vN)*.5);
  float m=max(c.r,max(c.g,c.b)); c=mix(1.-exp(-c),c/(m+1e-5)*(1.-exp(-m)),.45); c=pow(max(c,0.),vec3(1./2.2));
  c+=(h(gl_FragCoord.xy+fract(uTime)*61.)+h(gl_FragCoord.yx+fract(uTime)*37.+5.)-1.)/255.; o=vec4(c,1.); }`;
