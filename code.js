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
// ── Helpers ──
function rgbToHex(r, g, b) {
    const toHex = (c) => Math.round(c * 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
function rgbaToString(r, g, b, a) {
    return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a.toFixed(2)})`;
}
function extractFills(node) {
    if (!('fills' in node) || !Array.isArray(node.fills))
        return [];
    return node.fills.filter(f => f.visible !== false).map(fill => {
        const data = {
            type: fill.type,
            color: null,
            opacity: fill.opacity ?? 1,
            gradientStops: null,
            imageHash: null,
        };
        if (fill.type === 'SOLID') {
            data.color = rgbToHex(fill.color.r, fill.color.g, fill.color.b);
        }
        else if (fill.type === 'IMAGE') {
            data.imageHash = fill.imageHash ?? null;
        }
        else if (fill.type.includes('GRADIENT')) {
            data.gradientStops = fill.gradientStops?.map(s => ({
                color: rgbToHex(s.color.r, s.color.g, s.color.b),
                position: s.position,
                opacity: s.color.a,
            }));
        }
        return data;
    });
}
function extractStrokes(node) {
    if (!('strokes' in node) || !Array.isArray(node.strokes))
        return [];
    return node.strokes.filter(s => s.visible !== false).map(stroke => ({
        type: stroke.type,
        color: stroke.type === 'SOLID' ? rgbToHex(stroke.color.r, stroke.color.g, stroke.color.b) : null,
        weight: ('strokeWeight' in node && typeof node.strokeWeight === 'number') ? node.strokeWeight : 1,
    }));
}
function extractEffects(node) {
    if (!('effects' in node))
        return [];
    return node.effects.filter(e => e.visible !== false).map(effect => ({
        type: effect.type,
        color: 'color' in effect ? rgbaToString(effect.color.r, effect.color.g, effect.color.b, effect.color.a) : null,
        offset: 'offset' in effect ? { x: effect.offset.x, y: effect.offset.y } : null,
        radius: 'radius' in effect ? effect.radius : 0,
        spread: 'spread' in effect ? effect.spread : 0,
        visible: effect.visible,
    }));
}
function extractCornerRadius(node) {
    if (!('cornerRadius' in node))
        return 0;
    if (typeof node.cornerRadius === 'number')
        return node.cornerRadius;
    // Mixed radii
    if ('topLeftRadius' in node) {
        return [
            node.topLeftRadius ?? 0,
            node.topRightRadius ?? 0,
            node.bottomRightRadius ?? 0,
            node.bottomLeftRadius ?? 0,
        ];
    }
    return 0;
}
function extractLayout(node) {
    if (node.type !== 'FRAME' && node.type !== 'COMPONENT' && node.type !== 'INSTANCE')
        return null;
    const frame = node;
    if (frame.layoutMode === 'NONE')
        return null;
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
function extractTextStyles(node) {
    if (node.type !== 'TEXT')
        return {};
    const text = node;
    let fontFamily = null;
    let fontWeight = null;
    let fontSize = null;
    let lineHeight = null;
    let letterSpacing = null;
    let textAlign = null;
    let textCase = null;
    let textDecoration = null;
    let color = null;
    try {
        if (typeof text.fontName !== 'symbol') {
            fontFamily = text.fontName.family;
            fontWeight = text.fontName.style;
        }
        if (typeof text.fontSize !== 'symbol')
            fontSize = text.fontSize;
        if (typeof text.lineHeight !== 'symbol')
            lineHeight = text.lineHeight;
        if (typeof text.letterSpacing !== 'symbol')
            letterSpacing = text.letterSpacing;
        if (typeof text.textAlignHorizontal !== 'symbol')
            textAlign = text.textAlignHorizontal;
        if (typeof text.textCase !== 'symbol')
            textCase = text.textCase;
        if (typeof text.textDecoration !== 'symbol')
            textDecoration = text.textDecoration;
        // Get text color from fills
        if (Array.isArray(text.fills) && text.fills.length > 0) {
            const fill = text.fills[0];
            if (fill.type === 'SOLID') {
                color = rgbToHex(fill.color.r, fill.color.g, fill.color.b);
            }
        }
    }
    catch { }
    return { fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, textAlign, textCase, textDecoration, color };
}
// ── Main Extraction ──
async function extractNode(node, depth = 0, maxDepth = 10) {
    const textProps = extractTextStyles(node);
    const component = {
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
        text: node.type === 'TEXT' ? node.characters : null,
        imageHash: null,
        isComponent: node.type === 'COMPONENT' || node.type === 'COMPONENT_SET',
        componentName: node.type === 'COMPONENT' ? node.name : null,
        exportBytes: null,
    };
    // Check for image fills
    if ('fills' in node && Array.isArray(node.fills)) {
        const imgFill = node.fills.find(f => f.type === 'IMAGE');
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
function extractColorTokens() {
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
    }).filter(Boolean);
}
function extractTypographyTokens() {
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
function extractEffectTokens() {
    const effectStyles = figma.getLocalEffectStyles();
    return effectStyles.map(style => ({
        name: style.name,
        type: 'effect',
        value: style.effects.map(e => ({
            type: e.type,
            color: 'color' in e ? rgbaToString(e.color.r, e.color.g, e.color.b, e.color.a) : null,
            offset: 'offset' in e ? e.offset : null,
            radius: 'radius' in e ? e.radius : 0,
            spread: 'spread' in e ? e.spread : 0,
        })),
    }));
}
function extractSpacingTokens() {
    const seen = new Set();
    const tokens = [];
    function walk(node) {
        if (node.type === 'FRAME' || node.type === 'COMPONENT') {
            const frame = node;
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
            for (const child of node.children)
                walk(child);
        }
    }
    for (const child of figma.currentPage.children)
        walk(child);
    return tokens.sort((a, b) => a.value - b.value);
}
function extractRadiiTokens() {
    const radii = new Set();
    function walk(node) {
        if ('cornerRadius' in node && typeof node.cornerRadius === 'number' && node.cornerRadius > 0) {
            radii.add(node.cornerRadius);
        }
        if ('children' in node) {
            for (const child of node.children)
                walk(child);
        }
    }
    for (const child of figma.currentPage.children)
        walk(child);
    return [...radii].sort((a, b) => a - b).map(r => ({
        name: `radius-${r}`,
        type: 'borderRadius',
        value: r,
    }));
}
// ── Export Images ──
async function exportComponentImages(components) {
    const imageMap = new Map();
    for (const comp of components) {
        if (comp.imageHash || comp.isComponent) {
            const node = figma.getNodeById(comp.id);
            if (node) {
                try {
                    const bytes = await node.exportAsync({
                        format: 'PNG',
                        constraint: { type: 'SCALE', value: 2 },
                    });
                    imageMap.set(comp.id, Array.from(bytes));
                }
                catch { }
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
figma.ui.onmessage = async (msg) => {
    if (msg.type === 'extract') {
        figma.ui.postMessage({ type: 'status', message: 'Extracting design tokens...' });
        const colors = extractColorTokens();
        const typography = extractTypographyTokens();
        const effects = extractEffectTokens();
        const spacing = extractSpacingTokens();
        const radii = extractRadiiTokens();
        figma.ui.postMessage({ type: 'status', message: 'Scanning page structure...' });
        // Extract all top-level frames as page sections
        const pages = [];
        const allComponents = [];
        for (const page of figma.root.children) {
            const pageData = { name: page.name, frames: [] };
            for (const frame of page.children) {
                if (frame.type === 'FRAME' || frame.type === 'COMPONENT' || frame.type === 'SECTION') {
                    const extracted = await extractNode(frame);
                    pageData.frames.push(extracted);
                    if (extracted.isComponent)
                        allComponents.push(extracted);
                    // Collect nested components
                    function findComponents(node) {
                        if (node.isComponent)
                            allComponents.push(node);
                        node.children.forEach(findComponents);
                    }
                    extracted.children.forEach(findComponents);
                }
            }
            pages.push(pageData);
        }
        const designSystem = {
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
        const components = msg.componentIds;
        for (const nodeId of components) {
            const node = figma.getNodeById(nodeId);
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
                }
                catch (e) {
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
}
else {
    figma.showUI(__html__, { width: 520, height: 680, themeColors: true });
    figma.ui.postMessage({ type: 'init', command: 'generate-theme' });
}
