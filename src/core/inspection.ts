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
      // AGU-49: alpha reads as "#RRGGBB | 50%" - trailing hex bytes are
      // cryptic. The swatch keeps the 8-digit form so it renders the
      // transparency.
      const base = rgbToHex({ r: value.r, g: value.g, b: value.b });
      if (value.a !== undefined && value.a < 1) {
        return { value: `${base} | ${Math.round(value.a * 100)}%`, color: rgbToHex(value) };
      }
      return { value: base, color: base };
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

export type NamePathRow<T> =
  | { kind: 'group'; label: string; depth: number }
  | { kind: 'leaf'; item: T; leafName: string; depth: number };

interface NameTreeNode<T> {
  /** Ordered entries: a leaf item, or a nested group keyed by its label. */
  entries: ({ kind: 'leaf'; item: T; leafName: string } | { kind: 'group'; label: string; node: NameTreeNode<T> })[];
  groupByLabel: Map<string, NameTreeNode<T>>;
}

/**
 * AGU-44: DS names like "Mobile/Label/L" have every "/"-delimited segment
 * as a level of hierarchy, not just the first - a single-level split still
 * leaves a residual slash ("Label/L"). Recurse on every segment so no leaf
 * ever keeps a "/", and flatten the resulting tree (depth-first) into rows
 * the UI can render as a flat, indented list. A name with no slash is a
 * plain depth-0 leaf with no group wrapper; same-path items merge into one
 * section at every level, even when they arrive interleaved with others.
 */
export function groupByNamePath<T extends { name: string }>(items: T[]): NamePathRow<T>[] {
  const root: NameTreeNode<T> = { entries: [], groupByLabel: new Map() };

  const insert = (node: NameTreeNode<T>, segments: string[], item: T) => {
    const [head, ...rest] = segments;
    if (rest.length === 0) {
      node.entries.push({ kind: 'leaf', item, leafName: head });
      return;
    }
    let child = node.groupByLabel.get(head);
    if (!child) {
      child = { entries: [], groupByLabel: new Map() };
      node.groupByLabel.set(head, child);
      node.entries.push({ kind: 'group', label: head, node: child });
    }
    insert(child, rest, item);
  };

  for (const item of items) insert(root, item.name.split('/'), item);

  const rows: NamePathRow<T>[] = [];
  const flatten = (node: NameTreeNode<T>, depth: number) => {
    for (const entry of node.entries) {
      if (entry.kind === 'leaf') {
        rows.push({ kind: 'leaf', item: entry.item, leafName: entry.leafName, depth });
      } else {
        rows.push({ kind: 'group', label: entry.label, depth });
        flatten(entry.node, depth + 1);
      }
    }
  };
  flatten(root, 0);

  return rows;
}

export interface PaintLike {
  type: string;
  color?: RGBA;
  /** SOLID paint opacity - the Plugin API keeps it separate from color. */
  opacity?: number;
  gradientStops?: readonly { color: RGBA; position: number }[];
}

/** Fixed-direction CSS approximations - plenty for a 22px swatch chip. */
const GRADIENT_CSS: Record<string, (stops: string) => string> = {
  GRADIENT_LINEAR: (stops) => `linear-gradient(135deg, ${stops})`,
  GRADIENT_RADIAL: (stops) => `radial-gradient(circle, ${stops})`,
  GRADIENT_ANGULAR: (stops) => `conic-gradient(${stops})`,
  GRADIENT_DIAMOND: (stops) => `radial-gradient(circle, ${stops})`
};

/**
 * AGU-50: value + swatch for a style's paints, shared by local paint styles
 * and enriched catalog fills. Gradients get a real CSS gradient in the
 * swatch and their stop colors as text; solids follow the AGU-49
 * "hex | percent" opacity format.
 */
export function paintsValue(paints: readonly PaintLike[]): { value: string; color?: string } {
  if (paints.length === 0) return { value: '—' };
  if (paints.length > 1) return { value: `${paints.length} fills` };
  const [paint] = paints;
  if (paint.type === 'SOLID' && paint.color) {
    const base = rgbToHex({ r: paint.color.r, g: paint.color.g, b: paint.color.b });
    if (paint.opacity !== undefined && paint.opacity < 1) {
      return {
        value: `${base} | ${Math.round(paint.opacity * 100)}%`,
        color: rgbToHex({ ...paint.color, a: paint.opacity })
      };
    }
    return { value: base, color: base };
  }
  const toCss = GRADIENT_CSS[paint.type];
  if (toCss && paint.gradientStops && paint.gradientStops.length > 0) {
    const stops = paint.gradientStops;
    const css = toCss(stops.map((s) => `${rgbToHex(s.color)} ${Math.round(s.position * 100)}%`).join(', '));
    const value =
      stops.length > 3
        ? `Gradient · ${stops.length} stops`
        : stops.map((s) => rgbToHex({ r: s.color.r, g: s.color.g, b: s.color.b })).join(' → ');
    return { value, color: css };
  }
  return { value: paint.type.startsWith('GRADIENT') ? 'Gradient' : paint.type };
}

export function paintStyleRow(style: { name: string; paints: readonly PaintLike[] }): TokenRow {
  return { name: style.name, type: 'Color style', ...paintsValue(style.paints) };
}

/** Figma's LineHeight shape: AUTO carries no value. */
export type LineHeightLike = { unit: 'PIXELS' | 'PERCENT'; value: number } | { unit: 'AUTO' };

/**
 * AGU-45: "48/100" - the size/line-height notation designers use, instead of
 * an opaque style-key fragment. Rounds off floating-point noise from the
 * Figma API (e.g. 19.200000000000003).
 */
export function formatTypography(fontSize: number, lineHeight: LineHeightLike): string {
  const round = (value: number) => Math.round(value * 100) / 100;
  const size = round(fontSize);
  if (lineHeight.unit === 'AUTO') return `${size}/Auto`;
  const height = round(lineHeight.value);
  return lineHeight.unit === 'PERCENT' ? `${size}/${height}%` : `${size}/${height}`;
}

/**
 * AGU-47: value column for a REST-catalog style row - each type shows what
 * actually helps a designer verify the read. TEXT gets the imported
 * typography (AGU-45), GRID the owner-written style description, EFFECT
 * nothing (a key fragment helps nobody), FILL its imported paints (solid
 * hex or gradient swatch, AGU-50) with the short key as unimported fallback.
 */
export function catalogStyleValue(style: {
  key: string;
  styleType: string;
  fontSize?: number;
  lineHeight?: LineHeightLike;
  description?: string;
  paints?: readonly PaintLike[];
}): { value: string; color?: string } {
  switch (style.styleType) {
    case 'TEXT':
      return {
        value:
          style.fontSize !== undefined && style.lineHeight
            ? formatTypography(style.fontSize, style.lineHeight)
            : '—'
      };
    case 'GRID':
      return { value: style.description ?? '—' };
    case 'EFFECT':
      return { value: '—' };
    default:
      return style.paints ? paintsValue(style.paints) : { value: style.key.slice(0, 8) };
  }
}

export function textStyleRow(style: {
  name: string;
  fontName: { family: string; style: string };
  fontSize: number;
  lineHeight: LineHeightLike;
}): TokenRow {
  return {
    name: style.name,
    type: 'Text style',
    value: `${style.fontName.family} ${style.fontName.style} · ${formatTypography(style.fontSize, style.lineHeight)}`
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
