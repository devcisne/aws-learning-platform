import type { Metadata } from 'next';
import type { JSX } from 'react';
import { AppShell } from '@/components/app-shell/app-shell';
import { QUIZ_START_PATH } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';
import { getCatalog } from '@/server/content/current-catalog';
import { topicChoices } from '@/server/quiz/topic-choices';
import { resolveStartPreset } from './preset';
import { QuizStartClient } from './quiz-start-client';

export const metadata: Metadata = { title: 'Start a quiz' };

type QuizStartPageProps = {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const QuizStartPage = async ({ searchParams }: QuizStartPageProps): Promise<JSX.Element> => {
    const user = await requireUser();
    const topics = topicChoices(getCatalog());
    const preset = resolveStartPreset(await searchParams, topics);

    return (
        <AppShell user={user} currentPath={QUIZ_START_PATH}>
            {/* Keyed by the preset: the form keeps its own state, so a new address would otherwise not reach it. */}
            <QuizStartClient key={`${preset.mode}/${preset.topicSlug ?? ''}`} topics={topics} preset={preset} />
        </AppShell>
    );
};

export default QuizStartPage;
