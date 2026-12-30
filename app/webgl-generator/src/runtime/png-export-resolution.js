import {assertPngBudget} from "./png-export-size.js";

export function pngDrawingDimensions(canvas, renderer, sourceRect, size) {
  if (!renderer?.gl || !renderer.canvasSize) throw new Error("明确像素尺寸需要可用的地图渲染器。");
  const factor = Math.max(size.width / sourceRect.width, size.height / sourceRect.height);
  if (factor <= 1) return null;
  const width = Math.ceil(canvas.width * factor), height = Math.ceil(canvas.height * factor);
  const gl = renderer.gl;
  const gpuLimit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  assertPngBudget(width, height, gpuLimit);
  return {width, height};
}

export function preparePngDrawingResolution(canvas, renderer, sourceRect, size, {deferDraw = false} = {}) {
  const dimensions = pngDrawingDimensions(canvas, renderer, sourceRect, size);
  if (!dimensions) return null;
  const {width, height} = dimensions;
  const previous = {width: canvas.width, height: canvas.height, size: renderer.canvasSize};
  const restore = () => {
    canvas.width = previous.width; canvas.height = previous.height;
    renderer.canvasSize = previous.size;
    if (!deferDraw) renderer.markViewportBuffersDirty?.();
  };
  try {
    canvas.width = width; canvas.height = height;
    renderer.canvasSize = {...previous.size, width, height, pixelRatio: width / previous.size.cssWidth};
    if (!deferDraw) {
      renderer.markViewportBuffersDirty?.();
      renderer.draw({updateDynamicBuffers: true, updateOverlay: true});
    }
  } catch (error) { restore(); throw error; }
  return restore;
}
