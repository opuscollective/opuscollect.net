/**
 * Makes the sign-in family's Earth from the NASA layers already in public/images/earth (see SOURCES.md):
 *   auth-{day,night}-{4096,2048}.webp, auth-cloud-{2048,1024}.webp   the latitudes the planet shows, in grey, sized to
 *                                                                    powers of two so the shader can repeat and filter them
 *   auth-cap-{2048,1024}.webp                                        the pole from straight above: surface, lights, clouds
 *   auth-{side,low}-{dark,light}.webp                                the opening frames, drawn by the very shader the page runs
 * The stills are what everyone sees first, and all that is seen without WebGL, with data saving or before the
 * textures arrive. Run it again after changing src/lib/auth-earth.ts:  node scripts/make-auth-earth.mjs [--stills]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { BAND, CAP, FRAG, SCENES, STILLS, VERT } from '../src/lib/auth-earth.ts';
const require = createRequire(import.meta.url);
const sharp = require('sharp');
const dir_ = new URL('../public/images/earth/', import.meta.url).pathname;

if (!process.argv.includes('--stills')) {
  const cut = async (src, out, sizes, quality) => {
    const { width, height } = await sharp(dir_ + src).metadata();
    const top = Math.round(((90 - BAND.north) / 180) * height), rows = Math.round(((BAND.north - BAND.south) / 180) * height);
    for (const [w, h] of sizes) await sharp(dir_ + src).extract({ left: 0, top, width, height: rows }).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).greyscale().webp({ quality, effort: 6 }).toFile(`${dir_}${out}-${w}.webp`);
  };
  // The north, seen from above: every pixel asks the flat map what stands at its own latitude and meridian.
  const cap = async () => {
    const N = 1024, half = N / 2, out = Buffer.alloc(N * 2 * N * 2);
    for (const [src, ox, oy] of [['earth-day-8192.webp', 0, 0], ['earth-night-4096.webp', N, 0], ['earth-clouds-4096.webp', 0, N]]) {
      const { width: w, height: h } = await sharp(dir_ + src).metadata(), rows = Math.ceil(h * 0.36);
      const { data } = await sharp(dir_ + src).extract({ left: 0, top: 0, width: w, height: rows }).greyscale().raw().toBuffer({ resolveWithObject: true });
      const at = (x, y) => data[Math.min(Math.max(y, 0), rows - 1) * w + ((x % w) + w) % w];
      // The cloud map itself is a smear of rays over its last degrees. There the sky opens instead, with an edge as uneven as weather.
      const sky = src.includes('clouds'), clear = (x, y) => { if (!sky) return 1; const a = Math.atan2(y, x), t = (Math.hypot(x, y) + 0.022 * Math.sin(3 * a + 1) + 0.014 * Math.sin(7 * a) - 0.11) / 0.17, c = Math.min(Math.max(t, 0), 1); return c * c * (3 - 2 * c); };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let sum = 0; const SS = 3;
        for (let b = 0; b < SS; b++) for (let a = 0; a < SS; a++) {
          const x = (i + (a + 0.5) / SS - half) / half, y = (j + (b + 0.5) / SS - half) / half, r = Math.hypot(x, y), lon = Math.atan2(y, x);
          const v = (r * (90 - CAP.edge) / 180) * h, u = (lon / (2 * Math.PI) + 0.5) * w;
          // Near the pole one pixel spans many of the map's: take them all, or they alias into rays again.
          const wide = Math.min(Math.max(w / (2 * Math.PI * Math.max(r, 0.004) * half * SS), 1), w / 6), n = Math.min(Math.ceil(wide / 2), 64), v0 = Math.floor(v - 0.5), fv = v - 0.5 - v0;
          let t = 0; for (let k = 0; k < n; k++) { const uu = u - 0.5 + ((k + 0.5) / n - 0.5) * wide, u0 = Math.floor(uu), fu = uu - u0; t += (at(u0, v0) * (1 - fu) + at(u0 + 1, v0) * fu) * (1 - fv) + (at(u0, v0 + 1) * (1 - fu) + at(u0 + 1, v0 + 1) * fu) * fv; }
          sum += t / n;
        }
        out[(oy + j) * N * 2 + ox + i] = Math.round((sum / 9) * clear((i + 0.5 - half) / half, (j + 0.5 - half) / half));
      }
    }
    for (const n of [2048, 1024]) await sharp(out, { raw: { width: N * 2, height: N * 2, channels: 1 } }).resize(n, n).webp({ quality: 56, effort: 6 }).toFile(`${dir_}auth-cap-${n}.webp`);
  };
  await Promise.all([cut('earth-day-8192.webp', 'auth-day', [[4096, 2048], [2048, 1024]], 60), cut('earth-night-4096.webp', 'auth-night', [[4096, 2048], [2048, 1024]], 58), cut('earth-clouds-4096.webp', 'auth-cloud', [[2048, 1024], [1024, 512]], 42), cap()]);
}

const { chromium } = require('playwright');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage();
const url = (f) => 'data:image/webp;base64,' + fs.readFileSync(dir_ + f).toString('base64');
for (const [comp, scene] of Object.entries(SCENES)) for (const theme of ['dark', 'light']) {
  const S = { w: STILLS[comp].width, box: STILLS[comp].box };
  const png = await page.evaluate(async ({ VERT, FRAG, scene, S, day, night, cloud, cap, light }) => {
    const { paint } = await (async () => {
      const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
      const imgs = [await load(day), await load(night), await load(cloud), await load(cap)];
      const c = document.createElement('canvas'); c.width = S.w; c.height = Math.round((S.w * S.box[3]) / S.box[2]);
      const gl = c.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      const an = gl.getExtension('EXT_texture_filter_anisotropic');
      imgs.forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); });
      const u = (n) => gl.getUniformLocation(p, n);
      gl.uniform1i(u('day'), 0); gl.uniform1i(u('night'), 1); gl.uniform1i(u('cloud'), 2); gl.uniform1i(u('cap'), 3); gl.uniform1f(u('light'), light); gl.uniform1f(u('drift'), 0); gl.uniform1f(u('fine'), 0);
      gl.uniform3f(u('pose'), ...scene.pose); gl.uniform3f(u('sun'), ...scene.sun); gl.uniform4f(u('look'), ...scene.look); gl.uniform1f(u('px'), S.box[2] / S.w);
      gl.uniform4f(u('box'), S.box[0], S.box[1], S.box[2] / 2, S.box[3] / 2);
      gl.viewport(0, 0, c.width, c.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return { paint: c.toDataURL('image/png') };
    })();
    return paint;
  }, { VERT, FRAG, scene, S, day: url('auth-day-4096.webp'), night: url('auth-night-4096.webp'), cloud: url('auth-cloud-2048.webp'), cap: url('auth-cap-2048.webp'), light: theme === 'light' ? 1 : 0 });
  await sharp(Buffer.from(png.split(',')[1], 'base64')).webp({ quality: 70, alphaQuality: 80, effort: 5 }).toFile(`${dir_}auth-${comp}-${theme}.webp`);
}
await b.close();
for (const f of fs.readdirSync(dir_).filter((x) => x.startsWith('auth-'))) console.log(f, Math.round(fs.statSync(dir_ + f).size / 1024) + ' KB');
