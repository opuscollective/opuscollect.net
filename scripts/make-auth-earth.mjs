/**
 * Makes the sign-in family's Earth from the NASA layers already in public/images/earth (see SOURCES.md):
 *   auth-day-{4096,2048}.webp, auth-night-{4096,2048}.webp   the band of latitudes the horizon ever shows, in grey,
 *                                                            sized to powers of two so the shader can repeat and filter them
 *   auth-still{,-side}-{dark,light}{,-1280}.webp             the opening frames, drawn by the very shader the page runs
 * The stills are what everyone sees first, and all that is seen without WebGL, with data saving or before the
 * textures arrive. Run it again after changing src/lib/auth-earth.ts:  node scripts/make-auth-earth.mjs [--stills]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { BAND, FRAG, LOOK, STILLS, VERT } from '../src/lib/auth-earth.ts';
const require = createRequire(import.meta.url);
const sharp = require('sharp');
const dir = new URL('../public/images/earth/', import.meta.url).pathname;

if (!process.argv.includes('--stills')) {
  const cut = async (src, out, sizes, quality) => {
    const { width, height } = await sharp(dir + src).metadata();
    const top = Math.round(((90 - BAND.north) / 180) * height), rows = Math.round(((BAND.north - BAND.south) / 180) * height);
    for (const [w, h] of sizes) await sharp(dir + src).extract({ left: 0, top, width, height: rows }).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).greyscale().webp({ quality, effort: 6 }).toFile(`${dir}${out}-${w}.webp`);
  };
  await Promise.all([cut('earth-day-8192.webp', 'auth-day', [[4096, 2048], [2048, 1024]], 62), cut('earth-night-4096.webp', 'auth-night', [[4096, 1024], [2048, 512]], 60)]);
}

const { chromium } = require('playwright');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage();
const url = (f) => 'data:image/webp;base64,' + fs.readFileSync(dir + f).toString('base64');
for (const still of STILLS) for (const theme of ['dark', 'light']) {
  const png = await page.evaluate(async ({ VERT, FRAG, look, S, day, night, light, tilt, base }) => {
    const { paint } = await (async () => {
      const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
      const imgs = [await load(day), await load(night)];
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
      gl.uniform1i(u('day'), 0); gl.uniform1i(u('night'), 1); gl.uniform1f(u('light'), light); gl.uniform1f(u('tl'), tilt); gl.uniform1f(u('rot'), base);
      gl.uniform2f(u('sun'), look.sun[0], look.sun[1]); gl.uniform1f(u('px'), S.box[2] / S.w);
      gl.uniform4f(u('box'), S.box[0], S.box[1], S.box[2] / 2, S.box[3] / 2);
      gl.viewport(0, 0, c.width, c.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return { paint: c.toDataURL('image/png') };
    })();
    return paint;
  }, { VERT, FRAG, look: still, S: { w: still.width, box: still.box }, day: url('auth-day-4096.webp'), night: url('auth-night-4096.webp'), light: theme === 'light' ? 1 : 0, tilt: LOOK.tilt, base: still.turn });
  const buf = Buffer.from(png.split(',')[1], 'base64');
  await sharp(buf).webp({ quality: 74, alphaQuality: 90, effort: 6 }).toFile(`${dir}auth-still${still.name}-${theme}.webp`);
  if (still.small) await sharp(buf).resize(still.small).webp({ quality: 72, alphaQuality: 88, effort: 6 }).toFile(`${dir}auth-still${still.name}-${theme}-${still.small}.webp`);
}
await b.close();
for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('auth-'))) console.log(f, Math.round(fs.statSync(dir + f).size / 1024) + ' KB');
