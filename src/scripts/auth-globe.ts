/**
 * The decorative globe behind the sign-in family of pages (AuthFrame.astro): the same Earth as World and the
 * entrance, in black and white. One small WebGL shader, no three.js or globe.gl. Two public NASA layers the site
 * already ships (surface and city lights, both 2K), fetched only after the page is idle, so the form is never
 * waiting on it. It asks the server nothing about anyone: two static images and no API.
 * Without WebGL, or with data saving on, the CSS sphere under the canvas is the whole picture. With motion reduced
 * or off the globe is drawn once and stays still. Paused while the tab is hidden; about 30 frames a second.
 */
const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
const FRAG = `precision highp float;
varying vec2 v;uniform sampler2D day;uniform sampler2D night;
uniform float rot;uniform float light;uniform float amt;uniform float edge;uniform vec3 sun;uniform float rimk;uniform float tl;uniform vec4 box;
const float PI=3.14159265;const float R=.86;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec2 p=(box.xy+v*box.zw)/R;float r=length(p);
  vec3 L=normalize(sun);
  if(r>1.){
    // A breath of atmosphere outside the limb, only on the side the light reaches.
    float h=exp(-(r-1.)*26.)*clamp(dot(normalize(vec3(p,0.)),L)*.9+.25,0.,1.)*amt+exp(-(r-1.)*60.)*rimk*.5;
    if(light<.5){float a=h*.30;gl_FragColor=vec4(vec3(.86,.88,.91)*a,a);}
    else{float a=h*.10;gl_FragColor=vec4(vec3(.55)*a,a);}
    return;
  }
  float z=sqrt(1.-r*r);vec3 N=vec3(p,z);
  float y=p.y*cos(tl)+z*sin(tl);float zz=-p.y*sin(tl)+z*cos(tl);
  float lon=atan(p.x,zz)+rot;float lat=asin(clamp(y,-1.,1.));
  vec2 uv=vec2(fract(lon/(2.*PI)+.5),.5-lat/PI);
  float d=lum(texture2D(day,uv).rgb);float n=lum(texture2D(night,uv).rgb);
  // Land against sea in one tone: the surface's own brightness, flattened into quiet relief.
  float land=smoothstep(.10,.42,d);float geo=land*(.55+.45*smoothstep(.2,.8,d));
  float city=smoothstep(.20,.85,n)*1.1+smoothstep(.04,.20,n)*.10;
  float diff=dot(N,L);float lit=smoothstep(-.10,.55,diff);
  float fres=pow(1.-z,3.5);
  float a=smoothstep(1.,1.-edge,r);
  vec3 col;float alpha;
  if(light<.5){
    // Out of darkness: silver light on the near side, the cities on the far one, nothing where neither reaches.
    vec3 silver=vec3(.86,.88,.91);
    float body=(lit*(.05+geo*.34)+geo*.022)*amt;
    float rim=fres*(lit*.55+.04)*amt+pow(1.-z,7.)*rimk;
    float lights=city*(1.-smoothstep(-.02,.42,diff))*smoothstep(0.,.4,z)*(.5+.5*amt);
    col=silver*(body+rim)+vec3(1.,.98,.95)*lights*1.15;
    alpha=clamp(max(max(col.r,col.g),col.b)*1.6+lit*.5*amt,0.,1.);
    gl_FragColor=vec4(col*a,alpha*a);
  }else{
    // In light: a pale silver sphere, land a tone darker than sea, cities as fine dark points on the shaded side.
    float shade=(1.-lit)*.12*amt;
    float g=geo*(.085+.04*lit)*amt;
    float rim=fres*(1.-lit)*.10*amt+pow(1.-z,4.)*rimk*.22;
    float pts=city*(1.-smoothstep(-.05,.4,diff))*smoothstep(0.,.45,z)*.5*(.4+.6*amt);
    float ink=clamp(shade+g+rim+pts,0.,1.);
    gl_FragColor=vec4(vec3(.10,.10,.11)*ink*a,ink*a);
  }
}`;

/**
 * How each composition is lit: [sun x, y, z, limb light] for desktop then phone, per theme, with the globe's tilt
 * and the longitude it opens on. Dark: where the sun reaches is silver, the rest is city lights. Light: ink on white,
 * so the shaded side is the one that shows.
 */
