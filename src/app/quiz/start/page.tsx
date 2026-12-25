import type { Metadata } from 'next';
import type { JSX } from 'react';
import { PageFrame } from '@/components/page-frame';
import { STUDY_PATH } from '@/lib/paths';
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
        <PageFrame user={user} back={{ href: STUDY_PATH, to: 'study' }}>
            <QuizStartClient topics={topics} preset={preset} />
        </PageFrame>
    );
};

export default QuizStartPage;
