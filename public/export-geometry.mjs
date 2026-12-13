/**
 * Computes a centered `object-fit: cover` source crop rectangle for drawing a
 * source frame into a target box without stretching.
 */
export function coverCrop(sourceWidth, sourceHeight, box) {
  if (!(sourceWidth > 0 && sourceHeight > 0 && box?.w > 0 && box?.h > 0)) {
    return { sourceX: 0, sourceY: 0, sourceW: 0, sourceH: 0 };
  }
  const scaleToCover = Math.max(box.w / sourceWidth, box.h / sourceHeight);
  const sourceW = box.w / scaleToCover;
  const sourceH = box.h / scaleToCover;
  const sourceX = (sourceWidth - sourceW) / 2;
  const sourceY = (sourceHeight - sourceH) / 2;
  return { sourceX, sourceY, sourceW, sourceH };
}
