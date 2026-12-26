import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LessonMarkdown } from './lesson-markdown';

const renderBody = (body: string) => render(<LessonMarkdown body={body} />);

describe('LessonMarkdown', () => {
    it('renders headings at the level they are written, under the lesson title h1', () => {
        renderBody('## Part\n\n### Detail\n\n#### Finer\n');

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Part');
        expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Detail');
        expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Finer');
        expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    });

    it('renders paragraphs, lists, emphasis and inline code as elements', () => {
        renderBody('Some **bold** text with `inline()` code.\n\n- one\n- two\n\n1. first\n2. second\n');

        expect(screen.getByText('bold').tagName).toBe('STRONG');
        expect(screen.getByText('inline()').tagName).toBe('CODE');
        const [bullets, numbered] = screen.getAllByRole('list');
        expect(bullets?.tagName).toBe('UL');
        expect(numbered?.tagName).toBe('OL');
        expect(within(bullets as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
    });

    it('renders a fenced code block as pre and code that can be scrolled by keyboard', () => {
        const { container } = renderBody('```bash\n# not a heading\naws s3 ls\n```\n');

        const block = container.querySelector('pre');
        expect(block).toHaveAttribute('tabindex', '0');
        expect(block?.querySelector('code')).toHaveTextContent('# not a heading');
        expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    });

    it('renders a table with its own scroll container', () => {
        const { container } = renderBody('| Name | Limit |\n| --- | --- |\n| Memory | 10240 MB |\n');

        const table = screen.getByRole('table');
        const headers = within(table).getAllByRole('columnheader');
        expect(headers.map((cell) => cell.textContent)).toEqual(['Name', 'Limit']);
        expect(within(table).getByRole('cell', { name: '10240 MB' })).toBeInTheDocument();
        expect(table.parentElement).toBe(container.querySelector('.lesson-table-scroll'));
    });

    it('names the scrolling table box and makes it reachable by keyboard', () => {
        renderBody('| Name | Limit |\n| --- | --- |\n| Memory | 10240 MB |\n');

        const box = screen.getByRole('region', { name: 'Table: Name, Limit' });
        expect(box).toHaveAttribute('tabindex', '0');
        expect(within(box).getByRole('table')).toBeInTheDocument();
    });

    // jsdom does no layout, so the cause of the clipped tables is pinned in the stylesheet: a table sized to its
    // max-content width (`w-max`) never wraps its cells, so it is as wide as its longest rows.
    describe('table styles', () => {
        const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
        const rule = (selector: string): string => {
            const start = css.indexOf(`\n${selector} {`);
            return start < 0 ? '' : css.slice(start, css.indexOf('}', start));
        };

        it('lets cell text wrap instead of sizing the table to its content', () => {
            const table = rule('.lesson-prose table');
            expect(table).toMatch(/w-full/);
            expect(table).not.toMatch(/w-max|max-content|nowrap/);
            expect(rule('.lesson-prose td')).not.toMatch(/nowrap|white-space/);
        });

        it('scrolls a table that is still too wide inside its own box, not the page', () => {
            const box = rule('.lesson-table-scroll');
            expect(box).toMatch(/overflow-x-auto/);
            expect(box).toMatch(/max-w-full/);
        });
    });

    it('renders a block quote', () => {
        const { container } = renderBody('> Remember this.\n');

        expect(container.querySelector('blockquote')).toHaveTextContent('Remember this.');
    });

    it('opens links to other sites in a new tab, like the AWS docs link, and keeps local links as they are', () => {
        renderBody('[docs](https://docs.aws.amazon.com/lambda) and [below](#part)\n');

        const other = screen.getByRole('link', { name: 'docs' });
        expect(other).toHaveAttribute('target', '_blank');
        expect(other).toHaveAttribute('rel', 'noopener noreferrer');
        const local = screen.getByRole('link', { name: 'below' });
        expect(local).not.toHaveAttribute('target');
    });

    it('does not render raw HTML', () => {
        const { container } = renderBody(
            'Text <script>alert(1)</script> and <b>bold</b>\n\n<img src="x" onerror="alert(1)">\n',
        );

        expect(container.querySelector('script')).toBeNull();
        expect(container.querySelector('b')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
    });

    it('does not turn a javascript: link into a link', () => {
        renderBody('[click](javascript:alert(1))\n');

        expect(screen.getByText('click').closest('a')?.getAttribute('href') ?? '').not.toMatch(/^javascript:/i);
    });
});
