// 画布指针坐标 → 归一化 UV（与模板 pointer-coordinates 一致）
export function pointerToCanvasUV(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0 && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }
  return null;
}
