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

// 两个着色器一起提交。成功链接已保证两者都编译通过，失败时才同步取回各自的日志。
function linkProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  if (!program) throw new Error("无法创建 WebGL program");
  const shaders = [];
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("无法创建 WebGL shader");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return {program, shaders};
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    // 仍挂在 program 上的 shader 会保留到 program 释放，可以继续查询编译错误。
    for (const shader of shaders) gl.deleteShader?.(shader);
  }
}

function verifyProgram(gl, {program, shaders}) {
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  for (const shader of shaders) {
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "WebGL shader 编译失败");
  }
  throw new Error(gl.getProgramInfoLog(program) || "WebGL program 链接失败");
}

export function createProgram(gl, vertexSource, fragmentSource) {
  const pending = linkProgram(gl, vertexSource, fragmentSource);
  try {
    return verifyProgram(gl, pending);
  } catch (error) {
    gl.deleteProgram(pending.program);
    throw error;
  }
}

export async function createProgramAsync(gl, vertexSource, fragmentSource, checkpoint) {
  const extension = gl.getExtension?.("KHR_parallel_shader_compile");
  if (!extension) return createProgram(gl, vertexSource, fragmentSource);
  const pending = linkProgram(gl, vertexSource, fragmentSource);
  try {
    gl.flush();
    const deadline = performance.now() + 120_000;
    while (!gl.getProgramParameter(pending.program, extension.COMPLETION_STATUS_KHR)) {
      if (performance.now() >= deadline) throw new Error("等待着色器编译超时");
      await new Promise(resolve => setTimeout(resolve, 4));
      checkpoint();
    }
    return verifyProgram(gl, pending);
  } catch (error) {
    gl.deleteProgram(pending.program);
    throw error;
  }
}
