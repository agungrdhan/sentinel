/**
 * FR-02 (AGU-6): turn raw design-system data into display rows so the user
 * can verify the read is correct. Pure formatting - no Figma API imports.
 */

export interface TokenRow {
  name: string;
  /** Display type, e.g. "COLOR", "Color style", "Text style". */
  type: string;
  value: string;
  /** Hex for the swatch, present only for solid colors. */
  color?: string;
}

export interface ComponentRow {
  name: string;
  key: string;
  /** "Size: sm, md · State: default, hover", or null when no variants. */
  variants: string | null;
}

interface RGBA {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export function rgbToHex(color: RGBA): string {
  const channel = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  const base = `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
  return color.a !== undefined && color.a < 1 ? `${base}${channel(color.a)}` : base;
}

const isRgba = (value: unknown): value is RGBA =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as RGBA).r === 'number' &&
  typeof (value as RGBA).g === 'number' &&
  typeof (value as RGBA).b === 'number';

/**
 * Render a variable's default-mode value for display. Aliases and shapes we
 * can't resolve degrade to a dash rather than a misleading value.
 */
export function formatVariableValue(
  resolvedType: string,
  value: unknown
): { value: string; color?: string } {
  switch (resolvedType) {
    case 'COLOR': {
      if (!isRgba(value)) return { value: '—' };
      const hex = rgbToHex(value);
      return { value: hex, color: hex };
    }
    case 'FLOAT':
      return typeof value === 'number' ? { value: String(value) } : { value: '—' };
    case 'STRING':
      return typeof value === 'string' ? { value } : { value: '—' };
    case 'BOOLEAN':
      return typeof value === 'boolean' ? { value: String(value) } : { value: '—' };
    default:
      return { value: '—' };
  }
}

/** AGU-41: pretty label for a variable's resolvedType - shared by the REST
 *  catalog path and the Plugin-API library path so both read identically,
 *  which is also what lets dedupeVariableTokens recognize a variable row. */
const VARIABLE_TYPE_LABEL: Record<string, string> = {
  COLOR: 'DS color variable',
  FLOAT: 'DS number variable',
  STRING: 'DS string variable',
  BOOLEAN: 'DS boolean variable'
};

export function variableTypeLabel(resolvedType: string): string {
  return VARIABLE_TYPE_LABEL[resolvedType] ?? 'DS variable';
}

const VARIABLE_TYPE_LABELS = new Set(Object.values(VARIABLE_TYPE_LABEL));
const isVariableRow = (row: TokenRow) => VARIABLE_TYPE_LABELS.has(row.type) || row.type === 'DS variable';

/**
 * AGU-41: the same variable can be readable both via the REST catalog
 * (Enterprise-only) and a library the user has enabled locally in this
 * file's Assets panel - collapse repeats by name, preferring whichever
 * copy actually resolved to a value. Non-variable rows (styles) pass
 * through untouched, even if a name happens to collide.
 */
export function dedupeVariableTokens(rows: TokenRow[]): TokenRow[] {
  const indexByName = new Map<string, number>();
  const result: TokenRow[] = [];
  for (const row of rows) {
    if (!isVariableRow(row)) {
      result.push(row);
      continue;
    }
    const existingIndex = indexByName.get(row.name);
    if (existingIndex === undefined) {
      indexByName.set(row.name, result.length);
      result.push(row);
    } else if (result[existingIndex].value === '—' && row.value !== '—') {
      result[existingIndex] = row;
    }
  }
  return result;
}

interface PaintLike {
  type: string;
  color?: RGBA;
}

export function paintStyleRow(style: { name: string; paints: readonly PaintLike[] }): TokenRow {
  const type = 'Color style';
  if (style.paints.length === 0) return { name: style.name, type, value: '—' };
  if (style.paints.length > 1) {
    return { name: style.name, type, value: `${style.paints.length} fills` };
  }
  const [paint] = style.paints;
  if (paint.type === 'SOLID' && paint.color) {
    const hex = rgbToHex(paint.color);
    return { name: style.name, type, value: hex, color: hex };
  }
  return { name: style.name, type, value: paint.type.startsWith('GRADIENT') ? 'Gradient' : paint.type };
}

export function textStyleRow(style: {
  name: string;
  fontName: { family: string; style: string };
  fontSize: number;
}): TokenRow {
  return {
    name: style.name,
    type: 'Text style',
    value: `${style.fontName.family} ${style.fontName.style} · ${style.fontSize}px`
  };
}

const EFFECT_LABEL: Record<string, string> = {
  DROP_SHADOW: 'Drop shadow',
  INNER_SHADOW: 'Inner shadow',
  LAYER_BLUR: 'Layer blur',
  BACKGROUND_BLUR: 'Background blur'
};

export function effectStyleRow(style: {
  name: string;
  effects: readonly { type: string }[];
}): TokenRow {
  const type = 'Effect style';
  if (style.effects.length === 0) return { name: style.name, type, value: '—' };
  if (style.effects.length > 1) {
    return { name: style.name, type, value: `${style.effects.length} effects` };
  }
  return { name: style.name, type, value: EFFECT_LABEL[style.effects[0].type] ?? style.effects[0].type };
}

export function buildComponentRow(component: {
  name: string;
  key: string;
  variantGroupProperties?: Record<string, { values: string[] }>;
}): ComponentRow {
  const groups = Object.entries(component.variantGroupProperties ?? {});
  return {
    name: component.name,
    key: component.key,
    variants:
      groups.length === 0
        ? null
        : groups.map(([group, { values }]) => `${group}: ${values.join(', ')}`).join(' · ')
  };
}
