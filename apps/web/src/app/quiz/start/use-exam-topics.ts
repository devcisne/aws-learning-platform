'use client';

import { ExamCode, ExamDomain } from '@aws-learning-platform/types';
import { useEffect, useState } from 'react';

type DomainsPayload = {
    domains: ExamDomain[];
};

type TopicsState = {
    domains: ExamDomain[];
    status: 'loading' | 'success' | 'error';
    error: string | null;
};

export const useExamTopics = (examCode: ExamCode) => {
    const [state, setState] = useState<TopicsState>({
        domains: [],
        status: 'loading',
        error: null,
    });

    useEffect(() => {
        const abortController = new AbortController();

        const loadDomains = async () => {
            setState({ domains: [], status: 'loading', error: null });

            try {
                const response = await fetch(`/api/exam/${examCode}/domains`, {
                    cache: 'no-store',
                    signal: abortController.signal,
                });

                if (!response.ok) {
                    throw new Error(`Failed to load domains (${response.status})`);
                }

                const payload = (await response.json()) as DomainsPayload;
                setState({
                    domains: payload.domains ?? [],
                    status: 'success',
                    error: null,
                });
            } catch (error) {
                if (abortController.signal.aborted) {
                    return;
                }

                const message = error instanceof Error ? error.message : 'Failed to load quiz topics';
                setState({
                    domains: [],
                    status: 'error',
                    error: message,
                });
            }
        };

        void loadDomains();

        return () => {
            abortController.abort();
        };
    }, [examCode]);

    return state;
};
