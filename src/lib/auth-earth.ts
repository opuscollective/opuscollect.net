/**
 * The Earth behind the sign-in family: one small shader, and how it is lit and turned in each composition. Pure strings
 * and numbers, read by the page (src/scripts/auth-globe.ts) and by scripts/make-auth-earth.mjs, which draws the stills
 * with the same code, so the picture that arrives first and the one that turns are the same picture.
 *
 * Units: the planet's radius is 1 and its centre 0, 0. `box` is the middle and half size of the rectangle being drawn.
 * The three layers are NASA's own (public/images/earth/SOURCES.md): the surface, the lights at night, and the clouds.
 */

/** The latitudes the textures hold. */
export const BAND = { north: 80, south: -60 };
/**
 * A flat map gives the pole a whole row of pixels, so on a ball it bursts into rays. From these latitudes up the planet is
 * read from a second picture taken from straight above the pole (auth-cap: surface, lights and clouds, a quarter each).
 */
export const CAP = { edge: 50, from: 58, to: 67 };
/** How far above the planet its light reaches, in radii (`win` in the shader). */
export const AIR = 0.32;

export interface Scene {
  /** The meridian facing us, how far the pole leans toward us, and how far the planet leans over, in radians. */
  pose: [number, number, number];
  /** Where the sun stands: right, up, toward us. Behind the planet (negative) leaves a thin day and a wide night. */
  sun: [number, number, number];
  /** Strength of the air, the clouds, the city lights and the daylight. */
  look: [number, number, number, number];
}
/** `side`: the planet stands beside the form. `low`: it rises from the foot of the screen (phones, tablets, narrow windows). */
export const SCENES: Record<'side' | 'low', Scene> = {
  side: { pose: [-0.95, 0.27, -0.2], sun: [-0.5, 0.8, -0.86], look: [1.25, 0.72, 1.2, 1.25] },
  low: { pose: [-1.45, -0.05, -0.1], sun: [-0.55, 0.85, -0.85], look: [1.25, 0.7, 1.2, 1.2] },
};
/** When the planet stands beside the form. The same condition as in styles/auth.css. */
export const SIDE = '(min-width: 1240px) and (min-aspect-ratio: 5/4)';

/** The opening frames: x and y of the middle, then width and height, in radii. styles/auth.css places them (`.au__globe i`). */
export const STILLS = { side: { width: 2560, box: [0, 0.485, 2.64, 1.67] }, low: { width: 1440, box: [0, 0.76, 2, 1.12] } } as const;


const rad = (deg: number) => ((deg * Math.PI) / 180).toFixed(6);

export const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';

