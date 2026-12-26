import { place } from './fit';
import type { Voice } from './voice';

export type Blend = 'screen' | 'lighten';

const VERTEX = `
attribute vec2 corner;
uniform vec2 centre;
uniform vec2 halfSize;
varying vec2 uv;
void main() {
  uv = vec2(corner.x, -corner.y) * 0.5 + 0.5;
  gl_Position = vec4(centre + corner * halfSize, 0.0, 1.0);
}`;

// Stretch the clip's own black down to true black, so its frame disappears when blended.
// Colour is kept: most clips are black and white, but not all.
const FRAGMENT = `
precision mediump float;
uniform sampler2D film;
uniform float black;
uniform float brightness;
uniform float mono;
varying vec2 uv;
void main() {
  vec3 colour = texture2D(film, uv).rgb;
  colour = mix(colour, vec3(dot(colour, vec3(0.299, 0.587, 0.114))), mono);
  gl_FragColor = vec4(clamp((colour - black) / (1.0 - black), 0.0, 1.0) * brightness, 1.0);
}`;

/** The brightest a clip's black is taken to be. Above this it is a pale picture, not faded film. */
const PALEST_BLACK = 0.3;

/** The full-window canvas. Draws every live clip, letting them glow through each other. */
export class Screen {
  readonly canvas: HTMLCanvasElement;
  blend: Blend = 'screen';
  /** Whether to pull each clip's greyish black down to true black. */
  deepBlack = true;
  /** Whether to drain the colour from colour clips. */
  mono = false;
  private gl: WebGLRenderingContext;
  private uniforms!: Record<'centre' | 'halfSize' | 'black' | 'brightness' | 'mono', WebGLUniformLocation | null>;
  private textures = new WeakMap<HTMLVideoElement, WebGLTexture>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) throw new Error('This browser has no WebGL, which Retropolis needs to blend its films.');
    this.gl = gl;
    this.setUp();
    // Phones may take the graphics away from a page in the background.
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.setUp());
  }

  draw(voices: readonly Voice[], heard: number): void {
    const { gl, canvas } = this;
    const width = Math.round(canvas.clientWidth * devicePixelRatio);
    const height = Math.round(canvas.clientHeight * devicePixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.blend === 'lighten') {
      gl.blendEquation(this.max);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // a + b − ab
    }
    for (const voice of voices) {
      const video = voice.film?.video;
      const brightness = voice.brightness(heard);
      if (!voice.film?.ready || !video || brightness <= 0 || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) continue;
      const { measured, adjust } = voice.loaded.clip;
      const p = place({ width, height }, measured, adjust);
      this.useTexture(video);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.uniform2f(this.uniforms.centre, p.x, p.y);
      gl.uniform2f(this.uniforms.halfSize, p.halfWidth, p.halfHeight);
      gl.uniform1f(this.uniforms.black, this.deepBlack ? Math.min(measured.black, PALEST_BLACK) : 0);
      gl.uniform1f(this.uniforms.mono, this.mono ? 1 : 0);
      gl.uniform1f(this.uniforms.brightness, brightness);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  private max = 0;

  private setUp(): void {
    const { gl } = this;
    this.textures = new WeakMap();
    this.max = gl.getExtension('EXT_blend_minmax')?.MAX_EXT ?? gl.FUNC_ADD;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Couldn't set up the screen: ${gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);
    const at = (name: string) => gl.getUniformLocation(program, name);
    this.uniforms = { centre: at('centre'), halfSize: at('halfSize'), black: at('black'), brightness: at('brightness'), mono: at('mono') };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.enable(gl.BLEND);
  }

  private useTexture(video: HTMLVideoElement): void {
    const { gl } = this;
    const known = this.textures.get(video);
    if (known) return gl.bindTexture(gl.TEXTURE_2D, known);
    const texture = gl.createTexture();
    this.textures.set(video, texture);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
}
