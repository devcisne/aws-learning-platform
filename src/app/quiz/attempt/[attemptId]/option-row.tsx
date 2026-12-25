import { type JSX, type ReactNode, useId } from 'react';

type OptionRowState = 'correct' | 'wrong' | 'plain';

type OptionRowProps = {
    letter: string;
    children: ReactNode;
    // Named by the letter and text through the id it is given; the summary has none.
    control?: (nameId: string) => ReactNode;
    isYourAnswer: boolean;
    isCorrectAnswer: boolean;
};

// The border says it as well as the tags (solid correct, dashed wrong), so it does not rely on color.
const stateOf = ({ isYourAnswer, isCorrectAnswer }: Pick<OptionRowProps, 'isYourAnswer' | 'isCorrectAnswer'>) =>
    isCorrectAnswer ? 'correct' : isYourAnswer ? 'wrong' : 'plain';

const STATE_CLASSES: Record<OptionRowState, string> = {
    correct: 'border-solid border-positive bg-positive-bg',
    wrong: 'border-dashed border-negative bg-negative-bg',
    plain: 'border-line bg-panel',
};

// Keyed on an enabled control, so a locked row and the summary get neither the pointer nor the hover.
const CHOOSABLE_CLASSES =
    'has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:border-control has-[input:checked]:border-ink has-[input:checked]:bg-soft';

// The text column wraps in itself, so the tags stay at the end of the row; below `sm` they take a row under the text,
// whole.
const LAYOUT_CLASSES = {
    withControl: 'grid-cols-[auto_auto_minmax(0,1fr)] sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]',
    withoutControl: 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]',
} as const;

const TAGS_PLACEMENT = {
    withControl: 'col-start-3 sm:col-start-4 sm:row-start-1',
    withoutControl: 'col-start-2 sm:col-start-3 sm:row-start-1',
} as const;

type TagProps = { glyph: string; tone: string; children: string };

// The symbol is decoration; the word says it all.
const Tag = ({ glyph, tone, children }: TagProps): JSX.Element => (
    <span className={`text-sm leading-7 font-medium whitespace-nowrap ${tone}`}>
        <span aria-hidden="true">{glyph} </span>
        {children}
    </span>
);

export const OptionRow = ({
    letter,
    children,
    control,
    isYourAnswer,
    isCorrectAnswer,
}: OptionRowProps): JSX.Element => {
    const nameId = useId();
    const layout = control ? 'withControl' : 'withoutControl';
    const state = stateOf({ isYourAnswer, isCorrectAnswer });
    const rowClasses = `grid items-start gap-x-3.5 gap-y-1.5 px-4 py-3.5 text-[1.0625rem] ${LAYOUT_CLASSES[layout]}`;

    // `contents` keeps letter and text as columns of the row while giving the control one element to be named by.
    const content = (
        <>
            {control?.(nameId)}
            <span id={nameId} className="contents">
                <span className="font-mono leading-7 text-muted">{letter}.</span>{' '}
                <span className="min-w-0 leading-7 break-words">{children}</span>
            </span>
            {isYourAnswer || isCorrectAnswer ? (
                <span className={`flex flex-wrap gap-x-3 ${TAGS_PLACEMENT[layout]}`}>
                    {isYourAnswer ? (
                        <Tag glyph={isCorrectAnswer ? '●' : '✕'} tone={isCorrectAnswer ? 'text-ink' : 'text-negative'}>
                            Your answer
                        </Tag>
                    ) : null}
                    {isCorrectAnswer ? (
                        <Tag glyph="✓" tone="text-positive">
                            Correct answer
                        </Tag>
                    ) : null}
                </span>
            ) : null}
        </>
    );

    // With a control the row itself is the label, padding and gaps included, so a click anywhere in it chooses the
    // option once. The tags are inside it, but the control is named by `nameId` only, so they are not in its name.
    return (
        <li
            className={`rounded-xl border ${STATE_CLASSES[state]} ${state === 'plain' ? CHOOSABLE_CLASSES : ''}`.trim()}
        >
            {control ? (
                <label className={`${rowClasses} cursor-[inherit]`}>{content}</label>
            ) : (
                <div className={rowClasses}>{content}</div>
            )}
        </li>
    );
};