export const FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D day;uniform sampler2D night;uniform sampler2D cloud;uniform sampler2D cap;
uniform vec4 box;uniform vec3 pose;uniform vec3 sun;uniform vec4 look;uniform float drift;uniform float px;uniform float light;uniform float fine;
const float PI=3.14159265;
const float TOP=${(BAND.north / 180).toFixed(6)};const float SPAN=${((BAND.north - BAND.south) / 180).toFixed(6)};
const float CAP=${(((90 - CAP.edge) * Math.PI) / 180).toFixed(6)};
// One quarter of the cap: x turns with the meridian, r with the distance from the pole.
vec2 pole(float lon,float lat,vec2 q){return q+.25+.25*vec2(cos(lon),sin(lon))*(PI*.5-lat)/CAP;}
float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5;}
void main(){
  vec2 p=box.xy+v*box.zw;float r=length(p);vec2 dir=p/max(r,.001);
  vec3 S=normalize(sun);
  float side=dot(dir,normalize(S.xy));
  float h=max(r-1.,0.);
  float arc=smoothstep(-.35,1.,side);arc*=arc;
  float hot=pow(max(side,0.),9.);
  // The air above the planet: a fine bright line, the glow, and two wide breaths into the dark. It has ended (win)
  // well inside the picture's own edges, so there is no edge to see.
  float win=1.-smoothstep(.10,.30,h);
  float air=(.70*exp(-h*210.)+.26*exp(-h*62.)+.115*exp(-h*21.)+.05*exp(-h*8.5))*win;
  float glow=air*(.10+.62*arc+.75*hot)*look.x;
  float edge=smoothstep(px*.8,-px*.8,r-1.);
  float q=min(r,.99999);vec2 s=dir*q;float z=sqrt(1.-q*q);vec3 n=vec3(s,z);
  float cr=cos(pose.z),sr=sin(pose.z);vec2 t=vec2(s.x*cr+s.y*sr,s.y*cr-s.x*sr);
  float y=t.y*cos(pose.y)+z*sin(pose.y);float zz=-t.y*sin(pose.y)+z*cos(pose.y);
  float lon=atan(t.x,zz)+pose.x;float lat=asin(clamp(y,-1.,1.));
  vec2 uv=vec2(lon/(2.*PI)+.5,(TOP-lat/PI)/SPAN);
  float k=smoothstep(${rad(CAP.from)},${rad(CAP.to)},lat);
  float dt=mix(texture2D(day,uv).r,texture2D(cap,pole(lon,lat,vec2(0.))).r,k);
  float nt=mix(texture2D(night,uv).r,texture2D(cap,pole(lon,lat,vec2(.5,0.))).r,k);
  // The shadow a cloud throws is read a little toward the sun: along the ground, so it is as long at the pole as anywhere.
  vec2 cu=uv+vec2(drift,0.),off=vec2(S.x/max(cos(lat),.3),-S.y*2.)*.0022;float cn=lon+drift*2.*PI;
  float cl=smoothstep(.06,1.02,mix(texture2D(cloud,cu,.35).r,texture2D(cap,pole(cn,lat,vec2(0.,.5))).r,k));
  float cs=smoothstep(.06,1.02,mix(texture2D(cloud,cu+off,.8).r,texture2D(cap,pole(cn,lat,vec2(0.,.5))+vec2(S.x,S.y)*.0016,.5).r,k));
  // Day, dusk and night fall where the sun really stands, behind the planet's shoulder.
  float mu=dot(n,S);
  float lit=smoothstep(-.08,.55,mu);lit*=.55+.45*lit;
  float dusk=smoothstep(-.42,.06,mu);
  float land=smoothstep(.07,.34,dt);
  float ground=mix(.045,.10+.62*smoothstep(.08,.85,dt),land);
  float relief=clamp(1.+(cl-cs)*1.1,.35,1.6);
  float white=cl*look.y;
  float surf=mix(ground,.95*relief,white*.86)*lit;
  float dark=(.012+.030*land*(.5+dt)+.030*white*relief)*(.35+.65*dusk)*smoothstep(0.,.35,z);
  float c0=smoothstep(.16,1.05,nt);
  float halo=smoothstep(.03,.7,texture2D(night,uv,3.2).r)*(1.-k);
  float city=(c0*c0*1.7+smoothstep(.05,.5,nt)*.20+halo*.24)*(1.-smoothstep(-.12,.16,mu))*smoothstep(.10,.5,z)*(1.-white*.72)*look.z;
  float f=1.-z;
  float haze=(pow(f,3.4)*.24+pow(f,11.)*.52)*(.10+.72*arc+.55*hot)*look.x;
  vec3 cool=vec3(.93,.965,1.);
  vec3 ink=vec3(.051,.051,.0588);
  // A grain finer than the eye keeps the long dark gradients from breaking into bands.
  float dn=(grain(gl_FragCoord.xy)+hash(gl_FragCoord.xy)*.6)*fine/255.;
  if(light>.5){
    // By day, on paper: the same planet in silver. Sea, land and cloud are three clear steps, the side away from the light
    // falls into shade so it reads as a ball, and only its very edge is lost in white air.
    float up=clamp(dot(n,normalize(vec3(S.xy,.55))),0.,1.);
    float tone=mix(.60,.755+.10*smoothstep(.15,.8,dt),land);
    tone=mix(tone,.985*mix(1.,relief,.22),white*.86)*(.80+.20*up);
    float air2=clamp(pow(f,3.2)*.42+pow(f,10.)*.72,0.,1.)*(.35+.65*arc);
    float c=mix(tone,1.,air2)+dn;
    float w=(.62*exp(-h*120.)+.38*exp(-h*15.))*win*(.35+.65*arc);
    float a2=mix(w,1.,edge);float cc=mix(1.,clamp(c,0.,1.),edge);
    gl_FragColor=vec4(vec3(cc*a2),a2);return;
  }
  vec3 e=vec3(.97,.985,1.)*(surf*look.w+dark)+vec3(1.,.985,.95)*city+cool*haze;
  e=1.-exp(-e*1.25);
  vec3 body=ink*.72+e*(1.-ink*.72);
  vec3 a=1.-exp(-cool*glow*1.1);
  vec3 col=mix(a,body,edge);
  float al=mix(max(a.r,max(a.g,a.b)),1.,edge);
  gl_FragColor=vec4(clamp(col+dn,0.,1.),al);
}`;
