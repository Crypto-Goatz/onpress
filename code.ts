/**
 * OnPress — Figma to WordPress Theme & Plugin Generator
 * by RocketOpp LLC / 0nORK
 *
 * Extracts complete design systems from Figma and generates:
 * 1. WordPress Themes (functions.php, style.css, templates, block patterns)
 * 2. WordPress Plugins (custom blocks, shortcodes, settings pages, widgets)
 *
 * First-ever Figma → WordPress Plugin converter.
 */

// ── Types ──

interface DesignToken {
  name: string;
  value: any;
  type: string;
}

interface ExtractedComponent {
  id: string;
  name: string;
  type: string;
  width: number;
  height: number;
  layout: LayoutData | null;
  styles: StyleData;
  children: ExtractedComponent[];
  text: string | null;
  imageHash: string | null;
  isComponent: boolean;
  componentName: string | null;
  exportBytes: number[] | null;
}

interface LayoutData {
  mode: string;
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
  itemSpacing: number;
  primaryAlign: string;
  counterAlign: string;
  wrap: string;
}

interface StyleData {
  fills: FillData[];
  strokes: StrokeData[];
  cornerRadius: number | number[];
  opacity: number;
  effects: EffectData[];
  fontSize: number | null;
  fontFamily: string | null;
  fontWeight: string | null;
  lineHeight: any;
  letterSpacing: any;
  textAlign: string | null;
  textCase: string | null;
  textDecoration: string | null;
  color: string | null;
}

interface FillData {
  type: string;
  color: string | null;
  opacity: number;
  gradientStops: any[] | null;
  imageHash: string | null;
}

interface StrokeData {
  type: string;
  color: string | null;
  weight: number;
}

interface EffectData {
  type: string;
  color: string | null;
  offset: { x: number; y: number } | null;
  radius: number;
  spread: number;
  visible: boolean;
}

interface DesignSystem {
  colors: DesignToken[];
  typography: DesignToken[];
  effects: DesignToken[];
  spacing: DesignToken[];
  radii: DesignToken[];
  components: ExtractedComponent[];
  pages: PageData[];
  metadata: {
    fileName: string;
    pageCount: number;
    componentCount: number;
    timestamp: string;
  };
}

interface PageData {
  name: string;
  frames: ExtractedComponent[];
}

