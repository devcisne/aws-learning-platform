'use client';

import { QuizMode } from '@aws-learning-platform/types';
import { useMemo, useReducer } from 'react';

const MIN_LIMIT = 1;
const MAX_LIMIT = 65;

type QuizStartState = {
    form: {
        mode: QuizMode;
        topicId: string;
        limit: number;
    };
    submit: {
        status: 'idle' | 'submitting';
        error: string | null;
    };
};

type QuizStartAction =
    | { type: 'set_mode'; mode: QuizMode }
    | { type: 'set_topic_id'; topicId: string }
    | { type: 'set_limit_input'; value: string }
    | { type: 'set_submit_error'; error: string | null }
    | { type: 'start_submit' }
    | { type: 'finish_submit' };

const normalizeQuestionLimit = (value: string): number => {
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) {
        return MIN_LIMIT;
    }

    return Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, parsed));
};

const createInitialState = (presetTopicId?: string): QuizStartState => ({
    form: {
        mode: 'topic',
        topicId: presetTopicId ?? '',
        limit: 10,
    },
    submit: {
        status: 'idle',
        error: null,
    },
});

const reducer = (state: QuizStartState, action: QuizStartAction): QuizStartState => {
    switch (action.type) {
        case 'set_mode':
            return {
                ...state,
                form: {
                    ...state.form,
                    mode: action.mode,
                },
            };
        case 'set_topic_id':
            return {
                ...state,
                form: {
                    ...state.form,
                    topicId: action.topicId,
                },
            };
        case 'set_limit_input':
            return {
                ...state,
                form: {
                    ...state.form,
                    limit: normalizeQuestionLimit(action.value),
                },
            };
        case 'set_submit_error':
            return {
                ...state,
                submit: {
                    ...state.submit,
                    error: action.error,
                },
            };
        case 'start_submit':
            return {
                ...state,
                submit: {
                    status: 'submitting',
                    error: null,
                },
            };
        case 'finish_submit':
            return {
                ...state,
                submit: {
                    ...state.submit,
                    status: 'idle',
                },
            };
        default:
            return state;
    }
};

export const useQuizStartForm = (presetTopicId?: string) => {
    const [state, dispatch] = useReducer(reducer, presetTopicId, createInitialState);

    const actions = useMemo(
        () => ({
            setMode: (mode: QuizMode) => dispatch({ type: 'set_mode', mode }),
            setTopicId: (topicId: string) => dispatch({ type: 'set_topic_id', topicId }),
            setLimitInput: (value: string) => dispatch({ type: 'set_limit_input', value }),
            setSubmitError: (error: string | null) => dispatch({ type: 'set_submit_error', error }),
            startSubmit: () => dispatch({ type: 'start_submit' }),
            finishSubmit: () => dispatch({ type: 'finish_submit' }),
        }),
        [],
    );

    return { state, actions, bounds: { minLimit: MIN_LIMIT, maxLimit: MAX_LIMIT } };
};
