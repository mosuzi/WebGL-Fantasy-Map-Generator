// 让一次性的显卡初始化与地图模块加载并行，不持有正式画布或地图数据。
const gl = new OffscreenCanvas(1, 1).getContext("webgl2", {alpha: false, antialias: true, powerPreference: "high-performance"});
self.postMessage(Boolean(gl));
