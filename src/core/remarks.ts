/**
 * AGU-53: redline "remarks" geometry - pure math for the guide lines the
 * plugin draws next to an evaluated frame (label left of the frame, an
 * arrowed line to the flagged layer). The Figma-API drawing lives in
 * main.ts; this module only decides where things go.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RemarkLayout {
  /** Left edge of the (right-aligned) label block. */
  labelX: number;
  labelY: number;
  /** The guide line runs horizontally from (lineX, lineY) rightwards. */
  lineX: number;
  lineY: number;
  lineLength: number;
}

/** Gap between the label block and the start of the guide line. */
const LABEL_LINE_GAP = 8;
/** Lines never collapse below this, even for nodes at the frame edge. */
const MIN_LINE_LENGTH = 16;
/** The label baseline rides slightly above the line. */
const LABEL_LIFT = 18;

export function remarkLayout(frame: Box, node: Box, labelWidth: number, gap: number): RemarkLayout {
  const lineY = node.y + node.height / 2;
  const labelX = frame.x - gap - labelWidth;
  const lineX = labelX + labelWidth + LABEL_LINE_GAP;
  return {
    labelX,
    labelY: lineY - LABEL_LIFT,
    lineX,
    lineY,
    lineLength: Math.max(node.x - lineX, MIN_LINE_LENGTH)
  };
}
