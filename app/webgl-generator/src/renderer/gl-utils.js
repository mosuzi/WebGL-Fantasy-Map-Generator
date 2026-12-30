// 部分驱动在同一像素的多个采样点一起混合时会跨帧改变舍入结果。
// 两个互补掩码各处理一组采样点，保留边缘覆盖率和原有透明度。
export function drawStableBlend(gl, multisampled, draw) {
  if (!multisampled) return draw();
  gl.enable(gl.SAMPLE_COVERAGE);
  try {
    gl.sampleCoverage(0.5, false);
    draw();
    gl.sampleCoverage(0.5, true);
    draw();
  } finally {
    gl.sampleCoverage(1, false);
    gl.disable(gl.SAMPLE_COVERAGE);
  }
}

export function bindVertexBuffer(gl, locations) {
  const stride = 6 * Float32Array.BYTES_PER_ELEMENT;
  gl.enableVertexAttribArray(locations.position);
  gl.vertexAttribPointer(locations.position, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(locations.color);
  gl.vertexAttribPointer(locations.color, 4, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
}

export function createProgram(gl, vertexSource, fragmentSource) {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "WebGL program 链接失败");
  return program;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || "WebGL shader 编译失败");
  }
  return shader;
}
