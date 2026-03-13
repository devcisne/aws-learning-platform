'use client';

import { ExamCode, ExamDomain } from '@aws-learning-platform/types';
import { useQuery } from '@tanstack/react-query';

type DomainsPayload = {
    domains: ExamDomain[];
};

type TopicsState = {
    domains: ExamDomain[];
    status: 'loading' | 'success' | 'error';
    error: string | null;
};

const fetchExamDomains = async (examCode: ExamCode, signal?: AbortSignal): Promise<ExamDomain[]> => {
    const response = await fetch(`/api/exam/${examCode}/domains`, {
        cache: 'no-store',
        signal,
    });

    if (!response.ok) {
        throw new Error(`Failed to load domains (${response.status})`);
    }

    const payload = (await response.json()) as DomainsPayload;
    return payload.domains ?? [];
};

export const useExamTopics = (examCode: ExamCode) => {
    const query = useQuery({
        queryKey: ['exam-domains', examCode],
        queryFn: ({ signal }) => fetchExamDomains(examCode, signal),
    });

    const status: TopicsState['status'] =
        query.status === 'pending' ? 'loading' : query.status === 'error' ? 'error' : 'success';

    return {
        domains: query.data ?? [],
        status,
        error: query.error instanceof Error ? query.error.message : query.error ? 'Failed to load quiz topics' : null,
    } satisfies TopicsState;
};
