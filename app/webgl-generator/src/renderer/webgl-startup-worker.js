// 让一次性的显卡初始化与地图模块加载并行，不持有正式画布或地图数据。
const gl = new OffscreenCanvas(1, 1).getContext("webgl2", {alpha: false, antialias: true, powerPreference: "high-performance"});
let slowReadback = false;
if (gl) {
  // 只拿到上下文时，首次绘制所需的驱动初始化可能还在排队。等离屏像素可读后再通知正式画布。
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const started = performance.now();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  slowReadback = performance.now() - started > 1000 / 60;
}
self.postMessage({ready: Boolean(gl && !gl.isContextLost()), slowReadback});
