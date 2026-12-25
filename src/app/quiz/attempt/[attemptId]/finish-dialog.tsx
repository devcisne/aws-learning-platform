import { useEffect, useRef, type JSX, type ReactNode } from 'react';

type FinishDialogProps = {
    // Controlled by the screen, which closes it itself when the time runs out.
    open: boolean;
    title: string;
    finishLabel: string;
    // Escape, the "Keep going" button, and anything else that closes the dialog without finishing.
    onKeepGoing: () => void;
    onFinish: () => void;
    // What finishing now would leave behind, in words.
    children: ReactNode;
};

// The confirmation before ending an attempt on purpose, in a native <dialog>: the browser makes the rest of the page
// inert, traps focus and closes it on Escape. It stays mounted so that opening it is only `showModal()`.
export const FinishDialog = ({
    open,
    title,
    finishLabel,
    onKeepGoing,
    onFinish,
    children,
}: FinishDialogProps): JSX.Element => {
    const dialog = useRef<HTMLDialogElement>(null);
    const keepGoing = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        if (open && !element.open) {
            element.showModal();
            // The safe choice has focus, so an Enter pressed in a hurry does not end the attempt.
            keepGoing.current?.focus();
        } else if (!open && element.open) {
            element.close();
        }
    }, [open]);

    return (
        <dialog
            ref={dialog}
            aria-labelledby="finish-dialog-title"
            onClose={onKeepGoing}
            className="m-auto w-[min(28rem,calc(100%-3rem))] rounded-2xl border border-line bg-panel p-6 text-ink backdrop:bg-ink/40"
        >
            <h2 id="finish-dialog-title" className="text-2xl font-medium">
                {title}
            </h2>
            <div className="mt-3 space-y-2">{children}</div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button ref={keepGoing} type="button" onClick={onKeepGoing} className="btn-primary">
                    Keep going
                </button>
                <button type="button" onClick={onFinish} className="btn-secondary">
                    {finishLabel}
                </button>
            </div>
        </dialog>
    );
};
