/**
 * The Earth of the sign-in family as something to draw with: loads the four pictures, sets the shader up (src/lib/auth-earth.ts)
 * and draws one view of it when told to. Who turns it, and when, is the caller's: src/scripts/auth-globe.ts keeps it slowly
 * turning behind a form, src/scripts/world-stage.ts flies it from one place to another. Null where there is no WebGL.
 */
import { FRAG, VERT } from '@/lib/auth-earth';

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** `box` is the middle and half size of what the canvas shows, in radii from the planet's centre; `px` one pixel in radii. */
export interface View { box: [number, number, number, number]; px: number; pose: readonly number[]; sun: readonly number[]; look: readonly number[]; drift: number; light: boolean }

export async function planet(canvas: HTMLCanvasElement): Promise<((v: View) => void) | null> {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  const size = matchMedia('(min-width: 960px)').matches && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096 ? 4096 : 2048;
  const imgs = await Promise.all([load(`/images/earth/auth-day-${size}.webp`), load(`/images/earth/auth-night-${size}.webp`), load(`/images/earth/auth-cloud-${size / 2}.webp`), load(`/images/earth/auth-cap-${size / 2}.webp`)]);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  // The surface is seen almost edge-on near the horizon: without this it smears there.
  const fine = gl.getExtension('EXT_texture_filter_anisotropic');
  imgs.forEach((img, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  });
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uPose = U('pose'), uSun = U('sun'), uLook = U('look'), uDrift = U('drift'), uLight = U('light'), uPx = U('px'), uBox = U('box');
  gl.uniform1i(U('day'), 0); gl.uniform1i(U('night'), 1); gl.uniform1i(U('cloud'), 2); gl.uniform1i(U('cap'), 3); gl.uniform1f(U('fine'), 1);
  return (v) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4f(uBox, ...v.box); gl.uniform1f(uPx, v.px); gl.uniform1f(uLight, v.light ? 1 : 0);
    gl.uniform3f(uPose, v.pose[0]!, v.pose[1]!, v.pose[2]!); gl.uniform3f(uSun, v.sun[0]!, v.sun[1]!, v.sun[2]!);
    gl.uniform4f(uLook, v.look[0]!, v.look[1]!, v.look[2]!, v.look[3]!); gl.uniform1f(uDrift, v.drift);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}
