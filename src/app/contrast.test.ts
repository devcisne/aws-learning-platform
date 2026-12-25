// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The colors are read from globals.css, the only place they are written, so changing one there changes what this
// checks. WCAG 2.x: text needs 4.5:1, and the border of a control needs 3:1 against what it sits on.

const css = readFileSync(path.join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8');

const variablesIn = (block: string): Map<string, string> =>
    new Map(
        [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, value]) => [name ?? '', value ?? '']),
    );

const lightBlock = /:root\s*\{([^}]*)\}/.exec(css)?.[1];
const darkBlock = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)?.[1];

const SCHEMES = {
    light: variablesIn(lightBlock ?? ''),
    dark: variablesIn(darkBlock ?? ''),
};

const channel = (hex: string, start: number): number => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number =>
    0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

const contrast = (first: string, second: string): number => {
    const [lighter = 0, darker = 0] = [luminance(first), luminance(second)].toSorted((left, right) => right - left);
    return (lighter + 0.05) / (darker + 0.05);
};

// [foreground, background]: text that is really shown on that background.
const TEXT_PAIRS = [
    ['ink', 'bg'],
    ['ink', 'panel'],
    ['ink', 'soft'],
    ['ink', 'code'],
    // The label of the primary button: panel-colored text on an ink fill, and on the muted fill it has when hovered.
    ['panel', 'ink'],
    ['panel', 'muted'],
    ['muted', 'bg'],
    ['muted', 'panel'],
    ['muted', 'soft'],
    ['positive', 'bg'],
    ['positive', 'panel'],
    ['positive', 'positive-bg'],
    ['negative', 'bg'],
    ['negative', 'panel'],
    ['negative', 'negative-bg'],
    // Text on the tinted backgrounds of the right and wrong marks.
    ['ink', 'positive-bg'],
    ['muted', 'positive-bg'],
    ['ink', 'negative-bg'],
    ['muted', 'negative-bg'],
] as const;

// Borders of inputs and buttons, and the focus ring, which is drawn in `ink`.
const CONTROL_PAIRS = [
    ['control', 'bg'],
    ['control', 'panel'],
    // The border of a button on its hover fill.
    ['control', 'soft'],
    ['ink', 'bg'],
    ['ink', 'panel'],
] as const;

const TOKENS = [...new Set([...TEXT_PAIRS, ...CONTROL_PAIRS].flat())];

const colorOf = (scheme: keyof typeof SCHEMES, token: string): string => {
    const color = SCHEMES[scheme].get(token);
    if (!color) throw new Error(`globals.css has no #rrggbb value for --${token} in the ${scheme} scheme.`);
    return color;
};

describe.each(Object.keys(SCHEMES) as (keyof typeof SCHEMES)[])('contrast in the %s scheme', (scheme) => {
    it('defines every color the pairs use, itself and not by inheriting the other scheme', () => {
        expect(TOKENS.filter((token) => !SCHEMES[scheme].has(token))).toEqual([]);
    });

    it.each(TEXT_PAIRS)('text --%s on --%s reaches 4.5:1', (foreground, background) => {
        expect(contrast(colorOf(scheme, foreground), colorOf(scheme, background))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(CONTROL_PAIRS)('border --%s on --%s reaches 3:1', (border, background) => {
        expect(contrast(colorOf(scheme, border), colorOf(scheme, background))).toBeGreaterThanOrEqual(3);
    });
});