// ── Helpers ──

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) => Math.round(c * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbaToString(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a.toFixed(2)})`;
}

function extractFills(node: SceneNode): FillData[] {
  if (!('fills' in node) || !Array.isArray(node.fills)) return [];
  return (node.fills as Paint[]).filter(f => f.visible !== false).map(fill => {
    const data: FillData = {
      type: fill.type,
      color: null,
      opacity: fill.opacity ?? 1,
      gradientStops: null,
      imageHash: null,
    };
    if (fill.type === 'SOLID') {
      data.color = rgbToHex(fill.color.r, fill.color.g, fill.color.b);
    } else if (fill.type === 'IMAGE') {
      data.imageHash = (fill as ImagePaint).imageHash ?? null;
    } else if (fill.type.includes('GRADIENT')) {
      data.gradientStops = (fill as GradientPaint).gradientStops?.map(s => ({
        color: rgbToHex(s.color.r, s.color.g, s.color.b),
        position: s.position,
        opacity: s.color.a,
      }));
    }
    return data;
  });
}

function extractStrokes(node: SceneNode): StrokeData[] {
  if (!('strokes' in node) || !Array.isArray(node.strokes)) return [];
  return (node.strokes as Paint[]).filter(s => s.visible !== false).map(stroke => ({
    type: stroke.type,
    color: stroke.type === 'SOLID' ? rgbToHex((stroke as SolidPaint).color.r, (stroke as SolidPaint).color.g, (stroke as SolidPaint).color.b) : null,
    weight: ('strokeWeight' in node && typeof node.strokeWeight === 'number') ? node.strokeWeight : 1,
  }));
}

function extractEffects(node: SceneNode): EffectData[] {
  if (!('effects' in node)) return [];
  return node.effects.filter(e => e.visible !== false).map(effect => ({
    type: effect.type,
    color: 'color' in effect ? rgbaToString((effect as any).color.r, (effect as any).color.g, (effect as any).color.b, (effect as any).color.a) : null,
    offset: 'offset' in effect ? { x: (effect as any).offset.x, y: (effect as any).offset.y } : null,
    radius: 'radius' in effect ? (effect as any).radius : 0,
    spread: 'spread' in effect ? (effect as any).spread : 0,
    visible: effect.visible,
  }));
}

function extractCornerRadius(node: SceneNode): number | number[] {
  if (!('cornerRadius' in node)) return 0;
  if (typeof node.cornerRadius === 'number') return node.cornerRadius;
  // Mixed radii
  if ('topLeftRadius' in node) {
    return [
      (node as any).topLeftRadius ?? 0,
      (node as any).topRightRadius ?? 0,
      (node as any).bottomRightRadius ?? 0,
      (node as any).bottomLeftRadius ?? 0,
    ];
  }
  return 0;
}

function extractLayout(node: SceneNode): LayoutData | null {
  if (node.type !== 'FRAME' && node.type !== 'COMPONENT' && node.type !== 'INSTANCE') return null;
  const frame = node as FrameNode;
  if (frame.layoutMode === 'NONE') return null;
  return {
    mode: frame.layoutMode,
    paddingTop: frame.paddingTop ?? 0,
    paddingRight: frame.paddingRight ?? 0,
    paddingBottom: frame.paddingBottom ?? 0,
    paddingLeft: frame.paddingLeft ?? 0,
    itemSpacing: frame.itemSpacing ?? 0,
    primaryAlign: frame.primaryAxisAlignItems ?? 'MIN',
    counterAlign: frame.counterAxisAlignItems ?? 'MIN',
    wrap: frame.layoutWrap ?? 'NO_WRAP',
  };
}

function extractTextStyles(node: SceneNode): Partial<StyleData> {
  if (node.type !== 'TEXT') return {};
  const text = node as TextNode;
  let fontFamily: string | null = null;
  let fontWeight: string | null = null;
  let fontSize: number | null = null;
  let lineHeight: any = null;
  let letterSpacing: any = null;
  let textAlign: string | null = null;
  let textCase: string | null = null;
  let textDecoration: string | null = null;
  let color: string | null = null;

  try {
    if (typeof text.fontName !== 'symbol') {
      fontFamily = text.fontName.family;
      fontWeight = text.fontName.style;
    }
    if (typeof text.fontSize !== 'symbol') fontSize = text.fontSize as number;
    if (typeof text.lineHeight !== 'symbol') lineHeight = text.lineHeight;
    if (typeof text.letterSpacing !== 'symbol') letterSpacing = text.letterSpacing;
    if (typeof text.textAlignHorizontal !== 'symbol') textAlign = text.textAlignHorizontal;
    if (typeof text.textCase !== 'symbol') textCase = text.textCase;
    if (typeof text.textDecoration !== 'symbol') textDecoration = text.textDecoration;

    // Get text color from fills
    if (Array.isArray(text.fills) && text.fills.length > 0) {
      const fill = text.fills[0] as SolidPaint;
      if (fill.type === 'SOLID') {
        color = rgbToHex(fill.color.r, fill.color.g, fill.color.b);
      }
    }
  } catch {}

  return { fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, textAlign, textCase, textDecoration, color };
}

// ── Main Extraction ──

async function extractNode(node: SceneNode, depth: number = 0, maxDepth: number = 10): Promise<ExtractedComponent> {
  const textProps = extractTextStyles(node);

  const component: ExtractedComponent = {
    id: node.id,
    name: node.name,
    type: node.type,
    width: node.width,
    height: node.height,
    layout: extractLayout(node),
    styles: {
      fills: extractFills(node),
      strokes: extractStrokes(node),
      cornerRadius: extractCornerRadius(node),
      opacity: ('opacity' in node) ? node.opacity : 1,
      effects: extractEffects(node),
      fontSize: textProps.fontSize ?? null,
      fontFamily: textProps.fontFamily ?? null,
      fontWeight: textProps.fontWeight ?? null,
      lineHeight: textProps.lineHeight ?? null,
      letterSpacing: textProps.letterSpacing ?? null,
      textAlign: textProps.textAlign ?? null,
      textCase: textProps.textCase ?? null,
      textDecoration: textProps.textDecoration ?? null,
      color: textProps.color ?? null,
    },
    children: [],
    text: node.type === 'TEXT' ? (node as TextNode).characters : null,
    imageHash: null,
    isComponent: node.type === 'COMPONENT' || node.type === 'COMPONENT_SET',
    componentName: node.type === 'COMPONENT' ? node.name : null,
    exportBytes: null,
  };

  // Check for image fills
  if ('fills' in node && Array.isArray(node.fills)) {
    const imgFill = (node.fills as Paint[]).find(f => f.type === 'IMAGE') as ImagePaint | undefined;
    if (imgFill?.imageHash) {
      component.imageHash = imgFill.imageHash;
    }
  }

  // Recurse children
  if ('children' in node && depth < maxDepth) {
    for (const child of node.children) {
      if (child.visible !== false) {
        component.children.push(await extractNode(child, depth + 1, maxDepth));
      }
    }
  }

  return component;
}

function extractColorTokens(): DesignToken[] {
  const paintStyles = figma.getLocalPaintStyles();
  return paintStyles.map(style => {
    const paint = style.paints[0];
    if (paint?.type === 'SOLID') {
      return {
        name: style.name,
        type: 'color',
        value: {
          hex: rgbToHex(paint.color.r, paint.color.g, paint.color.b),
          rgba: rgbaToString(paint.color.r, paint.color.g, paint.color.b, paint.opacity ?? 1),
        },
      };
    }
    return null;
  }).filter(Boolean) as DesignToken[];
}

function extractTypographyTokens(): DesignToken[] {
  const textStyles = figma.getLocalTextStyles();
  return textStyles.map(style => ({
    name: style.name,
    type: 'typography',
    value: {
      fontFamily: style.fontName.family,
      fontWeight: style.fontName.style,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing,
      textCase: style.textCase,
      textDecoration: style.textDecoration,
    },
  }));
}

function extractEffectTokens(): DesignToken[] {
  const effectStyles = figma.getLocalEffectStyles();
  return effectStyles.map(style => ({
    name: style.name,
    type: 'effect',
    value: style.effects.map(e => ({
      type: e.type,
      color: 'color' in e ? rgbaToString((e as any).color.r, (e as any).color.g, (e as any).color.b, (e as any).color.a) : null,
      offset: 'offset' in e ? (e as any).offset : null,
      radius: 'radius' in e ? (e as any).radius : 0,
      spread: 'spread' in e ? (e as any).spread : 0,
    })),
  }));
}

function extractSpacingTokens(): DesignToken[] {
  const seen = new Set<number>();
  const tokens: DesignToken[] = [];

  function walk(node: SceneNode) {
    if (node.type === 'FRAME' || node.type === 'COMPONENT') {
      const frame = node as FrameNode;
      if (frame.layoutMode !== 'NONE') {
        for (const val of [frame.paddingTop, frame.paddingRight, frame.paddingBottom, frame.paddingLeft, frame.itemSpacing]) {
          if (val > 0 && !seen.has(val)) {
            seen.add(val);
            tokens.push({ name: `spacing-${val}`, type: 'spacing', value: val });
          }
        }
      }
    }
    if ('children' in node) {
      for (const child of (node as FrameNode).children) walk(child);
    }
  }

  for (const child of figma.currentPage.children) walk(child);
  return tokens.sort((a, b) => a.value - b.value);
}

function extractRadiiTokens(): DesignToken[] {
  const radii = new Set<number>();

  function walk(node: SceneNode) {
    if ('cornerRadius' in node && typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
      radii.add(node.cornerRadius);
    }
    if ('children' in node) {
      for (const child of (node as FrameNode).children) walk(child);
    }
  }

  for (const child of figma.currentPage.children) walk(child);
  return [...radii].sort((a, b) => a - b).map(r => ({
    name: `radius-${r}`,
    type: 'borderRadius',
    value: r,
  }));
}

// ── Export Images ──

async function exportComponentImages(components: ExtractedComponent[]): Promise<Map<string, number[]>> {
  const imageMap = new Map<string, number[]>();

  for (const comp of components) {
    if (comp.imageHash || comp.isComponent) {
      const node = figma.getNodeById(comp.id) as SceneNode;
      if (node) {
        try {
          const bytes = await node.exportAsync({
            format: 'PNG',
            constraint: { type: 'SCALE', value: 2 },
          });
          imageMap.set(comp.id, Array.from(bytes));
        } catch {}
      }
    }

    // Recurse
    if (comp.children.length > 0) {
      const childImages = await exportComponentImages(comp.children);
      childImages.forEach((v, k) => imageMap.set(k, v));
    }
  }

  return imageMap;
}

// ── Command Handler ──

figma.ui.onmessage = async (msg: { type: string; [key: string]: any }) => {
  if (msg.type === 'extract') {
    figma.ui.postMessage({ type: 'status', message: 'Extracting design tokens...' });

    const colors = extractColorTokens();
    const typography = extractTypographyTokens();
    const effects = extractEffectTokens();
    const spacing = extractSpacingTokens();
    const radii = extractRadiiTokens();

    figma.ui.postMessage({ type: 'status', message: 'Scanning page structure...' });

    // Extract all top-level frames as page sections
    const pages: PageData[] = [];
    const allComponents: ExtractedComponent[] = [];

    for (const page of figma.root.children) {
      const pageData: PageData = { name: page.name, frames: [] };
      for (const frame of page.children) {
        if (frame.type === 'FRAME' || frame.type === 'COMPONENT' || frame.type === 'SECTION') {
          const extracted = await extractNode(frame);
          pageData.frames.push(extracted);
          if (extracted.isComponent) allComponents.push(extracted);

          // Collect nested components
          function findComponents(node: ExtractedComponent) {
            if (node.isComponent) allComponents.push(node);
            node.children.forEach(findComponents);
          }
          extracted.children.forEach(findComponents);
        }
      }
      pages.push(pageData);
    }

    const designSystem: DesignSystem = {
      colors,
      typography,
      effects,
      spacing,
      radii,
      components: allComponents,
      pages,
      metadata: {
        fileName: figma.root.name,
        pageCount: figma.root.children.length,
        componentCount: allComponents.length,
        timestamp: new Date().toISOString(),
      },
    };

    figma.ui.postMessage({ type: 'design-system', payload: designSystem });
  }

  if (msg.type === 'export-images') {
    figma.ui.postMessage({ type: 'status', message: 'Exporting images...' });
    const components = msg.componentIds as string[];

    for (const nodeId of components) {
      const node = figma.getNodeById(nodeId) as SceneNode;
      if (node) {
        try {
          const bytes = await node.exportAsync({
            format: 'PNG',
            constraint: { type: 'SCALE', value: 2 },
          });
          figma.ui.postMessage({
            type: 'image-exported',
            nodeId,
            data: Array.from(bytes),
            filename: `${node.name.replace(/[^a-zA-Z0-9-_]/g, '-').toLowerCase()}.png`,
          });
        } catch (e) {
          figma.ui.postMessage({ type: 'image-error', nodeId, error: String(e) });
        }
      }
    }

    figma.ui.postMessage({ type: 'images-complete' });
  }

  if (msg.type === 'cancel') {
    figma.closePlugin();
  }
};

// ── Menu Commands ──

if (figma.command === 'generate-theme' || figma.command === 'generate-plugin' || figma.command === 'extract-tokens' || figma.command === 'preview') {
  figma.showUI(__html__, { width: 520, height: 680, themeColors: true });
  figma.ui.postMessage({ type: 'init', command: figma.command });
} else {
  figma.showUI(__html__, { width: 520, height: 680, themeColors: true });
  figma.ui.postMessage({ type: 'init', command: 'generate-theme' });
}