type Look = { tilt: number; base: number; dark: number[][]; light: number[][] };
const LOOKS: Record<string, Look> = {
  split: { tilt: 0.36, base: -1.35, dark: [[-0.6, 0.66, -0.12, 0.5], [-0.35, -0.55, 0.75, 0.3]], light: [[-0.7, 0.3, 0.45, 0.7], [0.55, 0.62, 0.3, 0.5]] },
  floating: { tilt: 0.5, base: -1.5, dark: [[0.62, 0.62, -0.22, 0], [0.5, 0.7, -0.2, 0]], light: [[-0.5, -0.5, 0.55, 0], [-0.4, -0.6, 0.55, 0]] },
  glass: { tilt: 0.36, base: -1.2, dark: [[-0.66, 0.62, -0.05, 0.6], [-0.6, 0.66, -0.05, 0.6]], light: [[0.5, -0.55, 0.5, 0.8], [0.5, -0.55, 0.5, 0.8]] },
  horizon: { tilt: -0.55, base: -1.25, dark: [[0, 0.9, -0.32, 0.9], [0, 0.9, -0.32, 0.9]], light: [[0, -0.7, 0.6, 0.9], [0, -0.7, 0.6, 0.9]] },
};

const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 300));
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; });

export function mountAuthGlobe(canvas: HTMLCanvasElement) {
  const root = document.documentElement;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  const start = () => idle(() => void run());
  if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });

  async function run() {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true, powerPreference: 'low-power' });
    if (!gl) return;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    let imgs: HTMLImageElement[];
    try { imgs = await Promise.all([load('/images/earth/earth-day-2048.webp'), load(matchMedia('(min-width: 960px)').matches ? '/images/earth/earth-night-4096.webp' : '/images/earth/earth-night-2048.webp')]); } catch { return; }
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRot = U('rot'), uLight = U('light'), uAmt = U('amt'), uEdge = U('edge'), uSun = U('sun'), uRim = U('rimk'), uTilt = U('tl'), uBox = U('box');
    imgs.forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    gl.uniform1i(U('day'), 0); gl.uniform1i(U('night'), 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const still = root.dataset.motion === 'still';
    const t0 = performance.now();
    const TURN = 480_000; // one turn in eight minutes
    let raf = 0, last = 0, seen = true;

    const draw = (t: number) => {
      // Only the part of the globe that is on screen is drawn: the canvas is that rectangle of the globe's square,
      // so a planet several screens wide keeps a sharp limb and costs no more than the pixels it shows.
      const host = canvas.parentElement!, frame = host.parentElement!;
      const g = host.getBoundingClientRect(), f = frame.getBoundingClientRect();
      if (!g.width) return;
      const x0 = Math.max(g.left, f.left), x1 = Math.min(g.right, f.right), y0 = Math.max(g.top, f.top), y1 = Math.min(g.bottom, f.bottom);
      const cw = Math.ceil(x1 - x0), ch = Math.ceil(y1 - y0);
      if (cw <= 0 || ch <= 0) return;
      const s = canvas.style;
      s.left = x0 - g.left + 'px'; s.top = y0 - g.top + 'px'; s.width = cw + 'px'; s.height = ch + 'px';
      const dpr = Math.min(devicePixelRatio || 1, 1.5) * Math.min(1, 2000 / (Math.max(cw, ch) * Math.min(devicePixelRatio || 1, 1.5)));
      const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform4f(uBox, ((x0 + cw / 2 - g.left) / g.width) * 2 - 1, 1 - ((y0 + ch / 2 - g.top) / g.height) * 2, cw / g.width, ch / g.height);
      const phone = matchMedia('(max-width: 959px)').matches;
      gl.uniform1f(uEdge, 3 / (g.width * dpr));
      gl.uniform1f(uLight, root.dataset.theme === 'light' ? 1 : 0);
      gl.uniform1f(uAmt, 1);
      const look = LOOKS[canvas.dataset.layout || 'split'] || LOOKS.split;
      const k = look[root.dataset.theme === 'light' ? 'light' : 'dark'][phone ? 1 : 0];
      gl.uniform3f(uSun, k[0], k[1], k[2]); gl.uniform1f(uRim, k[3]); gl.uniform1f(uTilt, look.tilt);
      const base = look.base;
      gl.uniform1f(uRot, base + (still ? 0 : ((t - t0) / TURN) * Math.PI * 2));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const loop = (t: number) => { if (t - last > 32) { last = t; draw(t); } raf = requestAnimationFrame(loop); };
    const play = () => { cancelAnimationFrame(raf); if (!still && !document.hidden && seen) raf = requestAnimationFrame(loop); };

    draw(t0);
    canvas.classList.add('is-on');
    play();
    let rz = 0;
    addEventListener('resize', () => { clearTimeout(rz); rz = window.setTimeout(() => draw(performance.now()), 120); });
    document.addEventListener('visibilitychange', play);
    new IntersectionObserver((e) => { seen = e[0].isIntersecting; play(); }).observe(canvas);
    new MutationObserver(() => draw(performance.now())).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    new MutationObserver(() => draw(performance.now())).observe(canvas, { attributes: true, attributeFilter: ['data-layout'] });
  }
}
