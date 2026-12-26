// Draws the city. Everything on screen is a function of four things: the project, a point of its
// history (0 to steps), the hour of the day and a clock in seconds. That is what makes the video exact.
const City = (() => {
  THREE.ColorManagement.legacyMode = false;
  const canvas = document.getElementById("map");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" }), small = matchMedia("(max-width:760px),(pointer:coarse)").matches;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 1, 4000);
  scene.fog = new THREE.Fog(0xffffff, 200, 900);

  const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), NO_TURN = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), C2 = new THREE.Color();
  const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const CURB = .06; // each folder inside another one stands this much higher
  const uTime = Kit.uTime, uLight = Kit.uLight;
  const NOISE = `float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}\n`;

  /* ---------- light and sky ---------- */
  const ambient = new THREE.HemisphereLight(0xffffff, 0x888877, .6), sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  sun.shadow.bias = -.0006;
  sun.shadow.normalBias = .05;
  scene.add(ambient, sun, sun.target);
  const uSky = { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uSky,
    vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;uniform vec3 zenith,horizon,sunDir,sunCol;uniform float night;
      float h(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.54);}
      void main(){vec3 n=normalize(d);vec3 c=mix(horizon,zenith,pow(clamp(n.y*1.55,0.,1.),.55));
        float s=max(dot(n,sunDir),0.);c+=sunCol*(smoothstep(.99955,.9997,s)*3.+pow(s,220.)*.5+pow(s,9.)*.16);
        c+=night*step(.996,h(floor(n*210.)))*smoothstep(.34,.08,length(fract(n*210.)-.5))*smoothstep(.05,.4,n.y)*1.6;
        gl_FragColor=vec4(c,1.);}`
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  /* ---------- water: mirrors the city ---------- */
  const water = new THREE.Reflector(new THREE.CircleGeometry(2900, 48), {
    textureWidth: 1024, textureHeight: 1024, multisample: 0, clipBias: .002,
    shader: {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 }, deep: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, shore: { value: new THREE.Vector2() }, fogRange: { value: new THREE.Vector2() }, foam: { value: 1 } },
      vertexShader: "uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 w;void main(){vUv=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}",
      fragmentShader: NOISE + `uniform sampler2D tDiffuse;uniform float time,foam;uniform vec3 deep,horizon,sunDir,sunCol;uniform vec2 shore,fogRange;varying vec4 vUv;varying vec3 w;
        float wave(vec2 p){return noise(p*.55+time*vec2(.32,.21))*.55+noise(p*1.3-time*vec2(.27,.4))*.3+noise(p*.13+time*.06)*.9;}
        void main(){
          vec3 v=cameraPosition-w;float dist=length(v);v/=dist;
          float e=.12+dist*.0025,calm=1./(1.+dist*.011),h=wave(w.xz);
          vec3 n=normalize(vec3((h-wave(w.xz+vec2(e,0)))/e*.17*calm,1.,(h-wave(w.xz+vec2(0,e)))/e*.17*calm));
          float f=.03+.97*pow(1.-max(dot(v,n),0.),4.);
          vec4 uv=vUv;uv.xy+=n.xz*vec2(.16,.42)*uv.w;
          vec3 mirror=texture2DProj(tDiffuse,uv).rgb;
          vec3 c=mix(deep*(.86+.28*h),mirror,clamp(f+.16,0.,.92));
          c+=sunCol*pow(max(dot(reflect(-v,n),sunDir),0.),420.)*2.2;
          vec2 q=abs(w.xz)-shore.x+shore.y;float edge=length(max(q,0.))+min(max(q.x,q.y),0.)-shore.y;
          float ring=smoothstep(2.6,.0,edge+noise(w.xz*.9+time*.15)*1.6)+.55*smoothstep(.35,.0,abs(edge-2.6-1.1*sin(time*.5+noise(w.xz*.12)*6.)))*noise(w.xz*1.7);
          c=mix(c,vec3(.93,.97,.96)*foam,clamp(ring,0.,1.)*.62);
          gl_FragColor=vec4(mix(c,horizon,smoothstep(fogRange.x,fogRange.y,dist)),1.);}`
    }
  });
  water.getRenderTarget().stencilBuffer = true; // asks for a 24 bit depth buffer
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2.3;
  scene.add(water);
  const uWater = water.material.uniforms, mirror = water.onBeforeRender;
  let mirrorHeld = false; // a poster is drawn in tiles that share one reflection

  /* ---------- materials ---------- */
  const plain = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...more });
  /* Rooms that do not exist (interior mapping): for every pixel of glass the line of sight is followed into a box
   * behind it, to the wall, floor or ceiling it would hit. One flat layer in the middle holds the furniture. */
  const ROOMS = `vec3 hue(float a){return .5+.42*cos(6.283*(a+vec3(0.,.33,.67)));}
    float inBox(vec2 p,vec2 at,vec2 half_){vec2 d=abs(p-at)-half_;return step(max(d.x,d.y),0.);}
    vec4 someone(vec2 m,float x,float k){ // the same block people as in the street
      vec4 o=vec4(0.);m.x-=x;
      o=mix(o,vec4(vec3(.05,.06,.1),1.),inBox(m,vec2(0.,.08),vec2(.048,.085))*step(.007,abs(m.x)));
      o=mix(o,vec4(hue(k*3.7)*.7,1.),inBox(m,vec2(0.,.228),vec2(.08,.062)));
      o=mix(o,vec4(mix(vec3(.8,.55,.38),vec3(.3,.17,.1),fract(k*9.)),1.),step(length(m-vec2(0.,.335)),.042));
      return mix(o,vec4(vec3(.09,.06,.04),1.),step(length(m-vec2(0.,.352)),.042)*step(.345,m.y));
    }
    vec3 roomAt(vec3 q,vec2 p,vec2 size,float deep,float k,int kind,float on,vec3 tint,float day){ // kind: 0 home, 1 office, 2 shop
      if(abs(q.x)<1e-4)q.x=1e-4;if(abs(q.y)<1e-4)q.y=1e-4;
      float tx=((q.x>0.?size.x:0.)-p.x)/q.x,ty=((q.y>0.?size.y:0.)-p.y)/q.y,tz=deep/q.z,t=min(min(tx,ty),tz),k2=fract(k*17.3),k3=fract(k*43.7),k4=fract(k*91.1),glow=0.,a;
      vec3 h=vec3(p+q.xy*t,q.z*t),e=vec3(min(h.xy,size-h.xy),deep-h.z),c,wall=mix(vec3(.76,.71,.62),hue(k2),kind==0?.3:.08);
      if(t==tz){
        c=wall;a=min(e.x,e.y);
        float x=h.x-size.x*(.18+.64*k3);
        if(k4<.4&&kind<2)c=mix(c,vec3(.33,.21,.13)*(1.-.25*step(abs(x),.055)*step(abs(h.y-.27),.1)),step(abs(x),.085)*step(h.y,.44));
        else if(k4<.75&&kind<2){c=mix(c,vec3(.93,.9,.84),step(abs(x),.12)*step(abs(h.y-.35),.08));c=mix(c,hue(k+h.y*1.6),step(abs(x),.105)*step(abs(h.y-.35),.065));}
        else if(kind<2){float b=hash(vec2(floor(h.x/.022),floor(h.y/.1))+k);c=mix(c,vec3(.26,.16,.1),step(abs(x),.15)*step(h.y,.44));c=mix(c,hue(b)*.7,step(abs(x),.135)*step(.12,fract(h.y/.1))*step(fract(h.y/.1),.55+.35*b)*step(h.y,.41));}
      }else if(t==ty){
        a=min(e.x,e.z);
        if(q.y>0.){c=vec3(.84);glow=kind==0?1.-step(.07,length(h.xz-vec2(size.x,deep)*.5)):step(abs(fract(h.z/.3)-.5),.13)*step(.05,e.x);}
        else{c=mix(vec3(.45,.29,.17),vec3(.34,.32,.3),kind==1?1.:k2*.4)*(.86+.2*step(.5,fract(h.x/.1)));if(kind==0)c=mix(c,hue(k3)*.75,step(length((h.xz-vec2(size.x*.5,deep*.55))/vec2(size.x*.34,deep*.32)),1.));}
      }else{c=wall*.88;a=min(e.y,e.z);}
      if(kind==2&&t!=ty){ // shelves with things of the same family of colours, on the three walls
        float s=t==tz?h.x:h.z,row=h.y/.105,q1=hash(vec2(floor(s/.052),floor(row))+k*50.),up=fract(row);
        c=mix(c*.85,mix(vec3(.8,.72,.58),hue(k3+.16*fract(q1*37.)),.6)*(.55+.6*fract(q1*91.)),step(.22,q1)*step(up,.42+.4*fract(q1*37.))*step(.1,fract(s/.052))*step(h.y,.42));c=mix(c,vec3(.3,.19,.11),step(up,.12)*step(h.y,.43));
      }
      c*=.55+.45*smoothstep(0.,.13,a);
      float far=h.z,zm=deep*(kind==2?.2:.34+.2*k3),tm=zm/q.z;
      if(tm<t){
        vec2 m=p+q.xy*tm;vec4 f=vec4(0.);float x0=size.x*(.3+.4*k4),x1=x0+(k2>.5?.27:-.27),shine=0.;
        if(kind==0){
          vec3 cloth=hue(k3*2.3)*.62;
          if(k<.62){f=mix(f,vec4(cloth*.8,1.),inBox(m,vec2(x0,.1),vec2(.17,.1)));f=mix(f,vec4(cloth,1.),inBox(m,vec2(x0,.055),vec2(.2,.055)));f=mix(f,vec4(cloth*1.1,1.),inBox(vec2(abs(m.x-x0),m.y),vec2(.185,.07),vec2(.022,.07)));}
          else{f=mix(f,vec4(.36,.22,.13,1.),max(inBox(m,vec2(x0,.145),vec2(.17,.011)),inBox(vec2(abs(m.x-x0),m.y),vec2(.14,.07),vec2(.01,.07))));f=mix(f,vec4(.9,.88,.8,1.),inBox(m,vec2(x0+.05,.175),vec2(.02,.02)));}
          if(k2<.45){f=mix(f,vec4(.12,.12,.12,1.),inBox(m,vec2(x1,.17),vec2(.005,.17)));shine=inBox(m,vec2(x1,.375),vec2(.055-.3*max(0.,m.y-.375),.04));f=mix(f,vec4(.95,.85,.66,1.),shine);}
          else{f=mix(f,vec4(.16,.36,.12,1.)*vec4(vec3(.7+.6*hash(floor(m*60.))),1.),step(length((m-vec2(x1,.19))/vec2(.075,.12)),.86+.2*sin(atan(m.y-.19,m.x-x1)*9.)));f=mix(f,vec4(.72,.42,.28,1.),inBox(m,vec2(x1,.04),vec2(.034,.04)));}
          if(fract(k*7.7)>.7){vec4 w=someone(m,size.x*(.2+.6*fract(k*5.1)),k);f=mix(f,vec4(w.rgb,1.),w.a);}
        }else if(kind==1){
          float cell=.34,mx=(fract(m.x/cell)-.5)*cell,who=hash(vec2(floor(m.x/cell),k*31.));
          if(who>.5){vec4 w=someone(m-vec2(0.,-.06),(floor(m.x/cell)+.5)*cell,who);f=vec4(w.rgb,w.a);}
          f=mix(f,vec4(.62,.5,.36,1.),inBox(m,vec2(size.x*.5,.143),vec2(size.x*.5-.05,.01)));f=mix(f,vec4(.4,.41,.42,1.),step(abs(abs(mx)-.15),.006)*step(m.y,.135));
          shine=inBox(vec2(mx,m.y),vec2(-.06,.2),vec2(.05,.034));f=mix(f,vec4(.03,.035,.04,1.),inBox(vec2(mx,m.y),vec2(-.06,.2),vec2(.056,.04)));f=mix(f,vec4(.25,.45,.62,1.),shine);
        }else{vec4 w=someone(m,size.x*.2,k);if(k2>.35)f=w;w=someone(m,size.x*.82,k3);if(k4>.4)f=mix(f,vec4(w.rgb,1.),w.a);}
        if(f.a>.5){c=f.rgb;far=zm;glow=shine*(kind==1?.5:1.);}
      }
      return c*((1.-.5*far/deep)*day+on*tint*(kind==0?.75:kind==1?.85:.5))+glow*on*tint*1.3;
    }\n`;
  // One material for every wall. aStyle = [look + its own seed, stands on the ground, has shops]
  const facade = kind => { // 0 walls, 1 silos, 2 round towers
    const m = plain(0xffffff, { roughness: .82, metalness: .02 });
    m.defines = { ...m.defines, ...(kind === 1 ? { RIBS: 1 } : kind === 2 ? { ROUND: 1 } : {}) };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uLight, uZenith: uSky.zenith, uHorizon: uSky.horizon });
      s.vertexShader = "attribute vec3 aStyle;varying vec3 vP,vN0,vW;flat varying vec3 vSt,vT;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vT=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vP=position*vT;vN0=normal;vSt=aStyle;vW=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;`);
      s.fragmentShader = "uniform float uLight;uniform vec3 uZenith,uHorizon;varying vec3 vP,vN0,vW;flat varying vec3 vSt,vT;\n" + NOISE + ROOMS + `
        vec3 skyAt(vec3 r){vec3 c=mix(uHorizon,uZenith,pow(clamp(r.y*1.5,0.,1.),.55));float a=atan(r.z,r.x)*7.;return mix(c,uHorizon*.3,step(r.y,.06+.4*hash(vec2(floor(a),3.)))*.7);}
        float edge(float a,float x,float w){return smoothstep(a-w,a+w,x);}\n` + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        vec3 lang=diffuseColor.rgb,glassOut=vec3(0.);float glassy=0.;
        #ifdef RIBS
          diffuseColor.rgb=mix(lang,vec3(.72,.7,.64),.35)*(.74+.26*smoothstep(.05,.2,abs(fract(vP.y/.36)-.5)))*(.97+.05*step(.5,fract(atan(vN0.z,vN0.x)*2.55)));
        #else
        if(abs(vN0.y)<.5){
          vec3 nw=normalize(vec3(vN0.x,0.,vN0.z));vec2 tg;float side,wide,y=vP.y;
          #ifdef ROUND
            float an=atan(nw.z,nw.x);tg=vec2(-nw.z,nw.x);side=an*vT.x*.5;wide=3.14159*vT.x;
          #else
            tg=abs(vN0.x)>.5?vec2(0.,1.):vec2(1.,0.);side=dot(vP.xz,tg);wide=dot(vT.xz,tg);
          #endif
          float style=floor(vSt.x+.001),seed=fract(vSt.x),g=vSt.z*.66,cell;vec4 hole;vec3 wall,trim=vec3(.7,.66,.56);
          if(style<.5){cell=.48;hole=vec4(.25,.75,.17,.8);wall=mix(lang,vec3(.34,.15,.09),.14)*(.78+.3*seed);}
          else if(style<1.5){cell=1.24;hole=vec4(.012,.988,.34,.86);wall=mix(lang,vec3(.76,.74,.7),.15);}
          else if(style<2.5){cell=.42;hole=vec4(.27,.73,.04,.96);wall=mix(lang,vec3(.7,.6,.45),.2);}
          else if(style<3.5){cell=.56;hole=vec4(.28,.72,.06,.8);wall=mix(lang,vec3(.88,.8,.66),.22);}
          else if(style<4.5){cell=.5;hole=vec4(.03,.97,.045,.955);wall=mix(vec3(.05,.06,.07),lang,.55);}
          else{cell=.62;hole=vec4(.14,.86,.2,.87);wall=mix(lang,vec3(.52,.51,.48),.2);}
          bool shop=vSt.z>.5&&y<g;
          if(shop){cell=.75;hole=vec4(.06,.94,.17,.97);}
          float n=max(1.,floor(wide/cell+.5)),cw=wide/n,floors=floor((vT.y-g-.08)/.62);
          #ifdef ROUND
            float face=0.;
          #else
            float face=dot(floor(nw.xz*1.2+.5),vec2(7.,13.)); // whole numbers, or the noise shows
          #endif
          vec2 size=vec2(cw,shop?.48:.62),u=vec2(side/cw+.5*n,shop?y/.48:(y-g)/.62),f=fract(u),id=floor(u),px=fwidth(vec2(side,y)),w=px/size;
          float fine=max(px.x,px.y),close=1.-smoothstep(.009,.03,fine),blur=smoothstep(.3,.95,max(w.x,w.y)),trims=1.-smoothstep(.012,.04,fine);
          float full=shop?step(y,.48):step(0.,u.y)*step(u.y,floors);
          vec2 e=w*.7;
          float pane=edge(hole.x,f.x,e.x)*(1.-edge(hole.y,f.x,e.x))*edge(hole.z,f.y,e.y)*(1.-edge(hole.w,f.y,e.y))*full;
          // the wall itself
          vec3 c=wall*(.94+.12*noise(vec2(side*4.,y*.7)+seed*40.))*(.97+.06*noise(vec2(side,y)*19.));
          if(style<.5&&!shop){vec2 br=vec2(side/.075+.5*mod(floor(y/.026),2.),y/.026),bl=fract(br);float far=1.-smoothstep(.004,.012,fine);c*=1.+far*(.22*hash(floor(br))-.11);c=mix(c,trim*.8,far*.42*max(step(bl.x,.1),step(bl.y,.18)));}
          float over=edge(hole.x-.07,f.x,e.x)*(1.-edge(hole.y+.07,f.x,e.x))*full*trims;
          if(!shop){
            if(style<.5||style>2.5&&style<3.5)c=mix(c,trim,over*(edge(hole.z-.085,f.y,e.y)*(1.-edge(hole.z,f.y,e.y))+(style<.5?edge(hole.w,f.y,e.y)*(1.-edge(hole.w+.085,f.y,e.y)):0.)));
            if(style>2.5&&style<3.5&&seed>.4){float sh=edge(hole.x-.19,f.x,e.x)*(1.-edge(hole.x-.02,f.x,e.x))+edge(hole.y+.02,f.x,e.x)*(1.-edge(hole.y+.19,f.x,e.x));c=mix(c,lang*.34*(.8+.4*step(.4,fract(f.y*17.))*close+.2*(1.-close)),sh*edge(hole.z,f.y,e.y)*(1.-edge(hole.w,f.y,e.y))*full*trims);}
            if(style>1.5&&style<2.5)c=mix(c,lang*.5,edge(hole.x,f.x,e.x)*(1.-edge(hole.y,f.x,e.x))*full*trims);
            if(style>.5&&style<1.5)c*=1.-.25*trims*(1.-edge(.05,f.y,e.y))*full;
            if(style>4.5)c*=1.-.3*trims*max(1.-edge(.015,f.x,e.x),1.-edge(.02,f.y,e.y))*full;
          }else c=mix(vec3(.1,.1,.105),lang*.45,.35);
          // the window: glass in front of a room
          float m=mix(pane,(hole.y-hole.x)*(hole.w-hole.z)*full,blur);
          if(m>.002){
            float pair=cell>1.||shop?1.:2.,start=floor(id.x/pair)*pair,many=min(pair,n-start); // two windows share a room
            vec2 rid=vec2(start,id.y);
            float r=hash(rid+floor(seed*89.)+face+(shop?31.:0.)),r2=hash(id*1.7+floor(seed*53.)+face),on=step(1.-uLight*(shop?.88:.42),r)*(.6+.7*fract(r*17.));
            vec3 eye=normalize(vW-cameraPosition),tint=mix(vec3(1.75,1.0,.42),vec3(1.35,1.25,1.05),style>.5&&style<1.5||style>3.5?.8:step(.8,fract(r*29.))),room=vec3(.05,.055,.06)*(1.-uLight*.7)+mix(on*.6,uLight*.2,blur)*tint;
            float fres=.04+.96*pow(1.-max(dot(-eye,nw),0.),5.);
            /* Few rooms are open to the street: most have a curtain or a blind, or are dark behind the glass. A room with the light
             * on at night is never one of the dark ones, so nothing goes out when you come near. kept: 0 open, 1 closed, 2 dark, 3 shutter */
            float r3=fract(r*53.7+seed*7.1),lamp=step(shop?.12:.58,r),kept=shop?(lamp<.5?3.:r3<.72?0.:r3<.86?2.:3.):lamp>.5?(r3<.42?0.:1.):(r3<.07?0.:r3<.42?1.:2.);
            if(shop&&kept>1.5)on*=kept>2.5?0.:.1;
            if(close>.01&&pane>.01&&kept>2.5){ // the metal shutter of a shop that is closed
              float rib=fract(y/.03);room=mix(room,mix(vec3(.4,.41,.42),lang,.25)*(.62+.38*smoothstep(0.,.45,rib)*(1.-smoothstep(.75,1.,rib)))*(.42*(1.-uLight)+.05),close);
            }else if(close>.01&&pane>.01&&kept>.5&&kept<1.5){ // a curtain with its folds, or a blind that is not always all the way down
              float across=(u.x-id.x)*size.x,k3=fract(r2*37.),office=step(.5,style)*step(style,1.5)+step(3.5,style),slat=fract(f.y*size.y/.02),down=office>.5||k3>.45?hole.z+(hole.w-hole.z)*(k3>.8?.45*fract(k3*50.):0.):0.;
              vec3 cloth=mix(vec3(.78,.74,.66),hue(fract(r*7.+seed*3.)),office>.5?.05:.22)*(down>0.?.72+.28*smoothstep(0.,.3,slat)*(1.-.7*smoothstep(.8,1.,slat)):.8+.2*sin(across*150.+2.*sin(across*31.+r2*6.)));
              vec3 shut=cloth*(.3*(1.-uLight)+.012+on*tint*.5*(.75+.25*f.y));
              room=mix(room,mix(shut,vec3(.02,.022,.026)+on*tint*.35,down>0.?1.-smoothstep(down-.01,down+.01,f.y):0.),close);
            }else if(close>.01&&pane>.01&&kept>.5){ // nobody there: only the first steps of the floor can be guessed
              room=mix(room,(shop?vec3(.05,.052,.056):vec3(.03,.033,.038))*(1.-uLight*.75)*(1.3-.6*f.y)+on*tint*.4,close);
            }else if(close>.01&&pane>.01){
              vec3 q=vec3(dot(eye.xz,tg),eye.y,max(.001,-dot(eye,nw)));
              vec3 in_=roomAt(q,vec2((u.x-start)*cw,f.y*size.y),vec2(many*cw,size.y),shop?.8:cell>1.?1.4:.85,fract(r*61.+seed),shop?2:style>.5&&style<1.5||style>3.5?1:0,on,tint,shop?.55-.2*uLight:.48*(1.-uLight)+.014);
              if(!shop&&r2>.5){float cu=step(mix(.24,.44,fract(r2*91.)),abs(f.x-.5)/(hole.y-hole.x));in_=mix(in_,mix(vec3(.74,.68,.58),hue(seed*3.),.18)*(.8+.2*sin(f.x*size.x*(style>.5&&style<1.5?90.:230.)))*(.34*(1.-uLight)+.02+on*tint*.55),cu);}
              room=mix(room,in_,close);
            }
            vec3 sky=skyAt(reflect(eye,nw))*(style>3.5&&style<4.5&&!shop?mix(vec3(1.),lang*2.,.5):vec3(1.));
            glassOut=mix(room,sky,clamp(fres+(shop?.04:style>3.5&&style<4.5?mix(.44,.27,close):mix(.15,.09,close))+(kept>1.5&&kept<2.5?.13*close:0.),0.,.94)*(kept>2.5?1.-close:1.));
            vec2 d=min(f-hole.xz,hole.yw-f)*size;
            float top=(hole.w-f.y)*size.y,bars=max(1.-smoothstep(.012,.012+px.x,d.x),1.-smoothstep(.012,.012+px.y,d.y));
            if(style<.5||style>2.5&&style<3.5||style>4.5)bars=max(bars,1.-smoothstep(.006,.006+px.x,abs(f.x-.5)*size.x));
            if(style<.5)bars=max(bars,1.-smoothstep(.006,.006+px.y,abs(f.y-.5)*size.y));
            if(shop){float door=step(.36,f.x)*step(f.x,.64)*step(.5,hash(id+seed));bars=max(bars,door*max(1.-smoothstep(.008,.008+px.x,min(abs(f.x-.36),abs(f.x-.64))*size.x),1.-smoothstep(.006,.006+px.x,abs(f.x-.5)*size.x)));}
            glassOut*=mix(1.,.35+.65*smoothstep(0.,.055,top),trims);
            float bar=bars*trims*(1.-blur);
            c=mix(c,style<.5||style>1.5&&style<3.5?vec3(.62,.59,.52):vec3(.06,.065,.07),pane*bar);
            glassy=m*(1.-bar);
          }
          diffuseColor.rgb=mix(c,vec3(.015),glassy);
        }else{
          float d=noise(vP.xz*1.4+vSt.x*40.);
          diffuseColor.rgb=mix(vec3(.36,.345,.31),lang,.5)*(.84+.2*d+.1*noise(vP.xz*23.));
        }
        #endif
        float low=mix(1.,mix(.55,1.,smoothstep(0.,1.1,vP.y)),vSt.y);diffuseColor.rgb*=low;`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.16,glassy);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glassOut*glassy;");
    };
    m.customProgramCacheKey = () => "facade" + kind;
    return m;
  };
  const tiles = () => { // rows of roof tiles
    const m = plain(0xffffff, { roughness: .9 });
    m.onBeforeCompile = s => {
      s.vertexShader = "varying vec3 vP;varying float vA;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 big=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vP=position*big;vA=abs(normal.x)>abs(normal.z)?vP.z:vP.x;`);
      s.fragmentShader = "varying vec3 vP;varying float vA;\n" + NOISE + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        vec2 q=vec2(vA/.085,vP.y/.05);q.x+=.5*mod(floor(q.y),2.);vec2 w=fwidth(q),f=fract(q);float k=1.-smoothstep(.3,1.,max(w.x,w.y));
        diffuseColor.rgb*=.8*(1.+k*(.3*hash(floor(q))-.15-.42*(1.-smoothstep(.0,.22,f.y))-.2*step(f.x,.07)));`);
    };
    m.customProgramCacheKey = () => "tiles";
    return m;
  };
  const speckled = (color, size = .35, amount = .3, tiles = 0) => {
    const m = plain(color, { roughness: .95 });
    m.onBeforeCompile = s => {
      s.vertexShader = "varying vec3 vW;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vW=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
          vW=(modelMatrix*vec4(position,1.)).xyz;
        #endif`);
      s.fragmentShader = "varying vec3 vW;\n" + NOISE + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb*=${(1 - amount / 2).toFixed(3)}+${amount.toFixed(3)}*(noise(vW.xz*${size.toFixed(3)})*.6+noise(vW.xz*${(size * 6).toFixed(3)})*.4);
        ${tiles ? `{vec2 q=vW.xz/${tiles.toFixed(2)},e=fwidth(q),l=abs(fract(q)-.5);float line=max(smoothstep(.5-e.x*1.5-.02,.5,l.x),smoothstep(.5-e.y*1.5-.02,.5,l.y));
          diffuseColor.rgb*=(.95+.1*hash(floor(q)))*(1.-.24*line*(1.-smoothstep(.12,.5,max(e.x,e.y))));}` : ""}`);
    };
    m.customProgramCacheKey = () => `speckled${size},${amount},${tiles}`;
    return m;
  };
  const glowMaterial = () => new THREE.MeshBasicMaterial({ map: halo, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const halo = (() => {
    const c = document.createElement("canvas"), g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    c.width = c.height = 64;
    r.addColorStop(0, "#fff"); r.addColorStop(.35, "#777"); r.addColorStop(1, "#000");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  /* ---------- shapes, all standing on y = 0 and one unit big ---------- */
  const stood = g => g.translate(0, .5, 0);
  const box = stood(new THREE.BoxGeometry(1, 1, 1)), ball = new THREE.IcosahedronGeometry(.5, 1);
  const round = stood(new THREE.CylinderGeometry(.5, .5, 1, 20)), lid = stood(new THREE.ConeGeometry(.5, 1, 20));
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shape = points => new THREE.Shape(points.map(p => new THREE.Vector2(...p)));
  const slab = (s, depth) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  const roofX = slab(shape([[-.5, 0], [.5, 0], [0, 1]]), 1).translate(0, 0, -.5).rotateY(Math.PI / 2), roofZ = roofX.clone().rotateY(Math.PI / 2);
  const hull = slab(shape([[-1.5, -.45], [.7, -.5], [1.7, 0], [.7, .5], [-1.5, .45]]), .55).rotateX(-Math.PI / 2);
  const sail = slab(shape([[-.9, 0], [.75, 0], [.1, 3]]), .04);
  const rounded = (half, r) => {
    const s = new THREE.Shape(), a = half - r;
    s.absarc(a, a, r, 0, Math.PI / 2); s.absarc(-a, a, r, Math.PI / 2, Math.PI); s.absarc(-a, -a, r, Math.PI, Math.PI * 1.5); s.absarc(a, -a, r, Math.PI * 1.5, Math.PI * 2);
    return s;
  };

  /* ---------- drawing only what is on screen ----------
   * Static things are sorted by blocks of the map. Every frame each block is looked at: off screen it is skipped,
   * close it uses the detailed model, far the simple one, and tiny things are left out. Three groups:
   * `seen` is that selection, `whole` is the entire city with simple models, for the shadows and the reflection
   * in the water (which look at other places), `cast_` the part of it whose shadows can be seen from the street,
   * and `alive` is what moves by itself. */
  const BLOCK = 9, group = new THREE.Group(), seen = new THREE.Group(), whole = new THREE.Group(), cast_ = new THREE.Group(), alive = new THREE.Group();
  scene.add(group, seen, whole, cast_, alive);
  let mirroring = false, detail = small ? .55 : 1;
  scene.onBeforeRender = () => { seen.visible = alive.visible = !mirroring; whole.visible = mirroring; cast_.visible = false; if (clouds) clouds.visible = !mirroring; }; // seen from below, clouds would only stain the water
  const shadowMatrices = sun.shadow.updateMatrices; // runs after the list of the screen is made and before the shadows are drawn
  sun.shadow.updateMatrices = function (...a) { shadowMatrices.apply(this, a); seen.visible = false; cast_.visible = alive.visible = focus.range > 0; whole.visible = !focus.range; };
  let drawn = 0;
  const mirrored = new THREE.Matrix4(); let still = 0;
  water.onBeforeRender = (...a) => { if (mirrorHeld || focus.range && drawn % (focus.range > 60 ? 2 : 6) !== 1) return;
    M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); // from above, and looking from the same place, one of every four is enough for what moves
    if (mirrored.equals(M) && still++ % 4 !== 3) return;
    mirrored.copy(M);
    const e = camera.projectionMatrix.elements; // the mirrored camera has its right at the left, so a view moved to one side is moved to the other
    mirroring = true; e[8] = -e[8]; mirror(...a); e[8] = -e[8]; mirroring = false;
  }; // from the street the sea is far away

  let buildings = [], sets = [], moving = [], signs = [], cranes = null, clouds = null, cranesAt = [], beacons = null, side = 100, tallest = 10, steps = 160, time = 160, hour = 12, clock = 0, colorOf = b => b.language, filter = null, picked = -1;
  const eye = { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), old: new THREE.Matrix4(), scale: 1, near: 0 }, spare = new THREE.Vector3(), ballOf = new THREE.Sphere(), light = new THREE.Frustum();
  const kit = Kit.material(), kitEdge = Kit.material({ fixed: true }), kitPeople = Kit.material({ people: true }), peopleShadow = Kit.shadowMaterial({ people: true }), leafy = "leafy", leafShade = Kit.leafShade(), leafDepth = Kit.leafDepth();
  kit.userData.bare = Kit.material(); kitEdge.userData.bare = Kit.material({ fixed: true }); // three.js needs another material for copies without their own colour
  [kit, kitEdge, kitPeople, leafShade, leafDepth, kit.userData.bare, kitEdge.userData.bare].forEach(m => { m.userData.keep = true; });
  /* The stretch of the way in which a model with a detailed and a simple version is drawn, from the pixels that one unit
   * takes there. Models with the same limits share it, with its two materials. */
  const bands = new Map(), OVERLAP = .84;
  function band(least, most) {
    const key = least + "|" + most;
    if (!bands.has(key)) {
      const range = { value: new THREE.Vector4(-1, 0, 1e8, 2e8) }, b = { least, most, range, leafy: Kit.leafMaterial(range), kit: Kit.material({ range }) };
      b.leafy.userData.keep = b.kit.userData.keep = true;
      bands.set(key, b);
    }
    return bands.get(key);
  }
  function measureBands() {
    bands.forEach(({ least, most, range }) => { const end = eye.scale * detail / least, start = eye.scale * detail / most; range.value.set(most < Infinity ? start * OVERLAP : -1, most < Infinity ? start : 0, end * OVERLAP, end); });
  }
  const instanced = (array, size) => { const a = new THREE.InstancedBufferAttribute(array, size); a.setUsage(THREE.DynamicDrawUsage); return a; };
  function copies(geometry, material, n, data = {}) { // data: arrays to share, or the size of new ones
    const g = new THREE.BufferGeometry(), mesh = new THREE.InstancedMesh(g, data.color ? material : material.userData.bare || material, 1), get = (name, size) => instanced(data[name]?.length ? data[name] : new Float32Array(n * size), size);
    for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
    g.setIndex(geometry.index);
    mesh.instanceMatrix = get("matrix", 16); mesh.count = n; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    if (data.color) mesh.instanceColor = get("color", 3);
    for (const k of ["aStyle", "aPose"]) if (data[k]) g.setAttribute(k, get(k, 3));
    mesh.userData.slots = [["matrix", mesh.instanceMatrix, 16], ["color", mesh.instanceColor, 3], ["aStyle", g.attributes.aStyle, 3], ["aPose", g.attributes.aPose, 3]].filter(s => s[1]);
    return mesh;
  }
  // The model itself is shared with other copies, so only what belongs to this one is freed
  function letGo(g) { for (const k in g.attributes) if (!g.attributes[k].isInstancedBufferAttribute) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
  /**
   * Many equal objects that stay in their place.
   * levels: from detailed to simple, [pixels it needs, geometry, material, geometry, material...]. size: how big one is, to know its pixels.
   * place(o, k) leaves the matrix in M, where k comes from level(o, time) and is how much of it exists.
   * fade: each one goes from a level to the next little by little, by its own distance. shadow: its geometry with leaves.
   */
  function many(levels, list, { place, level = null, color = null, owners = false, extra = null, simple, cast = true, receive = true, size = 1, spot = o => o, wide = 1, tall = 1, fade = false, shadow = null }) {
    if (!list.length) return null;
    const near = o => { const p = spot(o); return Math.floor((p.x + 999) / BLOCK) * 999 + Math.floor((p.z + 999) / BLOCK); };
    list = list.map(o => [near(o), o]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
    const n = list.length, data = { matrix: new Float32Array(n * 16) }, sizes = new Float32Array(n).fill(-1), blocks = [], value = (v, o) => typeof v === "function" ? v(o) : v;
    if (color || owners) data.color = new Float32Array(n * 3);
    if (color) list.forEach((o, i) => C.set(color(o)).toArray(data.color, i * 3));
    for (const k in extra) { data[k] = new Float32Array(n * 3); list.forEach((o, i) => data[k].set(extra[k](o), i * 3)); }
    list.forEach((o, i) => {
      const p = spot(o), k = near(o), r = value(wide, o);
      let b = blocks[blocks.length - 1];
      if (!b || b.k !== k) blocks.push(b = { k, from: i, to: i, box: new THREE.Box3(), at: 0, away: 0 });
      b.to = i + 1;
      b.box.expandByPoint(spare.set(p.x - r, p.y - .5, p.z - r)); b.box.expandByPoint(spare.set(p.x + r, p.y + value(tall, o), p.z + r));
    });
    const own = Object.fromEntries(Object.keys(data).map(k => [k, 3])), stretch = fade && levels.map((l, i) => band(l[0] / size, i ? levels[i - 1][0] / size : Infinity));
    blocks.forEach(b => { b.long = b.box.min.distanceTo(b.box.max); });
    const meshes = levels.map(([, ...pairs], l) => { const out = []; for (let i = 0; i < pairs.length; i += 2) { const m = copies(pairs[i], !fade ? pairs[i + 1] : pairs[i + 1] === leafy ? stretch[l].leafy : stretch[l].kit, n, own); m.receiveShadow = receive; m.count = 0; seen.add(m); out.push(m); } return out; });
    let all = null, shade = null, shadeDirty = true;
    if (simple !== null) { // the version for shadows and reflections
      const last = levels[levels.length - 1];
      all = copies(simple || last[1], last[2], n, data); all.castShadow = cast; all.receiveShadow = receive; whole.add(all);
      if (cast) { shade = copies(shadow || simple || last[1], shadow ? leafShade : last[2], n, Object.fromEntries(Object.keys(data).filter(k => k !== "color").map(k => [k, 3]))); shade.castShadow = true; shade.count = 0; if (shadow) shade.customDepthMaterial = leafDepth; cast_.add(shade); }
    }
    let dirty = true;
    const set = {
      list, owners, color: data.color, on: true, materials: levels.flatMap(l => l.filter(x => x.isMaterial)),
      update(t) {
        let any = false;
        for (let i = 0; i < n; i++) {
          const k = level ? level(list[i], t) : 1;
          if (k === sizes[i]) continue;
          sizes[i] = k; any = true;
          if (k <= 0) data.matrix.fill(0, i * 16, i * 16 + 16); else { place(list[i], k); M.toArray(data.matrix, i * 16); }
        }
        if (any) this.touch();
        return any && !!all && cast;
      },
      touch() { dirty = shadeDirty = true; if (all) all.userData.slots.forEach(s => { s[1].needsUpdate = true; }); },
      darken() { // the blocks inside the light of the sun around the street
        if (!shade) return;
        let changed = shadeDirty, count = 0;
        for (const b of blocks) { const on = light.intersectsBox(b.box); if (on !== b.dark) { b.dark = on; changed = true; } }
        if (!changed) return;
        shadeDirty = false;
        for (const b of blocks) if (b.dark) { for (const [name, attribute, s] of shade.userData.slots) attribute.array.set(data[name].subarray(b.from * s, b.to * s), count * s); count += b.to - b.from; }
        shade.count = count; shade.visible = count > 0;
        if (count) for (const [, attribute, s] of shade.userData.slots) { attribute.updateRange.offset = 0; attribute.updateRange.count = count * s; attribute.needsUpdate = true; }
      },
      choose() {
        let changed = dirty;
        for (const b of blocks) {
          let to = 0; // one bit for each level
          if (this.on && eye.frustum.intersectsBox(b.box)) {
            b.away = b.box.distanceToPoint(camera.position);
            if (fade) stretch.forEach(({ range: { value: v } }, i) => { if (b.away < v.w && b.away + b.long > v.x) to |= 1 << i; });
            else { const px = size * eye.scale / Math.max(.05, b.away) * detail, i = levels.findIndex(l => px >= l[0]); if (i >= 0) to = 1 << i; }
          }
          if (to !== b.at) { b.at = to; changed = true; }
        }
        if (!changed) return;
        dirty = false;
        const shown = blocks.filter(b => b.at).sort((a, b) => a.away - b.away); // near first, so what is behind costs nothing
        meshes.forEach((list, i) => {
          let count = 0;
          for (const b of shown) if (b.at >> i & 1) {
            for (const m of list) for (const [name, attribute, s] of m.userData.slots) attribute.array.set(data[name].subarray(b.from * s, b.to * s), count * s);
            count += b.to - b.from;
          }
          for (const m of list) { m.count = count; m.visible = count > 0; if (count) for (const [, attribute, s] of m.userData.slots) { attribute.updateRange.offset = 0; attribute.updateRange.count = count * s; attribute.needsUpdate = true; } }
        });
      }
    };
    sets.push(set);
    return set;
  }
  /** Things that move. kinds: [detailed, simple] geometry. move(o, seconds) fills o.x, o.y, o.z, o.turn and returns its size. */
  function swarm(kinds, list, material, { move, radius, detailed, least, pose = null, depth = null, light = null }) {
    const meshes = new Map(), use = {}; // several kinds can share the simple model
    kinds.forEach((pair, k) => pair.forEach(g => { use[g.uuid] = (use[g.uuid] || 0) + list.filter(o => o.kind === k).length; }));
    kinds.flat().forEach(g => { if (!use[g.uuid] || meshes.has(g)) return; const m = copies(g, material, use[g.uuid], { color: 3, ...(pose ? { aPose: 3 } : {}) }); m.castShadow = m.receiveShadow = true; if (depth) m.customDepthMaterial = depth; alive.add(m); meshes.set(g, m); });
    list.forEach(o => { o.rgb = C.set(o.color).toArray(); });
    const glow = light && copies(flat, light, list.length);
    if (glow) { alive.add(glow); glow.userData.glow = "#ffe2b0"; }
    moving.push(sec => {
      meshes.forEach(m => { m.count = 0; });
      let lights = 0;
      const margin = radius + (focus.range ? 2.2 : 0); // just off screen it can still throw a shadow into view
      for (const o of list) {
        const k = move(o, sec);
        o.here = k > 0;
        if (!(k > 0)) continue;
        ballOf.center.set(o.x, o.y + radius * .5, o.z); ballOf.radius = margin;
        if (!eye.frustum.intersectsSphere(ballOf)) continue;
        const px = radius * 2 * eye.scale / Math.max(.05, ballOf.center.distanceTo(camera.position)) * detail;
        if (px < least) continue;
        const m = meshes.get(kinds[o.kind][px >= detailed ? 0 : 1]), i = m.count++, a = m.instanceMatrix.array, c = Math.cos(o.turn) * k, s = Math.sin(o.turn) * k, j = i * 16;
        a[j] = c; a[j + 1] = 0; a[j + 2] = -s; a[j + 3] = 0; a[j + 4] = 0; a[j + 5] = k; a[j + 6] = 0; a[j + 7] = 0; a[j + 8] = s; a[j + 9] = 0; a[j + 10] = c; a[j + 11] = 0; a[j + 12] = o.x; a[j + 13] = o.y; a[j + 14] = o.z; a[j + 15] = 1;
        m.instanceColor.array.set(o.rgb, i * 3);
        if (pose) m.geometry.attributes.aPose.array.set(o.pose, i * 3);
        if (glow && uLight.value > .05) at(o.x + Math.sin(o.turn) * .95, o.y + .03, o.z + Math.cos(o.turn) * .95, 1.5, 1, 1.5).toArray(glow.instanceMatrix.array, lights++ * 16);
      }
      meshes.forEach(m => { m.visible = m.count > 0; if (m.count) m.userData.slots.forEach(([, attribute, s]) => { attribute.updateRange.offset = 0; attribute.updateRange.count = m.count * s; attribute.needsUpdate = true; }); });
      if (glow) { glow.count = lights; glow.visible = lights > 0; glow.instanceMatrix.needsUpdate = true; }
    });
  }
  // A few things seen from everywhere: boats, clouds, cranes
  function loose(geometry, material, list, color = null, shadow = true) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.castShadow = shadow; mesh.receiveShadow = shadow; mesh.frustumCulled = false;
    if (color) list.forEach((o, i) => mesh.setColorAt(i, C.set(color(o))));
    group.add(mesh);
    return mesh;
  }
  const at = (x, y, z, w, h, d, turn = NO_TURN) => M.compose(P.set(x, y, z), turn, S.set(w, h, d));
  const turned = a => Q.setFromAxisAngle(UP, a);
  const rise = (o, t) => t >= steps ? 1 : clamp((t - o.born) / 1.4);

  /* ---------- the city ---------- */
  let posts = new Map(), cars = [], trees = [];
  const post_ = (x, z, r, born, gone = Infinity, top = 0) => { const k = Math.floor(x / 2) + "," + Math.floor(z / 2), p = { x, z, r, born, gone, top }; posts.has(k) ? posts.get(k).push(p) : posts.set(k, [p]); };

  function load(files, name) {
    const { side: size, blocks, lots, plots } = Layout.plan(files, name), rnd = Layout.random(name), any = list => list[Math.floor(rnd() * list.length)];
    names.forEach(n => n.material.map.dispose());
    for (const g of [group, seen, whole, cast_, alive]) { g.traverse(o => { if (o.isMesh) { [o.material].flat().forEach(m => { if (!m.userData.keep) m.dispose(); }); o.dispose?.(); if (o.userData.own) o.geometry.dispose(); else if (o.userData.slots) letGo(o.geometry); } }); g.clear(); }
    side = size; sets = []; moving = []; signs = []; filter = null; picked = -1; posts = new Map(); cars = []; trees = [];
    steps = files.steps;
    buildings = plots.map(p => ({ ...p, ...files[p.file], born: files[p.file].steps[0], k: 1, now: p.h, heat: 0 }));
    tallest = Math.max(4, ...buildings.map(b => b.h));
    const bornIn = r => buildings.reduce((m, b) => b.x > r.x && b.x < r.x + r.w && b.z > r.z && b.z < r.z + r.d ? Math.min(m, b.born) : m, Infinity);
    [...blocks, ...lots].forEach(l => { l.born = bornIn(l); });

    // island
    const solidGround = (half, r, deep, top, cap, wall) => {
      const m = new THREE.Mesh(slab(rounded(half, r), deep).rotateX(-Math.PI / 2), [cap, wall]);
      m.position.y = top - deep; m.receiveShadow = true; m.userData.own = true;
      group.add(m);
    };
    solidGround(side / 2 + 5.5, 9, 3, -.04, speckled("#5f8a3a", .22, .5), speckled("#a39a88", .5, .3));
    solidGround(side / 2 + 9.5, 14, 3, -1.75, speckled("#d5bb85", .4, .2), plain("#cdb684"));
    uWater.shore.value.set(side / 2 + 9.5, 14);

    // streets and sidewalks
    const middle = r => ({ x: r.x + r.w / 2, y: 0, z: r.z + r.d / 2 }), reach = r => Math.max(r.w, r.d) / 2 + 1, painted = more => plain("#fff", { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...more });
    many([[0, box, speckled("#4c5157", .8, .22)]], blocks, { level: rise, spot: middle, wide: reach, place: (b, k) => at(b.x + b.w / 2, -.1, b.z + b.d / 2, b.w, (.13 + b.depth * CURB) * k, b.d), cast: false });
    many([[0, box, speckled("#ffffff", .5, .16, .34)]], lots, { level: rise, spot: middle, wide: reach, place: (l, k) => at(l.x + l.w / 2, -.05, l.z + l.d / 2, l.w, (.05 + (l.depth + 1) * CURB) * k, l.d), color: l => ["#a5a197", "#aaa69b", "#afaa9f", "#b4afa3"][Math.min(3, l.depth)], cast: false });
    // a pale curb around every block
    many([[1.2, Kit.EDGES.plinth, kitEdge]], lots.filter(l => l.depth < 3), { level: rise, spot: middle, wide: reach, size: .1, simple: null, place: (l, k) => at(l.x + l.w / 2, l.depth * CURB + .015, l.z + l.d / 2, l.w - .056, .56 * k, l.d - .056) });
    const lines = [], edge = side / 2 - .1;
    for (const b of blocks) if (b.gap > .6) {
      const others = blocks.filter(o => o !== b && o.depth === b.depth), across = (x, z) => others.some(o => x > o.x && x < o.x + o.w && z > o.z && z < o.z + o.d); // only streets with a block on both sides have a middle
      const line = (x, z, len, alongX) => {
        const y = .035 + b.depth * CURB, put = (s, off, long, wide, c) => across(alongX ? x + s : x - .3, alongX ? z - .3 : z + s) && lines.push({ x: alongX ? x + s : x + off, z: alongX ? z + off : z + s, w: alongX ? long : wide, d: alongX ? wide : long, y, born: b.born, c });
        if (b.gap > 1.5) for (let s = 2.4; s < len - 2; s += 1) { put(s, -.035, 1.01, .028, "#e3b23a"); put(s, .035, 1.01, .028, "#e3b23a"); if (Math.floor(s) % 2) for (const o of [-.7, .7]) put(s, o, .5, .03, "#e9e4d2"); }
        else for (let s = 1.2; s < len - 1; s += 1) put(s, 0, .5, .04, "#e9e4d2");
      };
      line(b.x, b.z, b.w, true);
      line(b.x, b.z, b.d, false);
    }
    for (const l of lots) if (l.depth === 0 && l.gap > 1.1 && Math.min(l.w, l.d) > 5) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let i = 0; i < 8; i++) {
      const cx = l.x + l.w / 2 + sx * (l.w / 2 - 1), cz = l.z + l.d / 2 + sz * (l.d / 2 - 1), step = .14 + i * (l.gap * 2 - .28) / 8;
      if (Math.abs(cz + sz) < edge - 1) lines.push({ x: cx, z: cz + sz * (1 + step), w: .72, d: .13, y: .036, born: l.born, c: "#efeade" });
      if (Math.abs(cx + sx) < edge - 1) lines.push({ x: cx + sx * (1 + step), z: cz, w: .13, d: .72, y: .036, born: l.born, c: "#efeade" });
    }
    many([[.9, flat, painted()]], lines, { level: rise, place: d => at(d.x, d.y, d.z, d.w, 1, d.d), color: d => d.c, size: .12, simple: null });

    /* along the sidewalks: trees in their own bed of soil, lamps, benches */
    const things = { bench: [], bin: [], hydrant: [], lamp: [], pit: [], planter: [], stop: [], signal: [], table: [] }, sitting = [], STREET = ["elm", "oak", "maple", "elm", "cherry", "birch"];
    for (const l of lots) if (l.depth < 4 && Math.min(l.w, l.d) > 3) {
      const y = (l.depth + 1) * CURB, kind = any(STREET), avenue = l.depth < 2 && l.gap > .6 && Math.min(l.w, l.d) > 6;
      const sides = [[l.x, l.z, 1, 0, l.w], [l.x + l.w, l.z, 0, 1, l.d], [l.x + l.w, l.z + l.d, -1, 0, l.w], [l.x, l.z + l.d, 0, -1, l.d]];
      sides.forEach(([x0, z0, dx, dz, long], f) => {
        const step = avenue ? 1.3 : 3.4, n = Math.floor((long - 1.8) / step), from = (long - (n - 1) * step) / 2, turn = Math.atan2(dz, -dx); // looks at the street
        const put = (name, s, inside, more) => { const o = { x: x0 + dx * s - dz * inside, z: z0 + dz * s + dx * inside, y, born: l.born, turn, ...more }; things[name].push(o); return o; };
        for (let i = 0; i < n; i++) {
          const s = from + i * step, r = rnd();
          if (!avenue) { if (i % 2) put("lamp", s, .09); else if (r < .25) put(r < .1 ? "planter" : "bin", s, .12); continue; }
          if (i % 4 === 0) { const o = put("pit", s, .19); trees.push({ ...o, y: y + .008, size: .5 + rnd() * .14, kind, turn: rnd() * 6.3 }); post_(o.x, o.z, .06, l.born); }
          else if (i % 4 === 2) { const o = put("lamp", s, .1); post_(o.x, o.z, .03, l.born); }
          else if (r < .26) { const o = put("bench", s, .2); post_(o.x, o.z, .1, l.born); if (rnd() < .6) sitting.push({ ...o, y: y + .012, x: o.x + dx * (rnd() - .5) * .16, z: o.z + dz * (rnd() - .5) * .16 }); }
          else if (r < .38) put("planter", s, .16); else if (r < .5) put("bin", s, .12); else if (r < .57) put("hydrant", s, .1); else if (r < .66) put("table", s, .26, { turn: rnd() * 6 });
          else if (r > .955 && l.depth === 0) put("stop", s, .22);
        }
        if (l.depth === 0 && l.gap > 1.1 && long > 5) put("signal", .16, .14, { turn: turn + Math.PI / 2 * 0 });
      });
    }

    // buildings
    const parts = {}, parks = [], garden = { path: [], bush: [], flowers: [], hedge: [], fountain: [], green: [] };
    buildings.forEach((b, owner) => {
      if (b.park) { parks.push({ b, owner }); planted(b, garden, trees, things, rnd); return; }
      const pieces = Layout.pieces(b, rnd), top = pieces.filter(p => /^(wall|tower|round)$/.test(p.shape)).sort((p, q) => q.from + q.tall - p.from - p.tall)[0];
      for (const p of pieces) (parts[p.shape] = parts[p.shape] || []).push({ ...p, b, owner });
      b.roof = { x: top.x * b.w, z: top.z * b.d, w: top.w * b.w, d: top.d * b.d }; // the highest one, where its name goes
      // what is left of a long plot is a garden
      for (const [free, x] of [[b.yard.w - b.w, true], [b.yard.d - b.d, false]]) if (free > .8) for (const s of [-1, 1]) {
        const w = x ? free / 2 - .08 : b.yard.w, d = x ? b.yard.d : free / 2 - .08, g = { b, x: b.x + (x ? s * (b.w + free / 2 + .08) / 2 : 0), z: b.z + (x ? 0 : s * (b.d + free / 2 + .08) / 2), w, d };
        garden.green.push(g);
        for (let i = 0, n = Math.floor(w * d * 1.6); i < n; i++) garden.bush.push({ b, x: g.x + (rnd() - .5) * w * .8, z: g.z + (rnd() - .5) * d * .8, y: b.y + .01, size: .5 + rnd() * .5 });
      }
    });
    const famous = largest(), of = name => parts[name] || [], grown = o => o.b.k, wideOf = o => Math.max(o.b.w, o.b.d) / 2 + .6, tallOf = o => o.b.h * 1.15 + 5, lift = o => o.b;
    const stand = (o, k) => { const b = o.b, f = Math.min(1, k * 2.5); return at(b.x + o.x * b.w, b.y + b.now * o.from + o.up * f, b.z + o.z * b.d, o.w * b.w, Math.max(.001, b.now * o.tall + o.high * f), o.d * b.d); };
    const rim = (o, k) => { const b = o.b; return at(b.x + o.x * b.w, b.y + b.now * o.from + o.up, b.z + o.z * b.d, o.w * b.w, Math.min(1, k * 2.5), o.d * b.d); };
    const settle = (o, k) => { const b = o.b, s = o.size * Math.min(1, k * 2.5); return at(b.x + o.x * b.w, b.y + b.now * o.from + o.up, b.z + o.z * b.d, s, s, s, turned(o.turn * Math.PI / 2)); };
    const hang = (o, k) => { const b = o.b, a = o.turn * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), out = -(o.back || 0), z = o.size * Math.min(1, k * 2.5); return at(b.x + s * (b.w / 2 + out) + c * o.along, b.y + b.now * o.from + o.up, b.z + c * (b.d / 2 + out) - s * o.along, z, z, z, turned(a)); };
    const reached = o => o.needs && o.b.now < o.needs || o.b.k <= 0 ? 0 : o.from ? o.b.k : 1; // what stands on the roof goes up with it
    const main = { level: grown, place: stand, owners: true, spot: lift, wide: wideOf, tall: tallOf, extra: { aStyle: o => [o.style || 0, o.from === 0 ? 1 : 0, o.from === 0 && !o.home ? 1 : 0] } }, bare = { ...main, extra: null }, small_ = { level: reached, spot: lift, wide: wideOf, tall: tallOf, simple: null };
    many([[0, box, facade(0)]], of("wall"), main);
    many([[0, round, facade(1)]], of("round"), main);
    many([[0, round, facade(2)]], of("tower"), main);
    const roofing = tiles();
    many([[0, roofX, roofing]], of("roofX"), bare); many([[0, roofZ, roofing]], of("roofZ"), bare);
    many([[0, lid, plain("#ffffff")]], of("lid"), bare);
    many([[0, round, plain("#ded9cc")]], of("disc"), { ...bare, owners: false });
    for (const name of ["parapet", "cornice", "slab", "step", "plinth", "fascia"]) many([[1, Kit.EDGES[name], kitEdge]], of(name), { ...small_, place: rim, size: .15, owners: name === "parapet" || name === "fascia" });
    many([[3, Kit.props.stack, kit]], of("stack"), { ...small_, simple: undefined, place: (o, k) => { const b = o.b; return at(b.x + o.x * b.w, b.y + b.now, b.z + o.z * b.d, o.size, o.high * Math.min(1, k * 2.5), o.size); } });
    for (const [name, size] of [["tank", .7], ["cooler", .3], ["hut", .4], ["solar", .45], ["skylight", .4], ["vents", .25], ["garden", .4], ["helipad", .9], ["chimney", .25]]) many([[4, Kit.props[name], kit]], of(name), { ...small_, place: settle, size, simple: ["tank", "hut"].includes(name) ? undefined : null });
    many([[4, Kit.props.dormer, kit]], of("dormer"), { ...small_, place: hang, size: .2, owners: true });
    const AWNINGS = ["#c9402f", "#1f7a5a", "#e0982a", "#2b5c96", "#7b3f61", "#3d6f7d"];
    many([[26, Kit.props.awning, kit], [7, Kit.props.shade, kit]], of("awning"), { ...small_, simple: undefined, place: hang, size: .4, color: () => any(AWNINGS) });
    many([[8, Kit.props.entrance, kit]], of("entrance"), { ...small_, place: hang, size: .5, color: () => any(AWNINGS) });
    many([[46, Kit.props.balcony, kit], [6, Kit.props.ledge, kit]], of("balcony"), { ...small_, simple: undefined, place: hang, size: .4 });
    many([[22, Kit.props.escape, kit], [9, Kit.props.stairs, kit]], of("escape"), { ...small_, simple: undefined, place: hang, size: .62 });
    many([[2, box, plain("#8d8f90", { metalness: .4, roughness: .5 })]], of("mast").filter(o => !famous.includes(o.b)), { ...small_, level: grown, place: stand, size: 1 });
    beacons = many([[0, ball, new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff3b30").multiplyScalar(5) })]], of("beacon"), { ...small_, level: grown, place: stand });

    // parks and gardens
    const lawn = { level: (o, t) => rise(o.b, t), spot: lift, wide: wideOf, cast: false }, onLawn = (o, k) => at(o.x, o.y, o.z, o.size, o.size * Math.min(1, k), o.size, turned(o.turn || 0));
    many([[0, flat, speckled("#ffffff", 1.6, .4)]], parks, { ...lawn, place: ({ b }, k) => at(b.x, b.y + .012, b.z, b.w * Math.min(1, k), 1, b.d * Math.min(1, k)), owners: true });
    many([[0, flat, speckled("#6f9a45", 1.6, .4)]], garden.green, { ...lawn, spot: o => o, wide: o => Math.max(o.w, o.d), place: (o, k) => at(o.x, o.b.y + .012, o.z, o.w * Math.min(1, k), 1, o.d * Math.min(1, k)) });
    many([[1.5, flat, speckled("#d8c9a4", 2, .2)]], garden.path, { ...lawn, size: .3, simple: null, place: (o, k) => at(o.x, o.b.y + .02, o.z, o.w * Math.min(1, k), 1, o.d * Math.min(1, k)) });
    many([[5, Kit.hedge.near[0], kit, Kit.hedge.near[1], leafy], [1, Kit.hedge.far, kit]], garden.hedge, { ...lawn, fade: true, spot: o => o, wide: .3, size: .2, simple: null, place: (o, k) => at(o.x, o.y, o.z, o.size, Math.min(1, k), 1, turned(o.turn)), color: o => `hsl(${o.hue},${42 + o.tint * 6}%,${33 + o.tint * 5}%)` });
    many([[6, Kit.props.flowers, kit]], garden.flowers, { ...lawn, size: .3, simple: null, place: onLawn, color: () => any(["#e3574b", "#f3c63f", "#e884b0", "#8d6fd1", "#ffffff"]) });
    many([[4, Kit.props.fountain, kit]], garden.fountain, { ...lawn, size: .7, cast: true, place: onLawn });
    many([[12, Kit.bush.near, leafy], [3, Kit.bush.far, kit]], garden.bush, { ...lawn, fade: true, spot: o => o, wide: .5, size: .5, simple: null, place: onLawn, color: () => `hsl(${84 + rnd() * 34},${36 + rnd() * 10}%,${32 + rnd() * 10}%)` });

    // street furniture
    const street = { level: rise, place: (o, k) => at(o.x, o.y, o.z, k, k, k, turned(o.turn)), simple: null };
    for (const [name, size, least] of [["bench", .32, 5], ["bin", .17, 4], ["hydrant", .15, 4], ["pit", .26, 2], ["planter", .3, 3], ["table", .42, 4]]) many([[least, Kit.props[name], kit]], things[name], { ...street, size, color: () => any(AWNINGS) });
    many([[34, Kit.props.lamp, kit], [5, Kit.props.pole, kit]], things.lamp, { ...street, size: .9, simple: undefined });
    for (const [name, size] of [["stop", .6], ["signal", .8]]) many([[5, Kit.props[name], kit]], things[name], { ...street, size, simple: undefined });
    const lit = (set, color) => { if (set) set.glow = color; }; // a tiny city has no lamps
    lit(many([[2, flat, glowMaterial()]], things.lamp, { level: rise, place: (l, k) => at(l.x + Math.sin(l.turn) * .19, l.y + .03, l.z + Math.cos(l.turn) * .19, 3.2 * k, 1, 3.2 * k), simple: null, receive: false }), "#ffb45c");
    lit(many([[2.2, flat, glowMaterial()]], things.lamp, { level: rise, place: (l, k) => at(l.x + Math.sin(l.turn) * .19, l.y + .84 * k, l.z + Math.cos(l.turn) * .19, .3 * k, 1, .3 * k), simple: null, receive: false, size: .3 }), "#ffb45c");

    // outside of the city, and on the land nobody has built on yet, it is green
    const half = side / 2, onSand = [];
    for (let i = 0; i < side * 1.7; i++) {
      const p = walk({ x: -half, z: -half, w: side, d: side }, rnd(), .9 + rnd() * 3.6), qx = Math.max(0, Math.abs(p.x) - half + 3.5), qz = Math.max(0, Math.abs(p.z) - half + 3.5);
      if (Math.hypot(qx, qz) < 8.4) { trees.push({ ...p, y: -.05, born: -9, size: .5 + rnd() * .5, kind: any(["oak", "oak", "elm", "pine", "pine", "birch", "maple"]), turn: rnd() * 6.3 }); post_(p.x, p.z, .07, -9); }
    }
    for (let i = 0; i < side * .5; i++) { const p = walk({ x: -half, z: -half, w: side, d: side }, rnd(), 6.4 + rnd() * 1.8); if (Math.hypot(Math.max(0, Math.abs(p.x) - half + 4.5), Math.max(0, Math.abs(p.z) - half + 4.5)) < 12.6) onSand.push({ ...p, y: -1.76, born: -9, size: .55 + rnd() * .3, kind: "palm", turn: rnd() * 6.3 }); }
    const inside = lots.map(l => { const chain = []; for (let i = l.parent; i >= 0; i = lots[i].parent) chain.push(lots[i]); return chain; }), meadow = [];
    const landUnder = (chain, t) => { for (const l of chain) if (t >= l.born) return (l.depth + 1) * CURB; return -.05; }; // the closest folder that already has its pavement
    lots.forEach((l, i) => { if (inside[i].length && l.born > inside[i][0].born) meadow.push({ l, x: l.x + l.w / 2, z: l.z + l.d / 2, from: inside[i][0].born, to: l.born, y: (inside[i][0].depth + 1) * CURB }); });
    many([[0, flat, speckled("#5f8a3a", .9, .5)]], meadow, { level: (o, t) => t >= o.from && t < o.to ? 1 : 0, wide: o => reach(o.l), place: o => at(o.x, o.y + .008, o.z, o.l.w + o.l.gap, 1, o.l.d + o.l.gap), cast: false });
    const vacant = buildings.filter(b => b.born > 0).map(b => ({ b, paved: b.lot < 0 ? Infinity : lots[b.lot].born, chain: b.lot < 0 ? [] : [lots[b.lot], ...inside[b.lot]] }));
    many([[0, flat, speckled("#5f8a3a", .9, .5)]], vacant, { ...lawn, simple: null, level: ({ b, paved }, t) => t >= paved && t < b.born ? 1 : 0, place: ({ b }) => at(b.x, b.y + .008, b.z, b.yard.w, 1, b.yard.d) });
    vacant.forEach(({ b, chain }) => { for (let i = 0; i < Math.min(3, 1 + b.w * b.d * .12); i++) { const o = { x: b.x + (rnd() - .5) * b.w * .8, z: b.z + (rnd() - .5) * b.d * .8, y: -.05, chain, born: -9, gone: b.born, size: .4 + rnd() * .4, kind: any(["oak", "elm", "pine", "birch"]), turn: rnd() * 6.3 }; trees.push(o); post_(o.x, o.z, .07, -9, b.born); } });
    // a tree of the meadow leaves when its building arrives. While it is there it stands on the ground of that moment.
    const alive_ = (o, t) => { if (o.gone === undefined) return rise(o, t); const y = landUnder(o.chain, t), k = clamp((o.gone - t) / .8); o.y = y; return k && k * .999 + y * 1e-3; }; // the height is part of the size, so a new height is noticed
    for (const [kind, tree] of Object.entries(Kit.TREES)) {
      const list = [...trees, ...onSand].filter(o => o.kind === kind);
      list.forEach(o => { o.hue = rnd(); });
      many([[46, tree.near, 12], [12, tree.mid, 0], [1.5, [tree.far], 0]].filter(l => l[1]).map(([px, [wood, leaves], alone]) => [tree.mid ? px : alone || px, wood, kit, ...(leaves ? [leaves, leafy] : [])]), list, { fade: true, shadow: tree.shadow, level: alive_, place: (o, k) => at(o.x, o.y, o.z, o.size * k, o.size * k, o.size * k, turned(o.turn)), color: o => tree.tone(o.hue), tall: 2.4 });
    }

    traffic(lots, rnd);
    sidewalks(lots, sitting, rnd);
    rooftopNames(famous);
    mapGround(blocks, lots);
    harbour(rnd); gulls(rnd);

    // names of the districts
    const known = new Set();
    lots.filter(l => l.depth < 3).sort((a, b) => b.w * b.d - a.w * a.d).forEach(l => {
      if (known.has(l.path) || known.size > 13) return;
      known.add(l.path);
      const inside = buildings.filter(b => b.path.startsWith(l.path + "/"));
      signs.push({ path: l.path, born: l.born, at: new THREE.Vector3(l.x + l.w / 2, Math.min(16, Math.max(2, ...inside.map(b => b.h))) + 2.5, l.z + l.d / 2) });
    });
    Object.assign(focus, { x: 0, z: 0, range: 0 });
    setTime(steps, true);
    setHour(hour);
    paint();
  }

  // A document is a park: paths, hedges, benches and trees, all of it on grass
  function planted(b, garden, trees, things, rnd) {
    const y = b.y + .012, wide = b.w > 1.7 && b.d > 1.7, path = .24, big = Math.min(b.w, b.d) > 3.4, free = (x, z, r) => !wide || Math.abs(x - b.x) > path / 2 + r && Math.abs(z - b.z) > path / 2 + r;
    if (wide) garden.path.push({ b, x: b.x, z: b.z, w: b.w, d: path }, { b, x: b.x, z: b.z, w: path, d: b.d }, { b, x: b.x, z: b.z, w: big ? 1.3 : .6, d: big ? 1.3 : .6 });
    if (big) garden.fountain.push({ b, x: b.x, z: b.z, y, size: 1 });
    if (wide) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const l = b.w / 2 - path / 2 - .06, m = b.d / 2 - path / 2 - .06;
      // every side is a row of short pieces, and the one that goes to the corner is alone there
      for (const [long, from, x, z, turn] of [[l, .03, 1, 0, 0], [m - .1, .11, 0, 1, Math.PI / 2]]) for (let i = 0, n = Math.max(1, Math.round(long / Kit.hedge.long)), step = long / n; i < n; i++) {
        const s = from + (i + .5) * step;
        garden.hedge.push({ b, x: b.x + sx * (b.w / 2 - (x ? s : .07)), z: b.z + sz * (b.d / 2 - (z ? s : .07)), y, size: step / Kit.hedge.long, turn: turn + (i % 2 ? Math.PI : 0), hue: 92 + (b.x * 7.3 + b.z * 3.1 + 900) % 1 * 16, tint: (b.x * 3.7 + i * .37 + 900) % 1 });
      }
      garden.flowers.push({ b, x: b.x + sx * (path / 2 + .22), z: b.z + sz * (path / 2 + (big ? .62 : .24)), y, size: .8 });
      if (rnd() < .6) things.bench.push({ x: b.x + sx * (path / 2 + (big ? .75 : .5)), z: b.z + sz * (path / 2 + .08), y, born: b.born, turn: sz > 0 ? Math.PI : 0 });
    }
    for (let i = 0, n = Math.min(26, Math.max(1, Math.round(b.w * b.d * .62))); i < n; i++) {
      const size = .4 + rnd() * .36, x = b.x + (rnd() - .5) * (b.w - .5), z = b.z + (rnd() - .5) * (b.d - .5);
      if (!free(x, z, .16) || Math.min(b.w, b.d) < .6 || big && Math.hypot(x - b.x, z - b.z) < 1) { garden.bush.push({ b, x: b.x + (rnd() - .5) * b.w * .8, z: b.z + (rnd() < .5 ? -.4 : .4) * b.d, y, size: .5 + rnd() * .3 }); continue; }
      trees.push({ b, x, z, y, born: b.born, size, kind: ["oak", "elm", "cherry", "birch", "maple", "pine", "oak"][Math.floor(rnd() * 7)], turn: rnd() * 6.3 });
      post_(x, z, .06, b.born);
    }
  }

  // A point on the outline of a rectangle, `out` units outside of it
  function walk(r, k, out) {
    const w = r.w + 2 * out, d = r.d + 2 * out, x = r.x - out, z = r.z - out;
    let s = ((k % 1 + 1) % 1) * 2 * (w + d);
    if (s < w) return { x: x + s, z, turn: 0 };
    if ((s -= w) < d) return { x: x + w, z: z + s, turn: 1 };
    if ((s -= d) < w) return { x: x + w - s, z: z + d, turn: 0 };
    return { x, z: z + d - (s - w), turn: 1 };
  }
  // The same outline with round corners, by distance. Fills o.x, o.z and o.turn, and returns the length of a full lap.
  function lane(r, s, out, bend, o) {
    const w = r.w + 2 * out, d = r.d + 2 * out, x = r.x - out, z = r.z - out, b = Math.min(bend, w * .49, d * .49), arc = b * Math.PI / 2, lap = 2 * (w + d) - 8 * b + 4 * arc;
    s = (s % lap + lap) % lap;
    for (let i = 0; i < 4; i++) {
      const long = (i % 2 ? d : w) - 2 * b, h = Math.PI / 2 * (1 - i), fx = i === 0 ? 1 : i === 2 ? -1 : 0, fz = i === 1 ? 1 : i === 3 ? -1 : 0, sx = i === 0 ? x + b : i === 1 ? x + w : i === 2 ? x + w - b : x, sz = i === 0 ? z : i === 1 ? z + b : i === 2 ? z + d : z + d - b;
      if (s < long) { o.x = sx + fx * s; o.z = sz + fz * s; o.turn = h; return lap; }
      s -= long;
      if (s < arc) { const a = s / b, cx = sx + fx * long - fz * b, cz = sz + fz * long + fx * b; o.x = cx + fz * b * Math.cos(a) + fx * b * Math.sin(a); o.z = cz - fx * b * Math.cos(a) + fz * b * Math.sin(a); o.turn = h - a; return lap; }
      s -= arc;
    }
    return lap;
  }

  const PAINT = ["#eceae4", "#eceae4", "#c3c8cc", "#858c92", "#25292e", "#25292e", "#1f3a5f", "#a3261e", "#2f5d4c", "#b5a484", "#6b9db8", "#cf8527"];
  function traffic(lots, rnd) {
    const kindOf = big => { let r = rnd(), k = 0; while (k < Kit.CARS.length - 1 && (r -= Kit.CARS[k].share) > 0) k++; return Kit.CARS[k].long > 5.2 && !big ? 0 : k; }, dress = o => { o.color = Kit.CARS[o.kind].colour || (o.kind === 7 ? ["#c8372b", "#2b5c96", "#2f7a5a"][Math.floor(rnd() * 3)] : PAINT[Math.floor(rnd() * PAINT.length)]); return o; };
    const parked = [], spot = {};
    for (const l of lots) {
      if (l.depth > 2 || Math.min(l.w, l.d) < 4) continue;
      const lanes = l.gap > 1.5 ? [.76, 1.28] : l.gap > .6 ? [l.gap * .54] : [], y = l.depth * CURB + .032;
      // the curb is always at the right hand, so nobody ever drives against another car
      lanes.forEach((out, n) => {
        const bend = .24 + out * .5, lap = lane(l, 0, out, bend, spot), room = l.depth ? 3.6 : 2.7, speed = (l.depth ? 1.5 : n ? 2.7 : 2.1) * (.9 + rnd() * .2);
        for (let i = 0; i < Math.floor(lap / room); i++) if (rnd() < (l.depth ? .34 : .5)) cars.push(dress({ l, out, bend, y0: y, start: i * room + rnd() * .5, speed, kind: kindOf(l.depth === 0 && n === 0) }));
      });
      if (l.gap > 1.5) for (const [x0, z0, dx, dz, long] of [[l.x, l.z, 1, 0, l.w], [l.x + l.w, l.z, 0, 1, l.d], [l.x + l.w, l.z + l.d, -1, 0, l.w], [l.x, l.z + l.d, 0, -1, l.d]])
        for (let s = 2; s < long - 2; s += 1.02) if (rnd() < .46) { const o = dress({ x: x0 + dx * s + dz * .22, z: z0 + dz * s - dx * .22, y, turn: Math.atan2(dx, dz), born: l.born, kind: Math.min(5, kindOf(false)) }); parked.push(o); for (const k of [-.22, .22]) post_(o.x + dx * k, o.z + dz * k, .18, l.born, Infinity, o.y + Kit.CARS[o.kind].top); }
    }
    const most = small ? 150 : 330;
    if (cars.length > most) cars = cars.filter(() => rnd() < most / cars.length);
    Kit.CARS.forEach((k, i) => many([[52, k.near, kit], [3, k.far, kit]], parked.filter(o => o.kind === i), { level: rise, place: (o, s) => at(o.x, o.y, o.z, s, s, s, turned(o.turn)), color: o => o.color, size: .8 }));
    if (cars.length) swarm(Kit.CARS.map(k => [k.near, k.far]), cars, kit, {
      radius: .5, detailed: 58, least: 2.5, light: glowMaterial(),
      move(o, sec) { const k = rise(o.l, time); if (k > 0) { lane(o.l, o.start + o.speed * sec + Math.sin(sec * .23 + o.start) * .3, o.out, o.bend, o); o.y = o.y0; } return k; }
    });
  }

  let walker = null, apart = .26; // who people step aside for, and how much
  function sidewalks(lots, sitting, rnd) {
    const big = lots.filter(l => l.depth < 4 && Math.min(l.w, l.d) > 4), people = [], SHIRTS = ["#e2553c", "#2e6fa7", "#f0c04a", "#f4f1e8", "#3d4a52", "#7a9e62", "#b06a9a", "#e58a3c", "#4aa3a0"], shirt = () => SHIRTS[Math.floor(rnd() * SHIRTS.length)], dye = () => Math.floor(rnd() * 6) + 8 * Math.floor(rnd() * 8) + 64 * Math.floor(rnd() * 8);
    const total = big.reduce((s, l) => s + l.w + l.d, 0), most = Math.min(small ? 340 : 980, total * 1.1);
    for (const l of big) for (let i = 0, n = Math.round(most * (l.w + l.d) / total); i < n; i++) {
      const inside = (l.depth < 2 ? .32 : .1) + rnd() * .16, start = rnd() * 2 * (l.w + l.d), color = shirt();
      if (rnd() < .08) { const p = lane(l, start, -inside, .2, {}) && {}; lane(l, start, -inside, .2, p); for (const s of [-1, 1]) people.push({ l, still: { x: p.x + Math.sin(p.turn) * s * .11, z: p.z + Math.cos(p.turn) * s * .11, turn: p.turn + (s > 0 ? Math.PI : 0) }, kind: 0, tall: .92 + rnd() * .16, color: shirt(), pose: [rnd() * 6, -1, dye()] }); }
      else people.push({ l, start, inside, way: rnd() < .5 ? -1 : 1, speed: .3 + rnd() * .24, kind: rnd() < .25 ? 1 : 0, tall: .88 + rnd() * .2, color, pose: [0, .75 + rnd() * .3, dye()] });
    }
    const near = Kit.person(), far = Kit.person({ far: true });
    if (people.length) swarm([[near, far], [Kit.person({ bag: true }), far]], people, kitPeople, {
      radius: .2, detailed: 26, least: 2.4, pose: true, depth: peopleShadow,
      move(o, sec) {
        const k = rise(o.l, time) * o.tall;
        if (!(k > 0)) return 0;
        o.y = (o.l.depth + 1) * CURB;
        if (o.still) Object.assign(o, o.still); else { const s = o.start + o.way * o.speed * sec; lane(o.l, s, -o.inside, .22, o); if (o.way < 0) o.turn += Math.PI; o.pose[0] = s * 15 * o.way; }
        if (walker) { const dx = o.x - walker.x, dz = o.z - walker.z, d = Math.hypot(dx, dz); if (d < apart && d > .001) { o.x += dx / d * (apart - d); o.z += dz / d * (apart - d); } }
        return k;
      }
    });
    many([[5, Kit.person({ sit: true }), kitPeople]], sitting, { level: rise, place: (o, k) => at(o.x, o.y, o.z, k, k, k, turned(o.turn)), color: shirt, extra: { aPose: () => [0, 0, dye()] }, size: .35, simple: null });
  }

  // The biggest files get their name in lights
  let names = [];
  const lettering = (text, color = "#fff", back = null) => {
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), font = "800 84px Overpass, Arial, sans-serif";
    g.font = font;
    c.width = Math.min(1500, Math.ceil(g.measureText(text).width) + 60); c.height = 128;
    if (back) { g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); }
    g.font = font; g.fillStyle = color; g.textBaseline = "middle"; g.textAlign = "center";
    g.fillText(text, c.width / 2, 70, c.width - 40);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return { texture: t, ratio: c.width / c.height };
  };
  function largest() { // up to nine, not too close to each other
    const list = [];
    for (const b of buildings.filter(b => !b.park && b.h > 6).sort((a, c) => c.size - a.size)) if (list.length < 9 && !list.some(u => Math.hypot(u.x - b.x, u.z - b.z) < side * .13)) list.push(b);
    return list;
  }
  function rooftopNames(list) {
    names = [];
    for (const b of list) {
      const { texture, ratio } = lettering(b.path.split("/").pop()), wide = Math.min(ratio * side * .02, Math.max(b.w, b.d) * 4.2), tall = wide / ratio, holder = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .35 });
      for (const turn of [0, Math.PI]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material); m.position.set(0, tall / 2 + .35, turn ? -.03 : .03); m.rotation.y = turn; m.userData.own = true; holder.add(m); }
      const steel = plain("#4a5055");
      const { roof } = b, across = roof.d > roof.w, reach = Math.min(wide * .36, Math.max(roof.w, roof.d) / 2 - .16), bar = (w, h, x, y) => { const m = new THREE.Mesh(box, steel); m.scale.set(w, h, .05); m.position.set(x, y, 0); m.castShadow = true; holder.add(m); };
      for (const x of [-reach, 0, reach]) bar(.05, .32, x, 0); // the letters stand on a rail, with nothing in front
      bar(wide * .94, .05, 0, .3);
      if (across) holder.rotation.y = Math.PI / 2;
      group.add(holder);
      names.push({ b, holder, material });
    }
  }

  /* ---------- the ground under your feet ---------- */
  const GRID = .25;
  let floor = null, floorSide = 0, cells = new Map(), districts = [];
  function mapGround(blocks, lots) {
    floorSide = Math.ceil(side / GRID) + 2;
    floor = new Float32Array(floorSide * floorSide).fill(-.04);
    const fill = (r, y) => {
      const x0 = Math.max(0, Math.round((r.x + side / 2) / GRID)), x1 = Math.min(floorSide, Math.round((r.x + r.w + side / 2) / GRID)), z0 = Math.max(0, Math.round((r.z + side / 2) / GRID)), z1 = Math.min(floorSide, Math.round((r.z + r.d + side / 2) / GRID));
      for (let z = z0; z < z1; z++) floor.fill(y, z * floorSide + x0, z * floorSide + x1);
    };
    [...blocks.map(b => [b.depth * 2, b, .03 + b.depth * CURB]), ...lots.map(l => [l.depth * 2 + 1, l, (l.depth + 1) * CURB])].sort((a, b) => a[0] - b[0]).forEach(([, r, y]) => fill(r, y));
    cells = new Map();
    buildings.forEach((b, i) => {
      for (let x = Math.floor((b.x - b.w / 2) / 4); x <= Math.floor((b.x + b.w / 2) / 4); x++) for (let z = Math.floor((b.z - b.d / 2) / 4); z <= Math.floor((b.z + b.d / 2) / 4); z++) { const k = x + "," + z; cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); }
    });
    districts = lots.slice().sort((a, b) => b.depth - a.depth);
  }
  const ground = (x, z) => {
    const i = Math.floor((x + side / 2) / GRID), j = Math.floor((z + side / 2) / GRID);
    return i < 0 || j < 0 || i >= floorSide || j >= floorSide ? -.04 : floor[j * floorSide + i];
  };
  /** Buildings around a point, as indexes */
  const around = (x, z) => {
    const out = new Set(), a = Math.floor(x / 4), b = Math.floor(z / 4);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const n of cells.get(i + "," + j) || []) out.add(n);
    return out;
  };
  /** The building that fills a point of space, or -1 */
  const solid = (x, y, z, margin = 0) => {
    for (const i of cells.get(Math.floor(x / 4) + "," + Math.floor(z / 4)) || []) {
      const b = buildings[i];
      if (!b.park && b.k > 0 && y < b.y + b.now + margin && Math.abs(x - b.x) < b.w / 2 + margin && Math.abs(z - b.z) < b.d / 2 + margin) return i;
    }
    return -1;
  };
  const districtAt = (x, z) => districts.find(l => x > l.x && x < l.x + l.w && z > l.z && z < l.z + l.d)?.path || "";

  // Gulls: some flocks circle over the city and the beach, and one keeps the plane company
  const wing = (() => {
    const g = new THREE.BufferGeometry(), V = [[0, 0, .2], [0, 0, -.17], [.48, .15, .25], [.5, .13, -.12], [1.08, 0, -.2]], T = [0, 2, 3, 0, 3, 1, 2, 4, 3], grey = [1, 1, .86, .74, .12];
    g.setAttribute("position", new THREE.Float32BufferAttribute(T.flatMap(i => V[i]), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(T.flatMap(i => [grey[i], grey[i], grey[i]]), 3));
    g.computeVertexNormals();
    return g;
  })();
  let lead = null;
  function gulls(rnd) {
    const flocks = [{ n: 9, escort: true }, ...Array.from({ length: 6 }, (_, i) => ({ n: 6 + i % 3 * 2, r: side * (i % 2 ? .24 + rnd() * .16 : .5 + rnd() * .1), y: i % 2 ? tallest * (.55 + rnd() * .3) + 4 : 5 + rnd() * 5, start: i / 6 * 6.28 + rnd(), way: i % 3 ? 1 : -1 }))];
    const birds = flocks.flatMap((f, k) => Array.from({ length: f.n }, (_, i) => ({ f, i, rank: Math.ceil(i / 2), hand: i % 2 ? 1 : -1, wide: 1.2 + rnd() * 3.4, a: rnd() * 6.28, up: (rnd() - .5) * 2.6, beat: 8 + rnd() * 2.5, id: k * 10 + i, size: .9 + rnd() * .25 })));
    const paint = { flatShading: true, emissive: "#ffffff", emissiveIntensity: .12 };
    const bodies = loose(ball, plain("#fbfbf8", paint), birds, null, false), wings = loose(wing, plain("#ffffff", { ...paint, side: THREE.DoubleSide, vertexColors: true }), birds.concat(birds), null, false);
    const E = new THREE.Euler(0, 0, 0, "YXZ"), B = new THREE.Matrix4(), W = new THREE.Matrix4(), at3 = new THREE.Vector3(), next = new THREE.Vector3();
    const team = { turn: 0, tight: 0, last: 0, led: null };
    // they circle around a point that circles around the city
    const circling = (b, t, out) => {
      const f = b.f, a = f.start + f.way * t * 2.6 / f.r, c = b.a + f.way * t * 2.9 / b.wide;
      return out.set(Math.cos(a) * f.r + Math.cos(c) * b.wide, f.y + b.up + Math.sin(t * .35 + b.a) * .8, Math.sin(a) * f.r + Math.sin(c) * b.wide);
    };
    moving.push(sec => {
      const dt = clamp(sec - team.last, 0, .1), night = uLight.value;
      team.last = sec;
      if (lead) {
        if (team.led !== lead) { team.led = lead; team.turn = lead.turn; team.tight = 0; }
        team.turn += Math.atan2(Math.sin(lead.turn - team.turn), Math.cos(lead.turn - team.turn)) * (1 - Math.exp(-3.2 * dt));
      } else team.led = null;
      let hit = false;
      birds.forEach((b, i) => {
        let turn, pitch = 0, roll = 0, show = 1;
        if (b.f.escort) {
          if (!lead) { bodies.setMatrixAt(i, M.makeScale(0, 0, 0)); wings.setMatrixAt(i, M); wings.setMatrixAt(i + birds.length, M); return; }
          const open = 1 - team.tight, aside = (1.75 + Math.sin(sec * .37) * .4 + b.rank * .62 * (b.hand > 0 ? 1 : .55)) * b.hand * (.12 + .88 * open) + Math.sin(sec * .9 + b.a) * .18, ahead = 3.1 + Math.sin(sec * .29 + 1) * .9 - b.rank * .95 + Math.sin(sec * .7 + b.a) * .22;
          turn = team.turn; const s = Math.sin(turn), c = Math.cos(turn);
          at3.set(lead.x + s * ahead + c * aside, lead.y + .55 + b.up * .3 + Math.sin(sec * 1.1 + b.a) * .14 + team.tight * .8 + Math.sin(lead.pitch || 0) * ahead, lead.z + c * ahead - s * aside);
          pitch = (lead.pitch || 0) * .7; roll = (lead.roll || 0) * .5;
          if (solid(at3.x, at3.y, at3.z, .5) >= 0) hit = true;
        } else {
          circling(b, sec, at3); circling(b, sec + .12, next);
          turn = Math.atan2(next.x - at3.x, next.z - at3.z); pitch = (next.y - at3.y) * .8; roll = -b.f.way * .32; show = 1 - night; // at night only the ones that follow the plane fly
        }
        const far = at3.distanceTo(camera.position), k = Math.max(b.f.escort ? .36 : .28, Math.min(.95, far * 6.5 / Math.max(1, eye.scale))) * b.size * show; // from far away they are a little bigger, or nobody would see them
        const work = clamp(.5 + 1.2 * Math.sin(sec * .55 + b.id * 1.3)), flap = .1 + Math.sin(sec * b.beat + b.a) * (.08 + .62 * work);
        E.set(-pitch, turn, roll); Q.setFromEuler(E);
        B.compose(at3, Q, S.set(k, k, k));
        bodies.setMatrixAt(i, W.makeScale(.24, .22, .92).premultiply(B));
        for (const hand of [0, 1]) { W.makeRotationZ(hand ? -flap : flap); if (hand) W.multiply(M.makeScale(-1, 1, 1)); wings.setMatrixAt(i + hand * birds.length, W.premultiply(B)); }
      });
      team.tight += ((hit ? 1 : 0) - team.tight) * (1 - Math.exp(-(hit ? 9 : .8) * dt));
      bodies.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true;
    });
  }
  function harbour(rnd) {
    const boats = Array.from({ length: 7 }, (_, i) => ({ r: side * (.68 + rnd() * .5), start: i / 7 * 6.28 + rnd() * .5, speed: (rnd() < .5 ? -1 : 1) * (.9 + rnd() * .8), size: 1 + rnd() * .7, color: ["#ffffff", "#e8553a", "#f3c14b", "#2f6fb0"][i % 4] }));
    const hulls = loose(hull, plain("#fff"), boats, b => b.color), sails = loose(sail, plain("#fbf7ec", { side: THREE.DoubleSide }), boats);
    const puffs = [], n = 8;
    for (let c = 0; c < n; c++) for (let i = 0, m = 9; i < m; i++) { const u = i / (m - 1) * 2 - 1, body = 1 - Math.abs(u); puffs.push({ a: c / n * 6.28, r: side * (.95 + (c * .37 % 1) * .7), y: side * (.34 + (c * .61 % 1) * .13), dx: u * 13 + rnd() * 2, dz: (rnd() - .5) * 9 * body, up: rnd() * 5 * body, s: 6 + body * 9 + rnd() * 3 }); }
    clouds = loose(ball, plain("#ffffff", { flatShading: true, roughness: 1, emissive: "#ffffff", emissiveIntensity: .1 }), puffs, null, false);
    const jobs = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) jobs.push({ i, j });
    cranes = loose(box, plain("#f2a91e", { roughness: .6 }), jobs);
    moving.push(sec => {
      boats.forEach((b, i) => {
        const a = b.start + b.speed * sec / b.r, bob = Math.sin(sec * 1.1 + i * 2) * .07;
        Q.setFromAxisAngle(UP, -a - Math.sign(b.speed) * Math.PI / 2);
        const x = Math.cos(a) * b.r * 1.12, z = Math.sin(a) * b.r * 1.12;
        hulls.setMatrixAt(i, at(x, -2.42 + bob, z, b.size, b.size, b.size, Q));
        sails.setMatrixAt(i, at(x, -1.75 + bob, z, b.size, b.size, b.size, Q));
      });
      const near = Math.hypot(camera.position.x, camera.position.z) || 1;
      puffs.forEach((p, i) => {
        const a = p.a + sec * .006, c = Math.cos(a), s = Math.sin(a), front = focus.range ? 0 : (c * camera.position.x + s * camera.position.z) / near, k = Math.max(.001, p.s * clamp((.5 - front) / .35)); // never between the camera and the city
        clouds.setMatrixAt(i, at(c * p.r - s * p.dx, p.y + p.up + p.s * .2, s * p.r + c * p.dx + p.dz, k, k * .62, k));
      });
      jobs.forEach(({ i, j }, n) => {
        const b = cranesAt[i];
        if (!b) { cranes.setMatrixAt(n, M.makeScale(0, 0, 0)); return; }
        const top = b.y + b.now + 3.2, a = i * 2.1 + Math.sin(sec * .16 + i) * 1.3, x = b.x + b.w / 2 + .16, z = b.z + b.d / 2 + .16, c = Math.cos(a), s = Math.sin(a), arm = 2.6 + Math.min(3, b.w);
        Q.setFromAxisAngle(UP, -a);
        const reach = arm * (.55 + .3 * Math.sin(sec * .23 + i * 3)), rope = 1.1 + Math.sin(sec * .3 + i) * .6;
        cranes.setMatrixAt(n, j === 0 ? at(x, b.y, z, .17, top - b.y + .5, .17) : j === 1 ? at(x + c * arm * .36, top, z + s * arm * .36, arm * 1.32, .13, .13, Q) : j === 2 ? at(x - c * arm * .28, top - .22, z - s * arm * .28, .42, .4, .3, Q) : j === 3 ? at(x + c * reach, top - rope, z + s * reach, .025, rope, .025) : at(x + c * reach, top - rope - .16, z + s * reach, .3, .16, .2, Q));
      });
      [hulls, sails, clouds, cranes].forEach(m => { m.instanceMatrix.needsUpdate = true; });
    });
  }

  /* ---------- history ---------- */
  function setTime(t, force) {
    if (t === time && !force) return;
    time = t;
    const recent = [];
    for (const b of buildings) {
      const k = t >= steps ? 1 : Layout.growth(b.steps, t);
      b.k = k;
      b.now = b.park ? b.h : Math.min(50, b.h * Math.pow(k, .56));
      let last = -99;
      for (let i = 0; i < b.steps.length && b.steps[i] <= t; i += 2) last = b.steps[i];
      if (t >= steps && b.last !== undefined) last = steps - (days - b.last) / days * steps;
      const heat = t >= steps ? 0 : clamp(1 - (t - last) / 5);
      if (heat !== b.heat) { b.heat = heat; b.stale = true; }
      if (!b.park && k > 0 && b.now > 2.5 && b.now < 18) recent.push([last + b.now * .01, b]);
    }
    for (const n of names) { n.holder.visible = n.b.k > .15; n.holder.position.set(n.b.x + n.b.roof.x, n.b.y + n.b.now, n.b.z + n.b.roof.z); }
    cranesAt = recent.sort((a, b) => b[0] - a[0]).slice(0, 6).map(r => r[1]);
    let any = false;
    for (const s of sets) any = s.update(t) || any;
    if (any) renderer.shadowMap.needsUpdate = true;
    if (buildings.some(b => b.stale)) paint(true);
  }
  let days = 1; // length of the history

  /* ---------- colours ---------- */
  function shade(b, i, out) {
    if (i === picked) return out.set("#fff3b8");
    out.set(filter && colorOf(b)[0] !== filter ? "#6d7274" : colorOf(b)[1]);
    const v = ((b.x * 13.7 + b.z * 7.3) % 1 + 1) % 1;
    out.multiplyScalar(.9 + v * .2);
    return b.heat ? out.lerp(C2.set("#ffe9a8"), b.heat * .8) : out;
  }
  function paint(onlyStale) {
    for (const s of sets) if (s.owners) {
      s.list.forEach(({ owner }, i) => { if (!onlyStale || buildings[owner].stale) shade(buildings[owner], owner, C).toArray(s.color, i * 3); });
      s.touch();
    }
    buildings.forEach(b => { b.stale = false; });
  }

  /* ---------- time of day ---------- */
  // hour, zenith, horizon, sun colour, sun, ambient, city lights, exposure
  const DAY = [
    [0, "#061029", "#142549", "#8fb0ef", .3, .24, 1, 1.1], [5.2, "#1c3866", "#c07a78", "#ffb58a", .6, .5, .85, 1.05], [7, "#4f93cc", "#ffd3a3", "#ffc58c", 2.1, .7, .12, .92],
    [9.5, "#2f80cb", "#b4daea", "#fff0d8", 2.3, .74, 0, .76], [15, "#2f80cb", "#bcdce6", "#fff0d8", 2.3, .74, 0, .76], [17.5, "#4285c0", "#f9cf98", "#ffc987", 2.3, .68, .04, .84],
    [19.2, "#405f98", "#fb925c", "#ff8646", 1.9, .58, .7, .95], [20.5, "#182c5a", "#a35372", "#dd8ba0", .5, .34, .95, 1.05], [21.6, "#061029", "#142549", "#8fb0ef", .3, .24, 1, 1.1], [24, "#061029", "#142549", "#8fb0ef", .3, .24, 1, 1.1]
  ];
  const sunWay = new THREE.Vector3(0, 1, 0), focus = { x: 0, z: 0, range: 0 };
  // Shadows cover the whole city from above, or only the surroundings of whoever is walking
  function aim(x = focus.x, z = focus.z, range = focus.range) {
    Object.assign(focus, { x, z, range });
    const r = range || side * .78, c = sun.shadow.camera;
    sun.target.position.set(x, 0, z);
    sun.position.copy(sunWay).multiplyScalar(230).add(sun.target.position);
    if (c.right !== r) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 460 }); c.updateProjectionMatrix(); }
    renderer.shadowMap.needsUpdate = true;
  }
  function setHour(h) {
    hour = h;
    let i = 0;
    while (i < DAY.length - 2 && DAY[i + 1][0] <= h) i++;
    const a = DAY[i], b = DAY[i + 1], t = clamp((h - a[0]) / (b[0] - a[0])), tone = (j, out) => out.set(a[j]).lerp(C2.set(b[j]), t), num = j => mix(a[j], b[j], t);
    tone(1, uSky.zenith.value); tone(2, uSky.horizon.value); tone(3, sun.color);
    sun.intensity = num(4); ambient.intensity = num(5); uLight.value = num(6); post.exposure = num(7);
    uSky.night.value = Math.max(0, (num(6) - .8) * 5);
    uSky.sunCol.value.copy(sun.color).multiplyScalar(Math.min(1, sun.intensity * .5));
    scene.fog.color.copy(uSky.horizon.value);
    ambient.color.copy(uSky.zenith.value).lerp(C2.set("#ffffff"), .45);
    ambient.groundColor.copy(uSky.horizon.value).multiplyScalar(.55);
    uWater.deep.value.set("#0f6f7c").lerp(uSky.zenith.value, .35).multiplyScalar(.25 + Math.min(1, sun.intensity / 2.4) * .75);
    uWater.horizon.value.copy(uSky.horizon.value);
    uWater.sunCol.value.copy(uSky.sunCol.value);
    uWater.foam.value = .25 + Math.min(1, sun.intensity / 2.4) * .75;
    const day = h > 5.8 && h < 20.4, f = day ? (h - 5.8) / 14.6 : ((h + 24 - 20.4) % 24) / 9.4, high = Math.max(.17, Math.sin(f * Math.PI) * 1.02), az = -1.2 + f * 4.9;
    sun.position.set(Math.cos(az) * Math.cos(high), Math.sin(high), Math.sin(az) * Math.cos(high));
    uSky.sunDir.value.copy(sun.position);
    uWater.sunDir.value.copy(sun.position);
    sunWay.copy(sun.position);
    aim();
    names.forEach(n => n.material.color.set("#ffffff").lerp(C2.set("#ffd48a").multiplyScalar(3.2), uLight.value));
    for (const s of sets) if (s.glow) { s.on = uLight.value > .05; s.materials[0].color.set(s.glow).multiplyScalar(uLight.value * .5); }
    alive.children.forEach(m => { if (m.userData.glow) m.material.color.set(m.userData.glow).multiplyScalar(uLight.value * .5); });
    if (clouds) clouds.material.emissive.copy(uSky.horizon.value);
    Kit.uSun.value.copy(sunWay); Kit.uSunCol.value.copy(uSky.sunCol.value);
    renderer.shadowMap.needsUpdate = true;
  }

  /* ---------- last pass: glow, miniature lens, film colours ---------- */
  const post = { exposure: 1, lens: 1, samples: 4, held: null, scene: null, blur: [], w: 0, h: 0 };
  {
    const HDR = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), room = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    quad.frustumCulled = false;
    room.add(quad);
    const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: "varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "varying vec2 uv0;\n" + fragmentShader });
    const blur = pass({ map: { value: null }, step_: { value: new THREE.Vector2() } }, `uniform sampler2D map;uniform vec2 step_;
      void main(){vec3 c=min(texture2D(map,uv0).rgb,vec3(12.))*.227;
        c+=(min(texture2D(map,uv0+step_*1.385).rgb,vec3(12.))+min(texture2D(map,uv0-step_*1.385).rgb,vec3(12.)))*.316;
        c+=(min(texture2D(map,uv0+step_*3.231).rgb,vec3(12.))+min(texture2D(map,uv0-step_*3.231).rgb,vec3(12.)))*.0703;gl_FragColor=vec4(c,1.);}`);
    const film = pass({ map: { value: null }, soft: { value: null }, wide: { value: null }, exposure: { value: 1 }, lens: { value: 1 }, glow: { value: .1 }, part: { value: new THREE.Vector4(0, 0, 1, 1) } }, `uniform sampler2D map,soft,wide;uniform float exposure,lens,glow;uniform vec4 part;
      vec3 rrt(vec3 v){vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;return a/b;}
      vec3 aces(vec3 c){const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);return clamp(B*rrt(A*(c*exposure/.6)),0.,1.);}
      void main(){vec2 p=part.xy+uv0*part.zw;
        float away=smoothstep(.2,.62,abs(p.y-.47))*lens;
        vec3 c=mix(texture2D(map,uv0).rgb,texture2D(soft,uv0).rgb,away);
        c+=texture2D(wide,uv0).rgb*glow+max(texture2D(soft,uv0).rgb-.9,0.)*glow*1.4;
        c=aces(c);
        c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.12);
        c*=1.-.32*dot(p-.5,p-.5);
        c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
        gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)-.5)/255.,1.);}`);
    post.resize = (w, h) => {
      Kit.uSoft.value = post.samples ? 1 : 0;
      if (post.w === w && post.h === h && post.scene.samples === post.samples) return;
      Object.assign(post, { w, h });
      [post.scene, ...post.blur].forEach(t => t?.dispose());
      post.scene = new THREE.WebGLRenderTarget(w, h, { ...HDR, samples: post.samples, stencilBuffer: true }); // the stencil brings a 24 bit depth buffer
      renderer.properties.get(post.scene).__ignoreDepthValues = true; // only the colours are needed afterwards: copying the depth of every sample took longer than drawing the city
      post.blur = [4, 4, 12, 12].map(d => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(w / d)), Math.max(1, Math.ceil(h / d)), { ...HDR, depthBuffer: false }));
    };
    const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(room, eye); };
    const soften = (from, a, b, x) => {
      blur.uniforms.map.value = from.texture; blur.uniforms.step_.value.set(x / a.width, 0); draw(blur, a);
      blur.uniforms.map.value = a.texture; blur.uniforms.step_.value.set(0, x / a.height); draw(blur, b);
    };
    post.render = part => {
      renderer.setRenderTarget(post.scene);
      renderer.render(scene, camera);
      if (post.held) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(post.held.scene, post.held.camera); renderer.autoClear = true; } // the knife, over everything
      const [a, b, c, d] = post.blur;
      soften(post.scene, a, b, 1); soften(b, c, d, 1);
      const u = film.uniforms;
      u.map.value = post.scene.texture; u.soft.value = b.texture; u.wide.value = d.texture;
      u.exposure.value = post.exposure; u.lens.value = post.lens; u.glow.value = mix(.025, .12, uLight.value);
      u.part.value.set(...(part || [0, 0, 1, 1]));
      draw(film, null);
    };
  }

  /* The graphics card needs about a tenth of a second to get each kind of material ready, and three.js asks for it, and
     waits, the first time it is on screen: entering a street stopped the picture again and again. Most browsers can do that
     work on the side. So every program is asked for beforehand, and when three.js needs it the driver already has it.
     Returns one object for each material: begin() asks for it, done() tells if it is there, and finish() leaves it in three.js. */
  const gl = renderer.getContext(), aside = gl.getExtension("KHR_parallel_shader_compile");
  function prepare(from = scene, eyes = camera) {
    const jobs = [], known = new Set(), spare = [], depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const add = (object, material, shadow) => {
      const key = [material.uuid, !!object.isInstancedMesh, !!object.instanceColor, shadow].join();
      if (known.has(key)) return;
      known.add(key);
      const compile = m => {
        const one = Object.create(object, { material: { value: m } }), stage = { isScene: true, fog: shadow ? null : from.fog, environment: shadow ? null : from.environment, traverseVisible: f => from.traverseVisible(f), traverse: f => f(one) }, target = renderer.getRenderTarget();
        renderer.setRenderTarget(shadow ? sun.shadow.map : post.scene); renderer.compile(stage, eyes); renderer.setRenderTarget(target);
      };
      const asked = [];
      jobs.push({
        begin() {
          if (!aside) return;
          // A stand-in for the material goes through three.js without any of the questions that make it wait, and is thrown away.
          // It has a name of its own, so that nothing that is drawn in the meantime can use it: it would be black
          const m = Object.create(material, { _listeners: { value: undefined, writable: true }, customProgramCacheKey: { value: () => "aside " + material.customProgramCacheKey() } }), link = gl.linkProgram;
          const quiet = { linkProgram(p) { asked.push(p); link.call(gl, p); }, getProgramInfoLog: () => "", getShaderInfoLog: () => "", getProgramParameter: (p, what) => what === gl.LINK_STATUS ? true : 0, deleteProgram() {} };
          Object.assign(gl, quiet);
          try { compile(m); spare.push(m); } finally { for (const k in quiet) delete gl[k]; } // kept for now, so that the same program isn't asked for twice
        },
        done: () => asked.every(p => gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR)),
        finish() {
          if (spare.length) { gl.deleteProgram = () => {}; try { spare.splice(0).forEach(m => m.dispose()); } finally { delete gl.deleteProgram; } }
          asked.forEach(p => { gl.getProgramParameter(p, gl.LINK_STATUS); }); compile(material); asked.splice(0).forEach(p => gl.deleteProgram(p));
        }
      });
    };
    from.traverse(o => {
      if (!o.isMesh) return;
      const own = [].concat(o.material);
      if (o.parent !== cast_) own.forEach(m => add(o, m, false)); // those only throw shadows
      if (o.castShadow && from === scene) { const d = o.customDepthMaterial || depth; if (o.customDepthMaterial) d.side = own[0].shadowSide ?? [1, 0, 2][own[0].side]; add(o, d, true); }
    });
    return jobs;
  }

  /* ---------- drawing ---------- */
  function size(w, h, ratio = 1) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    post.resize(canvas.width, canvas.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function render(sec, part) {
    clock = sec;
    uTime.value = uWater.time.value = sec;
    if (beacons) beacons.on = uLight.value > .2 && Math.sin(sec * 2.4) > -.2;
    const d = camera.position.length();
    camera.near = focus.range ? .05 : clamp(d * .02, .4, 8);
    camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    water.position.x = camera.position.x; water.position.z = camera.position.z;
    scene.fog.near = focus.range ? side * .5 : d + side * .9; scene.fog.far = focus.range ? side * 3.2 : d + side * 6;
    uWater.fogRange.value.set(scene.fog.near, scene.fog.far);
    renderer.info.reset();
    camera.updateMatrixWorld();
    eye.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()));
    eye.scale = camera.projectionMatrix.elements[5] * canvas.height / 2; // how many pixels one unit takes at distance one
    moving.forEach(f => f(sec));
    measureBands();
    sets.forEach(s => s.choose());
    if (focus.range && renderer.shadowMap.needsUpdate) {
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      shadowMatrices.call(sun.shadow, sun);
      light.copy(sun.shadow.getFrustum());
      sets.forEach(s => s.darken());
    }
    drawn++;
    post.render(part);
  }

  /** Camera for a frame of the given proportion. turn in radians, high from 0 to 1, zoom 1 = whole city. */
  function frame(aspect, turn, high, zoom = 1) {
    const v = camera.fov * Math.PI / 360, half = Math.atan(Math.tan(v) * Math.min(1, aspect * .92)), dist = side * .63 / Math.sin(half) * zoom + tallest * .4, up = mix(.2, .95, high);
    const target = new THREE.Vector3(0, Math.min(11, tallest * .24), 0);
    return { target, position: new THREE.Vector3(Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)).multiplyScalar(dist).add(target) };
  }

  const ray = new THREE.Raycaster(), point = new THREE.Vector2(), bounds = new THREE.Box3(), spotHit = new THREE.Vector3();
  function pick(x, y) {
    ray.setFromCamera(point.set(x * 2 - 1, 1 - y * 2), camera);
    let best = -1, near = Infinity;
    buildings.forEach((b, i) => {
      if (b.k <= 0) return;
      bounds.min.set(b.x - b.w / 2, b.y, b.z - b.d / 2); bounds.max.set(b.x + b.w / 2, b.y + (b.park ? .1 : b.now), b.z + b.d / 2);
      if (ray.ray.intersectBox(bounds, spotHit) && spotHit.distanceTo(camera.position) < near) { near = spotHit.distanceTo(camera.position); best = i; }
    });
    return best;
  }

  return {
    canvas, renderer, scene, camera, post, size, render, prepare, frame, pick, setTime, setHour, paint, aim, ground, solid, around, districtAt, lettering, walk, small, box, ball, round, plain, kit,
    /** Trunks, posts and parked cars around a point: { x, z, r, born, gone, top: height of the roof, only for cars } */
    posts: (x, z) => { const out = [], a = Math.floor(x / 2), b = Math.floor(z / 2); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of posts.get(i + "," + j) || []) if (time >= p.born && time < p.gone) out.push(p); return out; },
    get cars() { return cars; }, get trees() { return trees; }, set walker(p) { walker = p; }, /** Whoever the gulls fly with: { x, y, z, turn } */ set lead(p) { lead = p; }, set apart(d) { apart = d; },
    load(files, name, historyDays) { days = historyDays || 1; load(files, name); },
    holdMirror(on, size) { mirrorHeld = on; if (size) water.getRenderTarget().setSize(size, size); },
    /** by(building) returns [group name, colour] */
    colorBy(by, only = null) { colorOf = by; filter = only; paint(); },
    select(i) { picked = i; paint(); },
    get buildings() { return buildings; }, get signs() { return signs; }, get side() { return side; }, get time() { return time; }, get hour() { return hour; }, get picked() { return picked; }, get tallest() { return tallest; }, get clock() { return clock; }, get lots() { return districts; }, get light() { return uLight.value; }, get steps() { return steps; }
  };
})();
