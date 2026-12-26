import * as THREE from 'three';
import { settings } from '../core/settings.js';
import { clamp } from '../core/util.js';

// Frame: opaque (MSAA, HDR) -> viewmodel -> half-res AO + light shafts -> fog/lighting composite -> particles -> bloom -> grade.
// Fog is resolved from depth, so every material gets height fog, sun scatter and flare glow without shader edits.
export const FOG_GLSL = /* glsl */`
uniform vec3 uFogCol; uniform vec3 uFogSun; uniform vec3 uSunDir; uniform vec4 uFogP; // density, height falloff, base height, max
float fogAmount(vec3 ro, vec3 rd, float t){
  float b=uFogP.y; float h=max(ro.y-uFogP.z,-6.); float k=rd.y*b; float e=abs(k)<1e-4? t : (1.-exp(-clamp(k*t,-40.,40.)))/k;
  return min(1.-exp(-uFogP.x*exp(-h*b)*e),uFogP.w);
}
vec3 fogColor(vec3 rd){ float s=max(dot(rd,uSunDir),0.); return uFogCol+uFogSun*(pow(s,6.)*.55+pow(s,48.)*.9); }`;
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export const NLIGHT = 8;

export class Renderer {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; r.autoClear = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(78, 1, .05, 600); this.vmCam = new THREE.PerspectiveCamera(54, 1, .01, 600); this.vmCam.layers.set(1);
    this.fxScene = new THREE.Scene(); this.scale = 1; this.frameMs = 12; this.tier = 2; this.time = 0;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.lights(); this.sky(); this.passes(); this.resize(); addEventListener('resize', () => this.resize());
  }
  lights() {
    const s = this.scene, on = l => { l.layers.enable(1); return l; };
    this.sun = on(new THREE.DirectionalLight(0xffffff, 2)); this.sun.castShadow = true; const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.camera.left = sh.camera.bottom = -38; sh.camera.right = sh.camera.top = 38; sh.camera.near = 1; sh.camera.far = 160; sh.bias = -.0006; sh.normalBias = .035; s.add(this.sun, this.sun.target);
    this.hemi = on(new THREE.HemisphereLight(0x8899bb, 0x33291c, .5)); s.add(this.hemi);
    this.torch = on(new THREE.SpotLight(0xffe2b0, 0, 40, .46, .6, .85)); this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.camera.near = .25; this.torch.shadow.camera.far = 34; this.torch.shadow.bias = -.002; this.torch.shadow.normalBias = .02; s.add(this.torch, this.torch.target);
    // A fixed pool of point lights: the count never changes, so shaders never recompile mid-fight.
    this.pool = []; for (let i = 0; i < NLIGHT; i++) { const p = on(new THREE.PointLight(0xffffff, 0, 20, 1.7)); p.position.y = -999; s.add(p); this.pool.push(p); } this.requests = []; this.persist = new Set();
  }
  // request a light this frame; the brightest-at-the-camera ones win the pool
  light(x, y, z, color, power, range, glow = 1) { this.requests.push({ x, y, z, color, power, range, glow }); }
  addLight(o) { this.persist.add(o); return o; } removeLight(o) { this.persist.delete(o); }
  resolveLights() {
    const c = this.cam.position, all = this.requests; for (const p of this.persist) if (p.on !== false) all.push(p.flicker ? { ...p, power: p.power * (1 - p.flicker + p.flicker * (.5 + .5 * Math.sin(this.time * 11 + p.x * 7) * Math.sin(this.time * 17.3 + p.z * 3))) } : p);
    for (const l of all) { const d = Math.hypot(l.x - c.x, l.y - c.y, l.z - c.z); l.w = d > l.range + 60 ? 0 : l.power * l.range / (6 + d * d * .12); }
    all.sort((a, b) => b.w - a.w); const U = this.fogU;
    for (let i = 0; i < NLIGHT; i++) { const p = this.pool[i], l = all[i]; if (l && l.w > 0) { p.position.set(l.x, l.y, l.z); p.color.set(l.color); p.intensity = l.power; p.distance = l.range; U.uLP.value[i].set(l.x, l.y, l.z, l.range); U.uLC.value[i].set(p.color.r, p.color.g, p.color.b).multiplyScalar(l.power * (l.glow ?? 1) * .0011); } else { p.intensity = 0; p.position.y = -999; U.uLC.value[i].set(0, 0, 0); } }
    this.requests = [];
  }
  sky() {
    this.skyU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uCloud: { value: .6 }, uCloudC: { value: new THREE.Color() }, uStars: { value: 0 }, uMoon: { value: 0 }, uFire: { value: 0 }, uFlash: { value: 0 }, uT: { value: 0 } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.skyU, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: /* glsl */`varying vec3 vD; uniform vec3 uTop,uHor,uSunC,uSunDir,uCloudC; uniform float uCloud,uStars,uMoon,uFire,uFlash,uT;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float a=.5,s=0.; mat2 r=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<6;i++){ s+=a*n(p); p=r*p; a*=.5; } return s; }
      void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(uHor,uTop,pow(clamp(y*1.25,0.,1.),.55)); float s=max(dot(d,uSunDir),0.);
        c+=uSunC*(pow(s,5.)*.22+pow(s,40.)*.35);
        if(uStars>0.&&d.y>0.){ vec2 q=d.xz/(d.y+.35)*190.; vec2 i=floor(q); float r=h(i); c+=uStars*step(.9945,r)*smoothstep(.42,.0,length(fract(q)-.5))*(.5+.5*sin(uT*2.+r*90.))*vec3(.8,.9,1.2); }
        float disc=smoothstep(.99945,.9996,s); if(uMoon>0.){ float md=smoothstep(.9990,.9993,s); vec3 mt=normalize(cross(uSunDir,vec3(0,1,.1))); vec2 mp=vec2(dot(d,mt),dot(d,cross(mt,uSunDir)))*60.; c+=uMoon*md*(vec3(1.7,1.75,1.85)*(.55+.45*fb(mp*1.6+3.))); c+=uMoon*pow(s,220.)*.35*vec3(.6,.7,1.); } else c+=uSunC*disc*14.;
        if(d.y>.0){ vec2 q=d.xz/(d.y+.12); float a=fb(q*.75+uT*.006+vec2(fb(q*1.3-uT*.004)*1.1)); float b=fb(q*2.6-uT*.01); float m=smoothstep(1.-uCloud-.18,1.-uCloud+.38,a*.8+b*.25); float lit=smoothstep(.2,.9,a-b*.35);
          vec3 cc=mix(uCloudC*.42,uCloudC,lit)+uSunC*pow(s,7.)*.5*(1.-m*.6)+uFlash*vec3(.8,.9,1.2)*smoothstep(.3,.9,b)*2.5; c=mix(c,cc,m*smoothstep(.0,.14,d.y)); }
        float g=exp(-abs(d.y-.012)*16.); c+=uFire*g*vec3(1.5,.42,.08)*(.35+.65*fb(vec2(atan(d.x,d.z)*5.,uT*.12)))*(.75+.25*sin(uT*3.+d.x*9.)); 
        c+=uFlash*vec3(.35,.45,.7)*(.4+.6*g); gl_FragColor=vec4(max(c,0.),1.); }` });
    this.skyMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), m); this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = 1e4; this.scene.add(this.skyMesh);
    this.envScene = new THREE.Scene(); this.envSky = new THREE.Mesh(new THREE.IcosahedronGeometry(50, 4), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.skyU, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: m.fragmentShader })); this.envScene.add(this.envSky);
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(49, 24), this.envGround = new THREE.MeshBasicMaterial({ color: 0x14100b })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -1.5; this.envScene.add(gnd); this.pm = new THREE.PMREMGenerator(this.r);
  }
  // atmosphere preset: everything the sky, fog, sun and ambient need, blendable between two presets
  atmosphere(a) {
    this.atm = a; const u = this.skyU; u.uTop.value.set(a.top); u.uHor.value.set(a.hor); u.uSunC.value.set(a.sunC).multiplyScalar(a.sunSky ?? 1); u.uSunDir.value.set(...a.dir).normalize(); u.uCloud.value = a.cloud; u.uCloudC.value.set(a.cloudC); u.uStars.value = a.stars || 0; u.uMoon.value = a.moon || 0; u.uFire.value = a.fire || 0;
    this.sun.color.set(a.sunC); this.sun.intensity = a.sunI * 1.9; this.hemi.color.set(a.hemiS); this.hemi.groundColor.set(a.hemiG); this.hemi.intensity = a.hemiI * 3.0; this.scene.environmentIntensity = (a.env ?? 1) * 1.7;
    const f = this.fogU; f.uFogCol.value.set(a.fogC); f.uFogSun.value.set(a.sunC).multiplyScalar(a.fogSun ?? .4); f.uFogP.value.set(a.fogD, a.fogH ?? .06, a.fogY ?? 0, a.fogMax ?? .97); f.uSunDir.value.copy(u.uSunDir.value); f.uShaft.value = a.shaft ?? .5;
    this.expo = a.expo ?? 1; this.gradeU.uTint.value.set(a.tint ?? 0xffffff); this.gradeU.uSat.value = a.sat ?? .9; this.indoor = !!a.indoor; this.skyMesh.visible = !a.indoor; this.sun.castShadow = a.sunI > .01;
    this.envDirty = true;
  }
  bakeEnv() { if (this.envRT) this.envRT.dispose(); const t = this.r.toneMapping; this.envRT = this.pm.fromScene(this.envScene, .02, .1, 100); this.r.toneMapping = t; this.scene.environment = this.envRT.texture; this.envDirty = false; }
  passes() {
    const mk = (fs, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false });
    const V = n => ({ value: n }); const inv = V(new THREE.Matrix4()), camP = V(new THREE.Vector3()), res = V(new THREE.Vector2()), tD = V(null), t = V(0);
    this.sharedU = { uInv: inv, uCamP: camP, tDepth: tD, uT: t };
    const POS = 'uniform mat4 uInv; uniform vec3 uCamP; uniform sampler2D tDepth; vec3 wpos(vec2 uv,float d){ vec4 p=uInv*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; } float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }';
    // --- ambient occlusion + volumetric shafts, half resolution. rgb = shafts, a = AO
    this.volU = { ...this.sharedU, uRes: res, uSunM: V(new THREE.Matrix4()), tSun: V(null), uSunC: V(new THREE.Color()), uSunOn: V(0), uTorM: V(new THREE.Matrix4()), tTor: V(null), uTorP: V(new THREE.Vector3()), uTorD: V(new THREE.Vector3()), uTorC: V(new THREE.Color()), uTorA: V(new THREE.Vector2(.8, .9)), uProjS: V(1), uDens: V(.02) };
    this.volM = mk(/* glsl */`varying vec2 vUv; ${POS} uniform vec2 uRes; uniform mat4 uSunM,uTorM; uniform sampler2D tSun,tTor; uniform vec3 uSunC,uTorP,uTorD,uTorC; uniform vec2 uTorA; uniform float uSunOn,uProjS,uT,uDens;
      #include <packing>
      void main(){ float d=texture2D(tDepth,vUv).r; if(d<.02){ gl_FragColor=vec4(0.,0.,0.,1.); return; } vec3 P=wpos(vUv,d); vec3 rd=P-uCamP; float len=length(rd); rd/=len; float j=ign(gl_FragCoord.xy+fract(uT*7.)*64.);
        float ao=1.; if(d<1.){ vec2 px=1./uRes; vec3 dx=wpos(vUv+vec2(px.x,0.),texture2D(tDepth,vUv+vec2(px.x,0.)).r)-P, dx2=P-wpos(vUv-vec2(px.x,0.),texture2D(tDepth,vUv-vec2(px.x,0.)).r), dy=wpos(vUv+vec2(0.,px.y),texture2D(tDepth,vUv+vec2(0.,px.y)).r)-P, dy2=P-wpos(vUv-vec2(0.,px.y),texture2D(tDepth,vUv-vec2(0.,px.y)).r);
          vec3 N=normalize(cross(dot(dx,dx)<dot(dx2,dx2)?dx:dx2,dot(dy,dy)<dot(dy2,dy2)?dy:dy2)); float R=.9, rs=clamp(R*uProjS/len,.004,.22), o=0.; float a0=ign(gl_FragCoord.xy)*6.2832;
          for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; float a=a0+float(i)*2.39996; vec2 q=vUv+vec2(cos(a),sin(a)*uRes.x/uRes.y)*rs*sqrt(f); float qd=texture2D(tDepth,q).r; if(qd<.02) continue; vec3 v=wpos(q,qd)-P; float l=length(v); o+=max(dot(v/max(l,1e-3),N)-.12,0.)*smoothstep(R*1.6,R*.2,l); }
          ao=clamp(1.-o/12.*2.6,0.,1.); }
        vec3 L=vec3(0.); float T=min(len,42.); const int S=14; float dt=T/float(S); 
        for(int i=0;i<S;i++){ vec3 p=uCamP+rd*dt*(float(i)+j); 
          if(uSunOn>.5){ vec4 s=uSunM*vec4(p,1.); vec3 c=s.xyz/s.w; float v=1.; if(all(greaterThan(c,vec3(0.)))&&all(lessThan(c,vec3(1.)))) v=step(c.z-.002,unpackRGBAToDepth(texture2D(tSun,c.xy))); L+=uSunC*v*dt*uDens; }
          vec3 q=p-uTorP; float ql=length(q); float ca=dot(q/max(ql,1e-3),uTorD); if(ca>uTorA.x&&uTorC.r>0.){ vec4 s=uTorM*vec4(p,1.); vec3 c=s.xyz/s.w; float v=step(c.z-.004,unpackRGBAToDepth(texture2D(tTor,c.xy))); L+=uTorC*v*smoothstep(uTorA.x,uTorA.y,ca)*dt*(.012+uDens*.7)/(1.+ql*ql*.05); } }
        gl_FragColor=vec4(L,ao); }`, this.volU);
    this.blurU = { tA: V(null), tDepth: tD, uDir: V(new THREE.Vector2()) };
    this.blurM = mk(`varying vec2 vUv; uniform sampler2D tA,tDepth; uniform vec2 uDir; float ld(float d){ return 1./(1.0005-d); } void main(){ float d0=ld(texture2D(tDepth,vUv).r); vec4 s=vec4(0.); float w=0.; for(int i=-4;i<=4;i++){ vec2 u=vUv+uDir*float(i); float k=exp(-float(i*i)*.09)*max(0.,1.-abs(ld(texture2D(tDepth,u).r)-d0)/(d0*.06+.02)); s+=texture2D(tA,u)*k; w+=k; } gl_FragColor=w>0.?s/w:texture2D(tA,vUv); }`, this.blurU);
    // --- fog, flare glow, AO
    const LP = [], LC = []; for (let i = 0; i < NLIGHT; i++) { LP.push(new THREE.Vector4(0, -999, 0, 1)); LC.push(new THREE.Vector3()); }
    this.fogU = { ...this.sharedU, tCol: V(null), tVol: V(null), uFogCol: V(new THREE.Color()), uFogSun: V(new THREE.Color()), uSunDir: V(new THREE.Vector3(0, 1, 0)), uFogP: V(new THREE.Vector4(.01, .05, 0, 1)), uLP: V(LP), uLC: V(LC), uShaft: V(.5), uAO: V(1), uGas: V(new THREE.Vector4(0, 0, 0, 0)), uIndoor: V(0) };
    this.fogM = mk(/* glsl */`varying vec2 vUv; ${POS} ${FOG_GLSL} uniform sampler2D tCol,tVol; uniform vec4 uLP[${NLIGHT}]; uniform vec3 uLC[${NLIGHT}]; uniform float uShaft,uAO,uT; uniform vec4 uGas;
      float hh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float vn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ vec3 c=texture2D(tCol,vUv).rgb; float d=texture2D(tDepth,vUv).r; if(d<.02){ gl_FragColor=vec4(c,1.); return; } vec4 vol=texture2D(tVol,vUv); vec3 P=wpos(vUv,d); vec3 rd=P-uCamP; float len=length(rd); rd/=len; bool sky=d>=1.; 
        float f=sky?fogAmount(uCamP,rd,420.)*exp(-max(rd.y,0.)*9.):fogAmount(uCamP,rd,len); 
        if(!sky){ float m=vn(vec3(P.x*.09-uT*.25,P.y*.22,P.z*.09+uT*.12)); f=clamp(f*(.72+.56*m),0.,1.); float lum=dot(c,vec3(.33)); c*=mix(1.,vol.a,uAO*(1.-smoothstep(.6,3.,lum)*.6)); }
        c=mix(c,fogColor(rd),f); c+=vol.rgb*uShaft;
        if(uGas.w>0.){ float gt=min(len,60.),g=0.; for(int i=0;i<8;i++){ vec3 p=uCamP+rd*gt*(float(i)+ign(gl_FragCoord.xy+fract(uT)*31.))/8.; float r=length(p.xz-uGas.xz); g+=smoothstep(uGas.y,uGas.y*.55,r)*smoothstep(4.5,0.,p.y-1.)*(.35+vn(p*.32+vec3(uT*.2,0.,uT*.13))); } c=mix(c,vec3(.42,.48,.10)*(.25+dot(uFogCol,vec3(.6))*1.4),1.-exp(-g*gt/8.*.075*uGas.w)); }
        // closed-form glow of a point light seen through haze
        for(int i=0;i<${NLIGHT};i++){ vec3 q=uCamP-uLP[i].xyz; float b=dot(rd,q); float cc=dot(q,q)-b*b; float s=inversesqrt(max(cc,.02)); float g=s*(atan((len+b)*s)-atan(b*s)); c+=uLC[i]*g*(1.+uFogP.x*22.); }
        gl_FragColor=vec4(c,1.); }`, this.fogU);
    this.downU = { tA: V(null), uPx: V(new THREE.Vector2()), uFirst: V(0) };
    this.downM = mk('varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst; void main(){ vec3 c=texture2D(tA,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.); c+=texture2D(tA,vUv+o*uPx).rgb; } c/=8.; if(uFirst>.5){ c=min(c,vec3(24.)); float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); } gl_FragColor=vec4(c,1.); }', this.downU);
    this.upU = { tA: V(null), tB: V(null), uPx: V(new THREE.Vector2()), uK: V(.8) };
    this.upM = mk('varying vec2 vUv; uniform sampler2D tA,tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture2D(tA,vUv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y))); gl_FragColor=vec4(texture2D(tB,vUv).rgb+c/16.*uK,1.); }', this.upU);
    // --- final grade
    this.gradeU = { tA: V(null), tB: V(null), tDepth: tD, uT: t, uRes: V(new THREE.Vector2()), uExpo: V(1), uTint: V(new THREE.Color(1, 1, 1)), uSat: V(.9), uHurt: V(0), uLow: V(0), uMask: V(0), uBreath: V(0), uAds: V(0), uFlashW: V(0), uGrain: V(.05), uShock: V(0), uFade: V(0), uMud: V(0) };
    this.gradeM = mk(/* glsl */`varying vec2 vUv; uniform sampler2D tA,tB,tDepth; uniform vec2 uRes; uniform float uT,uExpo,uSat,uHurt,uLow,uMask,uBreath,uAds,uFlashW,uGrain,uShock,uFade,uMud; uniform vec3 uTint;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ return n(p)*.5+n(p*2.1)*.25+n(p*4.3)*.125+n(p*8.7)*.0625; }
      vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x,0.,1.); }
      vec3 S(vec2 u){ return texture2D(tA,u).rgb; }
      void main(){ vec2 u=vUv, c=u-.5; float asp=uRes.x/uRes.y; float r=length(c*vec2(asp,1.)); 
        if(uShock>0.){ u+=c*sin(r*26.-uT*34.)*.006*uShock; }
        float ca=.0009+uHurt*.004+uShock*.006; vec2 o=c*r*ca*4.; vec3 col=vec3(S(u+o).r,S(u).g,S(u-o).b);
        // depth of field when aiming: the world stays sharp, the gun and the frame edge soften
        if(uAds>.01){ float dp=texture2D(tDepth,u).r; float k=uAds*(dp<.02?smoothstep(.05,.42,r)*3.2:smoothstep(.34,.9,r)*2.2); if(k>.05){ vec3 b=vec3(0.); for(int i=0;i<10;i++){ float a=float(i)*2.39996; b+=S(u+vec2(cos(a)/asp,sin(a))*sqrt(float(i)+.5)*.0011*k); } col=mix(col,b/10.,min(1.,k)); } }
        vec2 px=1./uRes; vec3 sh=(S(u+vec2(px.x,0.))+S(u-vec2(px.x,0.))+S(u+vec2(0.,px.y))+S(u-vec2(0.,px.y)))*.25; col=max(col+(col-sh)*.22*(1.-uAds*step(.4,r)),0.);
        col+=texture2D(tB,u).rgb*.55; col*=uExpo*uTint; col+=uFlashW*vec3(1.,.94,.82)*1.6;
        col=aces(col*1.35); float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,uSat*(1.-uLow*.75)); 
        col=mix(col,col*vec3(.94,1.0,1.05),(1.-smoothstep(0.,.45,l))*.55); col=mix(col,col*vec3(1.05,1.,.93),smoothstep(.45,1.,l)*.6);
        float vg=smoothstep(1.05,.28,r); col*=mix(.42,1.,vg);
        float v=fb(u*vec2(asp,1.)*7.); float e=smoothstep(.36,.95,r+v*.42-.2); col=mix(col,vec3(.25,.012,.008)*(.4+v),clamp(e*(uHurt*1.1+uLow*(.5+.18*sin(uT*7.))),0.,.92));
        if(uMud>0.){ float m=smoothstep(.62-uMud*.18,.7,fb(u*vec2(asp,1.)*5.+3.)+.12*r); col=mix(col,vec3(.06,.045,.03),m*uMud*.85); }
        if(uMask>0.){ vec2 q=vec2((abs(c.x*asp)-.36)*1.02,c.y*1.18+.02); float m=length(q*vec2(.82,1.))-.415; float bridge=smoothstep(.08,.0,abs(c.x*asp))*.03; float a=smoothstep(-.015,.03,m+bridge); float fogg=smoothstep(-.24,.0,m)*(.3+.3*uBreath)*(.55+v); col=mix(col,vec3(.5,.55,.5)*(.25+l*.5),fogg*.42*uMask); col=mix(col,vec3(.012,.012,.010)+.03*smoothstep(.05,.0,abs(m-.03)),a*uMask); }
        col*=1.-uFade; col=mix(col*12.92,1.055*pow(max(col,0.),vec3(1./2.4))-.055,step(.0031308,col)); float gr_=h(u*uRes+fract(uT)*91.7)-.5; col+=gr_*uGrain*(.35+.65*smoothstep(.0,.35,l))*(1.-uFade); gl_FragColor=vec4(col,1.); }`, this.gradeU);
  }
  resize() {
    const w = innerWidth, h = innerHeight; const q = settings.quality; this.maxPR = q === 'low' ? .75 : q === 'medium' ? 1 : q === 'ultra' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1.5);
    const pr = this.maxPR * this.scale; this.w = Math.max(320, Math.round(w * pr)); this.h = Math.max(180, Math.round(h * pr)); this.r.setPixelRatio(1); this.r.setSize(this.w, this.h, false); this.r.domElement.style.width = w + 'px'; this.r.domElement.style.height = h + 'px';
    for (const c of [this.cam, this.vmCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    this.targets?.forEach(t => t.dispose()); const HF = THREE.HalfFloatType; const mk = (W, H, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, W | 0), Math.max(1, H | 0), { type: HF, depthBuffer: false, ...o }); t.texture.generateMipmaps = false; return t; };
    const depthTexture = new THREE.DepthTexture(this.w, this.h, THREE.FloatType); this.rtScene = mk(this.w, this.h, { depthBuffer: true, samples: settings.quality === 'low' ? 0 : 4, depthTexture });
    this.rtA = mk(this.w, this.h); this.volA = mk(this.w / 2, this.h / 2); this.volB = mk(this.w / 2, this.h / 2); this.mips = []; let W = this.w / 2, H = this.h / 2; for (let i = 0; i < 6; i++) { this.mips.push([mk(W, H), mk(W, H)]); W /= 2; H /= 2; }
    this.targets = [this.rtScene, this.rtA, this.volA, this.volB, ...this.mips.flat()]; this.sharedU.tDepth.value = depthTexture; this.gradeU.uRes.value.set(this.w, this.h); this.volU.uRes.value.set(this.w / 2, this.h / 2);
  }
  blit(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.qs, this.qc); }
  render(dt) {
    const r = this.r, cam = this.cam; this.time += dt; r.info.reset(); this.skyU.uT.value = this.time; this.sharedU.uT.value = this.time;
    if (this.envDirty) this.bakeEnv(); this.resolveLights();
    // the sun's shadow box follows the camera, snapped to texels so edges never crawl
    const d = this.skyU.uSunDir.value, f = cam.getWorldDirection(this._f ||= new THREE.Vector3()), tx = 76 / 2048; let cx = cam.position.x + f.x * 16, cz = cam.position.z + f.z * 16; cx = Math.round(cx / tx) * tx; cz = Math.round(cz / tx) * tx; this.sun.target.position.set(cx, 0, cz); this.sun.position.set(cx + d.x * 80, d.y * 80, cz + d.z * 80);
    cam.updateMatrixWorld(); const v = this.vmCam; v.position.copy(cam.position); v.quaternion.copy(cam.quaternion); v.updateMatrixWorld();
    const gl = r.getContext(); r.shadowMap.needsUpdate = true; const S1 = this.sun.shadow, S2 = this.torch.shadow; S1.autoUpdate = S2.autoUpdate = false; this.fr = (this.fr || 0) + 1; S1.needsUpdate = this.sun.castShadow && (this.fr & 1) === 0 || !S1.map; S2.needsUpdate = this.torch.intensity > .05 && (this.fr & 1) === 1 || !S2.map; /* the two shadow maps take turns */ r.setRenderTarget(this.rtScene); r.setClearColor(0, 1); r.clear(true, true, false); gl.depthRange(.02, 1); r.render(this.scene, cam); if (this.showVM !== false) { gl.depthRange(0, .0199); const ti = this.torch.intensity; this.torch.intensity = ti * .06; r.render(this.scene, v); this.torch.intensity = ti; } gl.depthRange(0, 1);
    this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    // depth was squeezed into .02..1, so undo that inside the reconstruction matrix
    const M = this.sharedU.uInv.value; M.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 / .98, -.02 / .98 , 0, 0, 0, 1); M.premultiply(cam.projectionMatrixInverse).premultiply(cam.matrixWorld); this.sharedU.uCamP.value.copy(cam.position);
    const V = this.volU, sh = this.sun.shadow, to = this.torch; V.uSunOn.value = sh.map && this.sun.castShadow ? 1 : 0; V.tSun.value = sh.map?.texture; V.uSunM.value.copy(sh.matrix); V.uSunC.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * .1); V.uDens.value = this.fogU.uFogP.value.x;
    V.tTor.value = to.shadow.map?.texture; V.uTorM.value.copy(to.shadow.matrix); V.uTorP.value.setFromMatrixPosition(to.matrixWorld); V.uTorD.value.setFromMatrixPosition(to.target.matrixWorld).sub(V.uTorP.value).normalize(); V.uTorC.value.copy(to.color).multiplyScalar(to.shadow.map ? to.intensity * (this.indoor ? .028 : .045) : 0); V.uTorA.value.set(Math.cos(to.angle), Math.cos(to.angle * .5)); V.uProjS.value = .5 / Math.tan(cam.fov * Math.PI / 360) / cam.aspect;
    this.blit(this.volM, this.volA); this.blurU.tA.value = this.volA.texture; this.blurU.uDir.value.set(2 / this.w, 0); this.blit(this.blurM, this.volB); this.blurU.tA.value = this.volB.texture; this.blurU.uDir.value.set(0, 2 / this.h); this.blit(this.blurM, this.volA);
    this.fogU.tCol.value = this.rtScene.texture; this.fogU.tVol.value = this.volA.texture; this.blit(this.fogM, this.rtA); r.setRenderTarget(this.rtA); r.render(this.fxScene, cam);
    const m = this.mips; this.downU.uFirst.value = 1; let src = this.rtA; for (const [a] of m) { this.downU.tA.value = src.texture; this.downU.uPx.value.set(1 / src.width, 1 / src.height); this.blit(this.downM, a); src = a; this.downU.uFirst.value = 0; }
    let up = m[5][0]; for (let i = 4; i >= 0; i--) { this.upU.tA.value = up.texture; this.upU.tB.value = m[i][0].texture; this.upU.uPx.value.set(1 / up.width, 1 / up.height); this.blit(this.upM, m[i][1]); up = m[i][1]; }
    const G = this.gradeU; G.tA.value = this.rtA.texture; G.tB.value = up.texture; G.uExpo.value = this.expo; this.blit(this.gradeM, null);
    // dynamic resolution: hold the frame rate rather than the pixel count
    this.frameMs += (clamp(dt * 1000, 4, 60) - this.frameMs) * .04; this.adjT = (this.adjT || 0) + dt; if (settings.quality === 'auto' && this.adjT > 1.5) {
      if (this.frameMs > 17.8 && this.scale > .55) { if (this.time - (this.upT ?? -99) < 8) this.cap = this.scale - .05; this.capT = this.time; this.scale = Math.max(.55, this.scale - (this.frameMs > 24 ? .15 : .08)); this.resize(); this.adjT = 0; }
      else if (this.frameMs < 17.1 && this.adjT > 6 && this.scale < (this.time - (this.capT ?? -99) > 60 ? 1 : Math.min(1, this.cap ?? 1))) { this.scale = Math.min(1, this.scale + .08); this.upT = this.time; this.resize(); this.adjT = 0; }
    }
  }
}
