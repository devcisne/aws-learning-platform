import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalTime } from './local-time';

// 10:04 UTC on 11 November 2026.
const AT = Date.UTC(2026, 10, 11, 10, 4, 30);

// What the visitor's browser would write in a time zone five hours behind UTC.
const BROWSER_TEXT = '11/11/2026, 5:04:30 AM';

beforeEach(() => {
    // React only accepts `act` in an environment that says it is a test. Testing Library does this for its own
    // `render`, and this file hydrates by itself.
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

describe('LocalTime', () => {
    it('is written by the server in UTC, labelled as such, whatever the time zone of the server', () => {
        vi.spyOn(Date.prototype, 'toLocaleString').mockReturnValue(BROWSER_TEXT);

        expect(renderToString(<LocalTime at={AT} />)).toContain('2026-11-11 10:04 UTC');
        expect(renderToString(<LocalTime at={AT} />)).toContain('dateTime="2026-11-11T10:04:30.000Z"');
    });

    it("becomes the visitor's own time after hydration, without a hydration warning", async () => {
        const serverHtml = renderToString(<LocalTime at={AT} />);
        const container = document.createElement('div');
        container.innerHTML = serverHtml;
        document.body.append(container);
        vi.spyOn(Date.prototype, 'toLocaleString').mockReturnValue(BROWSER_TEXT);
        const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        await act(async () => {
            hydrateRoot(container, <LocalTime at={AT} />);
            await Promise.resolve();
        });

        expect(reported).not.toHaveBeenCalled();
        expect(container.querySelector('time')?.textContent).toBe(BROWSER_TEXT);
    });
});
