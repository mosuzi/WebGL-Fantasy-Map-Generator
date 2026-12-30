export function resizeCanvasToDisplaySize(canvas, overlay = null, stage = null) {
  const target = stage || canvas.parentElement || canvas;
  const rect = target.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.round(rect.width || target.clientWidth || canvas.clientWidth || 1));
  const cssHeight = Math.max(1, Math.round(rect.height || target.clientHeight || canvas.clientHeight || 1));
  const pixelRatio = Math.min(canvas.ownerDocument?.defaultView?.devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.round(cssWidth * pixelRatio));
  const height = Math.max(1, Math.round(cssHeight * pixelRatio));
  const overlayChanged = Boolean(overlay) && (
    overlay.style.width !== `${cssWidth}px`
    || overlay.style.height !== `${cssHeight}px`
    || overlay.style.right !== "auto"
    || overlay.style.bottom !== "auto"
  );
  const changed = canvas.style.width !== `${cssWidth}px`
    || canvas.style.height !== `${cssHeight}px`
    || canvas.width !== width
    || canvas.height !== height
    || overlayChanged;

  if (canvas.style.width !== `${cssWidth}px`) canvas.style.width = `${cssWidth}px`;
  if (canvas.style.height !== `${cssHeight}px`) canvas.style.height = `${cssHeight}px`;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  if (overlay) {
    overlay.style.left = "0";
    overlay.style.top = "0";
    overlay.style.right = "auto";
    overlay.style.bottom = "auto";
    overlay.style.width = `${cssWidth}px`;
    overlay.style.height = `${cssHeight}px`;
  }

  return {changed, size: {cssWidth, cssHeight, width, height, pixelRatio}};
}

// 仅在显式定位时读取浮窗。以遮挡边缘为候选，找出可显示目标的最大连续矩形。
export function visibleLocateArea(canvas) {
  const full = {offsetX: 0, offsetY: 0, width: 1, height: 1};
  const panels = canvas?.ownerDocument?.querySelectorAll?.(".floating-panel:not(.hidden), .map-toolbar-surface");
  if (!panels?.length) return full;
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0)) return full;
  const boxes = [];
  for (const panel of panels) {
    const box = panel.getBoundingClientRect();
    const left = Math.max(0, box.left - rect.left);
    const right = Math.min(rect.width, box.right - rect.left);
    const top = Math.max(0, box.top - rect.top);
    const bottom = Math.min(rect.height, box.bottom - rect.top);
    if (top < bottom && left < right) boxes.push({left, right, top, bottom});
  }
  // 只剩角落工具条时保持原镜头，不让工具条折叠改变全图定位。
  if (!boxes.some(b => b.bottom > rect.height * 0.15 && b.top < rect.height * 0.85)) return full;
  boxes.sort((a, b) => a.top - b.top);
  let best = full;
  let area = 0;
  const rights = new Set([rect.width, ...boxes.map(b => b.left)]);
  for (const left of new Set([0, ...boxes.map(b => b.right)])) {
    for (const right of rights) {
      const width = right - left;
      if (width < 48 || width * rect.height <= area) continue;
      let top = 0;
      for (let i = 0; i <= boxes.length; i++) {
        const b = boxes[i];
        if (b && (b.right <= left || b.left >= right)) continue;
        const bottom = b ? b.top : rect.height;
        const height = bottom - top;
        if (height >= 48 && width * height > area) {
          area = width * height;
          best = {
            offsetX: (left + right) / rect.width - 1, offsetY: 1 - (top + bottom) / rect.height,
            width: width / rect.width, height: height / rect.height
          };
        }
        if (b) top = Math.max(top, b.bottom);
      }
    }
  }
  return best;
}
