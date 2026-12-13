/**
 * The entrance's globe: one small WebGL shader that draws the Earth's city lights on a sphere, in black and white,
 * turning once every four minutes. No three.js or globe.gl here (the entrance stays light). Still when the
 * visitor's motion setting asks for it, paused when the tab is hidden, nothing at all without WebGL.
 */
const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
const FRAG = `precision highp float;
varying vec2 v;uniform sampler2D t;uniform float rot;uniform float light;uniform float edge;
const float PI=3.14159265;
void main(){
  vec2 p=v;float r2=dot(p,p);
  if(r2>1.){gl_FragColor=vec4(0.);return;}
  float z=sqrt(1.-r2);
  float tl=0.42;float y=p.y*cos(tl)+z*sin(tl);float zz=-p.y*sin(tl)+z*cos(tl);
  float lon=atan(p.x,zz)+rot;float lat=asin(clamp(y,-1.,1.));
  vec3 c=texture2D(t,vec2(fract(lon/(2.*PI)+.5),.5-lat/PI)).rgb;
  float m=dot(c,vec3(.299,.587,.114));float l=smoothstep(.16,.85,m)*1.15+smoothstep(.02,.16,m)*.07;
  float limb=smoothstep(0.,.5,z);float rim=pow(1.-z,5.)*.22;
  float a=smoothstep(1.,1.-edge,sqrt(r2));
  vec3 col;
  if(light<.5){col=vec3(.05)+vec3(l)*limb+vec3(rim);}
  else{col=vec3(.962)-vec3(l)*limb*.8-vec3(rim*.3);}
  gl_FragColor=vec4(col*a,a);
}`;

export function mountEntranceGlobe(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) return;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRot = gl.getUniformLocation(prog, 'rot'), uLight = gl.getUniformLocation(prog, 'light'), uEdge = gl.getUniformLocation(prog, 'edge');
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const still = document.documentElement.dataset.motion === 'still';
  const start = performance.now(), base = -0.75; // opens over the Atlantic: Europe and the Americas lit at once
  let raf = 0, ready = false;

  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * dpr);
    if (canvas.width !== w) { canvas.width = w; canvas.height = w; }
    gl.viewport(0, 0, w, w);
    gl.uniform1f(uEdge, 3 / Math.max(w, 1));
  };
  const draw = (t: number) => {
    if (!ready) return;
    size();
    gl.uniform1f(uLight, document.documentElement.dataset.theme === 'light' ? 1 : 0);
    gl.uniform1f(uRot, base + (still ? 0 : ((t - start) / 240_000) * Math.PI * 2));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  const loop = (t: number) => { draw(t); raf = requestAnimationFrame(loop); };

  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    ready = true;
    draw(performance.now());
    canvas.classList.add('is-on');
    if (!still) raf = requestAnimationFrame(loop);
  };
  img.src = '/images/earth/earth-night-2048.webp';

  addEventListener('resize', () => draw(performance.now()));
  document.addEventListener('visibilitychange', () => {
    if (still) return;
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(loop);
  });
  // A theme change elsewhere (another tab) redraws at once.
  new MutationObserver(() => draw(performance.now())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
