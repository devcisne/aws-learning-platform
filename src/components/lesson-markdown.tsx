import type { JSX, ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

type LessonMarkdownProps = {
    body: string;
};

// The page shows the page title as h1 and the lesson title as h2, so a heading written as `##` is an h3. Validation
// refuses `#`, and h6 is as deep as HTML goes.
const headingBelowLesson = (Tag: 'h2' | 'h3' | 'h4' | 'h5' | 'h6') => {
    const Heading = ({ children }: { children?: ReactNode }): JSX.Element => <Tag>{children}</Tag>;
    return Heading;
};

const isOtherSite = (href: string | undefined): boolean => href !== undefined && /^(https?:)?\/\//i.test(href);

// Scrolling happens inside these two blocks, never on the page. They take the keyboard focus so that a person who
// cannot use a mouse can scroll them.
const COMPONENTS: Components = {
    h1: headingBelowLesson('h2'),
    h2: headingBelowLesson('h3'),
    h3: headingBelowLesson('h4'),
    h4: headingBelowLesson('h5'),
    h5: headingBelowLesson('h6'),
    h6: headingBelowLesson('h6'),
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
    table: ({ children }) => (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable block must be reachable by keyboard
        <div className="lesson-table-scroll" tabIndex={0}>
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
