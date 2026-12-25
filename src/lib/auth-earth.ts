/**
 * The Earth behind the sign-in family (Glass and Horizon): one small shader and how it is lit. Pure strings and
 * numbers, read by the page (src/scripts/auth-globe.ts) and by scripts/make-auth-earth.mjs, which draws the stills
 * with the same code, so the picture that arrives first and the one that turns are the same picture.
 *
 * Units: the planet's radius is 1 and its centre 0, 0. `box` is the rectangle of that space being drawn.
 */

/** The latitudes the horizon ever shows; the textures hold only these. */
export const BAND = { north: 62, south: -28 };

/** The page says where the sun stands (`--sun` on the Earth's frame, styles/auth.css): where along the limb the light is strongest (x to the right, y how high behind the planet it stands). */
/** `turn` is the meridian facing us, in radians (`--turn` on the page). */
export const LOOK = {
  tilt: -0.55,
};

/** The opening frames. `box`: x and y of its middle, then its width and height, in radii; styles/auth.css places it (`.au__globe i`). */
export const STILLS = [
  { name: '', width: 2560, small: 1280, sun: [0.26, 0.96] as [number, number], turn: -1.42, box: [0, 0.72, 1.3, 0.86] as [number, number, number, number] },
  { name: '-side', width: 2560, small: 0, sun: [-0.62, 0.78] as [number, number], turn: -0.62, box: [0, 0.46, 2.24, 1.32] as [number, number, number, number] }, // the comparison's D, seen from the side
];

export const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';

export const FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D day;uniform sampler2D night;
uniform float rot;uniform float light;uniform float tl;uniform float px;uniform vec2 sun;uniform vec4 box;
const float PI=3.14159265;
const float TOP=${(BAND.north / 180).toFixed(6)};const float SPAN=${((BAND.north - BAND.south) / 180).toFixed(6)};
float grain(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5;}
void main(){
  vec2 p=box.xy+v*box.zw;float r=length(p);
  // Along the limb: brightest where the sun stands behind it, falling away gently to both sides.
  float along=dot(p/max(r,.001),normalize(sun));
  float day0=smoothstep(.30,1.,along);
  float dn=grain(gl_FragCoord.xy)/255.;
  float d=max(r-1.,0.);
  // The air above the planet, in three layers: a fine bright line, the glow, and a wide breath into the dark.
  float out0=1.-smoothstep(.05,.15,d); // it ends inside the picture, never at its edge
  float air=(.62*exp(-d*150.)+.25*exp(-d*42.)+.11*exp(-d*13.))*out0;
  float edge=smoothstep(px*.75,-px*.75,r-1.);

  float q=min(r,.99999);vec2 s=p*(q/max(r,.001));
  float z=sqrt(1.-q*q);
  float y=s.y*cos(tl)+z*sin(tl);float zz=-s.y*sin(tl)+z*cos(tl);
  float lon=atan(s.x,zz)+rot;float lat=asin(clamp(y,-1.,1.));
  vec2 uv=vec2(lon/(2.*PI)+.5,(TOP-lat/PI)/SPAN);
  float dt=texture2D(day,uv).r;float nt=texture2D(night,uv).r;
  // The surface as it was photographed, its own relief kept, brought into one quiet range of grey.
  float land=smoothstep(.09,.40,dt);
  float geo=land*(.34+.66*smoothstep(.12,.78,dt));
  float haze=pow(1.-z,4.2);          // looking through more air toward the edge
  float rim=pow(1.-z,13.);
  if(light<.5){
    float k=.42+.58*day0;
    float lit=(1.-smoothstep(.10,.80,z))*(.35+.65*day0);  // daylight reaching over the horizon
    float dusk=1.-smoothstep(.0,.95,z);
    float body=geo*(lit*.46+dusk*.07+.022)+.020*dusk;
    float city=(smoothstep(.22,.85,nt)+smoothstep(.05,.22,nt)*.09)*smoothstep(.22,.62,z);
    vec3 cool=vec3(.945,.968,1.);
    vec3 col=vec3(.95,.97,1.)*body+cool*(haze*.13+rim*.46)*k+vec3(1.,.985,.955)*city*.72+vec3(.043,.043,.049); // its night is the page's own dark, not a hole in it
    vec3 sky=cool*air*k*.62;
    col=clamp(mix(sky,col,edge),0.,1.);
    float solid=max(col.r,max(col.g,col.b)); // before the grain, or the picture's transparency is all noise
    col=clamp(col+dn,0.,1.);
    // Inside, the planet is solid; outside, only as solid as its light is bright, so it adds to the page's own black.
    gl_FragColor=vec4(col,mix(solid,1.,edge));
  }else{
    float k=.55+.45*day0;
    float lit=1.-smoothstep(.0,.95,z);
    // On white the forests must count as land too, so the shore is found much nearer the sea's own tone.
    float shore=smoothstep(.124,.172,dt);
    float sea=.765+.085*lit;
    float col=clamp(mix(sea,.885+.085*smoothstep(.15,.65,dt),shore*(.62+.38*geo)),0.,1.);
    col=mix(col,1.,clamp(haze*.55+rim*.6,0.,1.)*k);
    float air2=(.62*exp(-d*120.)+.38*exp(-d*15.))*out0;
    float c=mix(1.,col,edge)+dn;float a=mix(air2,1.,edge);
    gl_FragColor=vec4(vec3(clamp(c,0.,1.))*a,a);
  }
}`;
