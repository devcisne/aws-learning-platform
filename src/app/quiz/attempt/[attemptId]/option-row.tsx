import { type JSX, type ReactNode, useId } from 'react';
import { Badge } from '@/components/badge';

type OptionRowState = 'correct' | 'wrong' | 'plain';

type OptionRowProps = {
    letter: string;
    // The option text, and nothing else: badges are columns of their own.
    children: ReactNode;
    // The checkbox or radio of an option that can be chosen, given the id of the letter and text that name it. The
    // summary has none.
    control?: (nameId: string) => ReactNode;
    isYourAnswer: boolean;
    isCorrectAnswer: boolean;
};

// The row says what it is by its border as well as by its badges: solid and green for the correct option, dashed and
// red for a chosen one that was wrong. Not by colour alone.
const stateOf = ({ isYourAnswer, isCorrectAnswer }: Pick<OptionRowProps, 'isYourAnswer' | 'isCorrectAnswer'>) =>
    isCorrectAnswer ? 'correct' : isYourAnswer ? 'wrong' : 'plain';

const STATE_CLASSES: Record<OptionRowState, string> = {
    correct: 'border-solid border-emerald-600 bg-emerald-50/70 dark:border-emerald-400 dark:bg-emerald-500/10',
    wrong: 'border-dashed border-red-600 bg-red-50/70 dark:border-red-400 dark:bg-red-500/10',
    plain: 'border-slate-200/80 dark:border-slate-700/70',
};

// Only a row whose control is enabled shows that it can be chosen: a locked row (its fieldset is disabled) and the
// summary have no enabled control, so they get neither the pointer nor the hover.
const CHOOSABLE_CLASSES =
    'has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:border-blue-300 has-[input:enabled]:hover:bg-blue-50/40 dark:has-[input:enabled]:hover:border-blue-500/60 dark:has-[input:enabled]:hover:bg-blue-500/10';

// Columns, left to right: control (if any), letter, text, badges. The text column takes the free width and wraps in
// itself, so the badges sit at the end of the row whatever the text length. Below `sm` the badges move to a second row
// under the text, whole.
const LAYOUT_CLASSES = {
    withControl: 'grid-cols-[auto_auto_minmax(0,1fr)] sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]',
    withoutControl: 'grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]',
} as const;

const BADGES_PLACEMENT = {
    withControl: 'col-start-3 sm:col-start-4 sm:row-start-1',
    withoutControl: 'col-start-2 sm:col-start-3 sm:row-start-1',
} as const;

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
    const rowClasses = `grid items-start gap-x-2.5 gap-y-1.5 px-3 py-2 ${LAYOUT_CLASSES[layout]}`;

    // `contents` keeps letter and text as columns of the row while giving the control one element to be named by.
    const content = (
        <>
            {control?.(nameId)}
            <span id={nameId} className="contents">
                <span className="font-medium text-slate-600 dark:text-slate-400">{letter}.</span>{' '}
                <span className="min-w-0 break-words">{children}</span>
            </span>
            {isYourAnswer || isCorrectAnswer ? (
                <span className={`flex flex-wrap gap-1.5 ${BADGES_PLACEMENT[layout]}`}>
                    {isYourAnswer ? <Badge>Your answer</Badge> : null}
                    {isCorrectAnswer ? <Badge tone="positive">Correct answer</Badge> : null}
                </span>
            ) : null}
        </>
    );

    // With a control the row itself is the label, padding and gaps included, so a click anywhere in it chooses the
    // option once. The badges are inside it, but the control is named by `nameId` only, so they are not in its name.
    return (
        <li
            className={`rounded-lg border text-sm transition ${STATE_CLASSES[state]} ${state === 'plain' ? CHOOSABLE_CLASSES : ''}`.trim()}
        >
            {control ? (
                <label className={`${rowClasses} cursor-[inherit]`}>{content}</label>
            ) : (
                <div className={rowClasses}>{content}</div>
            )}
        </li>
    );
};
