// Coordinates are fractions of the uncropped print, measured from its top left.
// The masks follow the depicted water, cloud and distant air. Silhouettes stay still.
const vertex = `
attribute vec2 point;
varying vec2 screen;
void main(){screen=vec2(point.x*.5+.5,.5-point.y*.5);gl_Position=vec4(point,0.,1.);}
`;
const fragment = `
precision highp float;
varying vec2 screen;
uniform sampler2D plate;
uniform vec2 crop, origin;
uniform float place, t, energy, beat;
float band(float x,float a,float b,float feather) {
  return smoothstep(a,a+feather,x)*(1.-smoothstep(b-feather,b,x));
}
void main() {
  vec2 p=origin+screen*crop;
  vec2 shift=vec2(0.);
  float grainLight=0.;
  float breath=0.38+0.62*energy;
  if(place<.5) {
    float water=band(p.y,.625,.89,.045)*band(p.x,.43,.81,.09);
    shift.x=water*(sin(p.y*235.+t*.78)+.42*sin(p.y*408.-t*.48))*.00069*breath;
  } else if(place<1.5) {
    float edge=.85-.52*p.x;
    float surf=smoothstep(edge,edge+.12,p.y)*(1.-smoothstep(.57,.83,p.x));
    shift=surf*vec2(sin(125.*p.y+16.*p.x-t),cos(112.*p.x+76.*p.y-t*.65))*.00095*breath;
  } else if(place<2.5) {
    float cloud=band(p.y+.22*p.x,.315,.50,.07)*band(p.x,.19,.87,.11);
    float vapor=smoothstep(.53,.83,texture2D(plate,p).r);
    shift.x=cloud*vapor*sin(t*.22)*.00065;
    grainLight=cloud*vapor*sin(t*.21+.5)*.012*breath;
  } else {
    float air=band(p.x,.55,.98,.11)*band(p.y,.435,.57,.04);
    shift.y=air*sin(p.x*87.+t*.92)*.0006*breath;
  }
  vec3 ink=texture2D(plate,clamp(p+shift,0.,1.)).rgb;
  gl_FragColor=vec4(ink*(1.+grainLight+length(shift)*beat*.9),1.);
}
`;
export function mountPrintShader(canvas, img) {
  const gl = canvas.getContext('webgl', { alpha: false, depth: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  const shaders = [];
  let buffer, texture;
  const dispose = () => {
    if (texture) gl.deleteTexture(texture);
    if (buffer) gl.deleteBuffer(buffer);
    for (const shader of shaders) gl.deleteShader(shader);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  try {
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error('shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('program');
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, param, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    const loc = Object.fromEntries(['crop','origin','place','t','energy','beat'].map(k=>[k,gl.getUniformLocation(program,k)]));
    return {
      dispose,
      draw({ width, height, focal, place, time, energy, beat }) {
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        const ratio = (width / height) / (img.naturalWidth / img.naturalHeight);
        const cropWidth = Math.min(1, ratio);
        const cropHeight = Math.min(1, 1 / ratio);
        gl.uniform2f(loc.crop, cropWidth, cropHeight);
        gl.uniform2f(loc.origin, (1 - cropWidth) * focal, (1 - cropHeight) * 0.5);
        gl.uniform1f(loc.place, place);
        gl.uniform1f(loc.t, time);
        gl.uniform1f(loc.energy, energy);
        gl.uniform1f(loc.beat, beat);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
  } catch {
    dispose();
    return null;
  }
}
