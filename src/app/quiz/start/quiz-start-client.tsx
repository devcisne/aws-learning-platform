'use client';

import Link from 'next/link';
import type { JSX } from 'react';
import { FormError } from '@/components/form-error';
import { SelectField } from '@/components/select-field';
import { TextField } from '@/components/text-field';
import type { TopicChoiceDto } from '@/server/quiz/dto';
import { MAX_QUESTION_LIMIT } from '@/server/quiz/schemas';
import type { StartPreset } from './preset';
import { normalizeQuestionLimit, useQuizStartForm } from './use-quiz-start-form';

type QuizStartClientProps = {
    topics: TopicChoiceDto[];
    preset: StartPreset;
    // Who is signed in, built on the server by the page.
    authBar: JSX.Element;
};

// The topics grouped under their domain, in the order they came in.
const groupByDomain = (topics: TopicChoiceDto[]): { domainTitle: string; topics: TopicChoiceDto[] }[] => {
    const groups = new Map<string, TopicChoiceDto[]>();
    for (const topic of topics) {
        groups.set(topic.domainTitle, [...(groups.get(topic.domainTitle) ?? []), topic]);
    }
    return [...groups].map(([domainTitle, inDomain]) => ({ domainTitle, topics: inDomain }));
};

export const QuizStartClient = ({ topics, preset, authBar }: QuizStartClientProps): JSX.Element => {
    const {
        form: {
            register,
            watch,
            formState: { errors, isSubmitting },
        },
        formError,
        onSubmit,
    } = useQuizStartForm(preset);
    const mode = watch('mode');
    const hasChoosableTopic = topics.some((topic) => topic.hasQuestions);
    const hasUnchoosableTopic = topics.some((topic) => !topic.hasQuestions);
    const cannotStart = mode === 'topic' && !hasChoosableTopic;
    const topicHint = !hasChoosableTopic
        ? 'No topic has questions yet, so a topic quiz cannot be started. Try a mixed quiz.'
        : hasUnchoosableTopic
          ? 'Topics marked “no questions yet” cannot be chosen until questions are written for them.'
          : null;

    return (
        <main className="app-shell">
            {authBar}
            <div className="glass-card mt-4 p-6 md:p-8">
                <Link href="/study" className="text-sm text-blue-600 hover:underline">
                    ← Back to study
                </Link>

                <h1 className="page-title mt-4">Start Quiz</h1>
                <p className="page-subtitle">Pick a mode, tune the question count, and jump in.</p>

                <form className="mt-6 space-y-5" noValidate onSubmit={(event) => void onSubmit(event)}>
                    <SelectField label="Mode" error={errors.mode?.message} {...register('mode')}>
                        <option value="topic">Topic</option>
                        <option value="mixed">Mixed</option>
                        <option value="exam">Exam</option>
                    </SelectField>

                    {mode === 'topic' ? (
                        <SelectField
                            label="Topic"
                            hint={topicHint}
                            error={errors.topicSlug?.message}
                            {...register('topicSlug')}
                        >
                            {groupByDomain(topics).map((group) => (
                                <optgroup key={group.domainTitle} label={group.domainTitle}>
                                    {group.topics.map((topic) => (
                                        <option key={topic.slug} value={topic.slug} disabled={!topic.hasQuestions}>
                                            {topic.hasQuestions ? topic.title : `${topic.title} (no questions yet)`}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </SelectField>
                    ) : null}

                    <TextField
                        label="Question limit"
                        type="number"
                        min={1}
                        max={MAX_QUESTION_LIMIT}
                        error={errors.limit?.message}
                        {...register('limit', { setValueAs: normalizeQuestionLimit })}
                    />

                    <FormError message={formError} />

                    <button type="submit" disabled={isSubmitting || cannotStart} className="btn-primary">
                        {isSubmitting ? 'Starting...' : 'Start quiz'}
                    </button>
                </form>
            </div>
        </main>
    );
};
