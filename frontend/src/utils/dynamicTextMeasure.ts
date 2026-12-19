export interface MeasuredCell {
  rectLeft: number;
  offsetLeft: number;
}

export interface MeasureContainerMetrics {
  rectLeft: number;
  rectWidth: number;
  offsetWidth: number;
}

export interface MeasuredToken {
  char: string;
  x: number;
  digit: boolean;
  slot: number;
}

const isDigit = (char: string) => char >= '0' && char <= '9';
const isBlank = (char: string) => char.trim() === '';

/**
 * Computes exact local-pixel token x coordinates from DOM measurement cells.
 * - Uses floating-point getBoundingClientRect() normalized by horizontal CSS scale
 *   so narrow pairs (e.g. "fi", "ffi") keep sub-pixel precision without integer jitter.
 * - Falls back to integer offsetLeft/offsetWidth only when rectWidth === 0 and offsetWidth > 0.
 * - Returns an empty layout when hidden (both rectWidth and offsetWidth are 0).
 */
export function computeMeasuredTokens(
  chars: readonly string[],
  cells: readonly MeasuredCell[],
  container: MeasureContainerMetrics,
): { tokens: MeasuredToken[]; width: number } {
  const hasRect = container.rectWidth > 0;
  const hasOffset = container.offsetWidth > 0;

  if (!hasRect && !hasOffset) {
    return { tokens: [], width: 0 };
  }

  const rawScale = hasRect && hasOffset ? container.rectWidth / container.offsetWidth : 1;
  // Integer rounding of offsetWidth can differ from fractional rectWidth by at most 0.5px.
  const isScaled =
    hasRect &&
    hasOffset &&
    Math.abs(container.rectWidth - container.offsetWidth) > 0.51 &&
    rawScale > 0.01;
  const safeScale = isScaled ? rawScale : 1;
  const width = hasRect ? container.rectWidth / safeScale : container.offsetWidth;

  const tokens: MeasuredToken[] = [];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    const cell = cells[i];
    if (!cell || isBlank(char)) {
      continue;
    }
    const x = hasRect
      ? (cell.rectLeft - container.rectLeft) / safeScale
      : cell.offsetLeft;
    tokens.push({ char, x, digit: isDigit(char), slot: 0 });
  }

  let slot = 0;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (tokens[i].digit) {
      tokens[i].slot = slot++;
    }
  }

  return { tokens, width };
}
