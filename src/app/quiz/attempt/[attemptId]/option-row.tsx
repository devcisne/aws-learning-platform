import { type JSX, type ReactNode, useId } from 'react';

type OptionRowState = 'correct' | 'wrong' | 'plain';

type OptionRowProps = {
    letter: string;
    // The option text, and nothing else: the tags are columns of their own.
    children: ReactNode;
    // The checkbox or radio of an option that can be chosen, given the id of the letter and text that name it. The
    // summary has none.
    control?: (nameId: string) => ReactNode;
    isYourAnswer: boolean;
    isCorrectAnswer: boolean;
};

// The row says what it is by its border as well as by its tags: solid and green for the correct option, dashed and
// red for a chosen one that was wrong. Not by colour alone.
const stateOf = ({ isYourAnswer, isCorrectAnswer }: Pick<OptionRowProps, 'isYourAnswer' | 'isCorrectAnswer'>) =>
    isCorrectAnswer ? 'correct' : isYourAnswer ? 'wrong' : 'plain';

const STATE_CLASSES: Record<OptionRowState, string> = {
    correct: 'border-solid border-positive bg-positive-bg',
    wrong: 'border-dashed border-negative bg-negative-bg',
    plain: 'border-line bg-panel',
};

// Only a row whose control is enabled shows that it can be chosen: a locked row (its fieldset is disabled) and the
// summary have no enabled control, so they get neither the pointer nor the hover. A chosen one has the ink border.
const CHOOSABLE_CLASSES =
    'has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:border-control has-[input:checked]:border-ink has-[input:checked]:bg-soft';

// Columns, left to right: control (if any), letter, text, tags. The text column takes the free width and wraps in
// itself, so the tags sit at the end of the row whatever the text length. Below `sm` the tags move to a second row
// under the text, whole.
const LAYOUT_CLASSES = {
    withControl: 'grid-cols-[auto_auto_minmax(0,1fr)] sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]',
    withoutControl: 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]',
} as const;

const TAGS_PLACEMENT = {
    withControl: 'col-start-3 sm:col-start-4 sm:row-start-1',
    withoutControl: 'col-start-2 sm:col-start-3 sm:row-start-1',
} as const;

type TagProps = { glyph: string; tone: string; children: string };

// A word with a symbol before it. The symbol is decoration: the word says it all, so a screen reader reads the word.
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
