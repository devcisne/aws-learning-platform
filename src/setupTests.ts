import '@testing-library/jest-dom'; // adds nice matchers, e.g. toBeInTheDocument()

// jsdom has the <dialog> element and its `open` attribute but not its methods. This is the least that lets a test open
// and close one: no top layer, no inert page behind it, no focus trap and no Escape key. Those need a real browser.
if (typeof HTMLDialogElement !== 'undefined') {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement): void {
        this.open = true;
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement): void {
        if (!this.open) return;
        this.open = false;
        this.dispatchEvent(new Event('close'));
    };
}
