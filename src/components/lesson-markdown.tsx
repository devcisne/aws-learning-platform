import type { JSX, ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

type LessonMarkdownProps = {
    body: string;
};

// The page shows the lesson title as h1, so headings keep the level they are written at. Validation refuses `#`; one
// that got through would still not be a second h1.
const SecondLevelHeading = ({ children }: { children?: ReactNode }): JSX.Element => <h2>{children}</h2>;

const isOtherSite = (href: string | undefined): boolean => href !== undefined && /^(https?:)?\/\//i.test(href);

type HastNode = { type: string; tagName?: string; value?: string; children?: HastNode[] };

const textOf = (node: HastNode): string =>
    node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join('');

// The accessible name of a scrolling table box: its column headings, so a screen reader says what is in the box.
const tableName = (table: HastNode | undefined): string => {
    const firstRow = table?.children
        ?.find((child) => child.tagName === 'thead')
        ?.children?.find((child) => child.tagName === 'tr');
    const headings = (firstRow?.children ?? [])
        .filter((cell) => cell.tagName === 'th')
        .map((cell) => textOf(cell).trim())
        .filter(Boolean);
    return headings.length > 0 ? `Table: ${headings.join(', ')}` : 'Table';
};

// Scrolling happens inside these two blocks, never on the page. They take the keyboard focus so that a person who
// cannot use a mouse can scroll them.
const COMPONENTS: Components = {
    h1: SecondLevelHeading,
    a: ({ href, children }) =>
        isOtherSite(href) ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        ) : (
            <a href={href}>{children}</a>
        ),
    pre: ({ children }) => (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable block must be reachable by keyboard
        <pre tabIndex={0}>{children}</pre>
    ),
    table: ({ node, children }) => (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable block must be reachable by keyboard
        <div className="lesson-table-scroll" tabIndex={0} role="region" aria-label={tableName(node)}>
            <table>{children}</table>
        </div>
    ),
};

// A lesson body written in Markdown (with GitHub tables, task lists and strikethrough). HTML in the text is not
// rendered: react-markdown shows it as text unless a plugin is added for it, and none is. The look is in globals.css
// under `.lesson-prose`, so a restyle changes one place.
export const LessonMarkdown = ({ body }: LessonMarkdownProps): JSX.Element => (
    <div className="lesson-prose">
        <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
            {body}
        </Markdown>
    </div>
);
