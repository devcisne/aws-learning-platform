const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]|$)/;
const SETEXT_LEVEL_1_UNDERLINE = /^ {0,3}=+[ \t]*$/;

// The level of every heading in a lesson body, in order. A `#` line inside a fenced code block is code, not a heading.
// Only the two forms authors write are read: `#` lines and a text line underlined with `===`.
export const headingLevelsOf = (body: string): number[] => {
    const levels: number[] = [];
    let openFence: string | null = null;
    let previousLineIsText = false;

    for (const line of body.split(/\r?\n/)) {
        const fence = FENCE.exec(line)?.[1];
        if (openFence !== null) {
            // A fence closes with the same character, at least as long as the one that opened it.
            if (fence && fence[0] === openFence[0] && fence.length >= openFence.length) openFence = null;
            previousLineIsText = false;
            continue;
        }
        if (fence) {
            openFence = fence;
            previousLineIsText = false;
            continue;
        }

        const atx = ATX_HEADING.exec(line)?.[1];
        if (atx) {
            levels.push(atx.length);
            previousLineIsText = false;
        } else if (previousLineIsText && SETEXT_LEVEL_1_UNDERLINE.test(line)) {
            levels.push(1);
            previousLineIsText = false;
        } else {
            previousLineIsText = line.trim() !== '';
        }
    }
    return levels;
};

// The page shows the lesson title as an h2 under the page's h1, so a body starts at level 2 and goes down one level at a
// time. Returns what is wrong, or null.
export const headingProblemOf = (body: string): string | null => {
    let previous = 1;
    for (const level of headingLevelsOf(body)) {
        if (level === 1) return 'a level-1 heading repeats the title the page already shows; start at ##';
        if (level > previous + 1) return `a level-${level} heading follows level ${previous}; do not skip a level`;
        previous = level;
    }
    return null;
};
