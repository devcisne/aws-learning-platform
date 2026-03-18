import {
    ExamCode,
    ExamDomainsResponseDto,
    MeProgressResponseDto,
    QuizMode,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';
import { cookies } from 'next/headers';

type ProgressFilters = {
    mode?: QuizMode;
    days?: number;
    recentAttemptsLimit?: number;
};

const getAppBaseUrl = () => {
    return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
};

export const fetchExamDomains = async (
    code: ExamCode,
): Promise<ExamDomainsResponseDto> => {
    const apiResponse = await fetch(`${getAppBaseUrl()}/api/exam/${code}/domains`, {
        cache: 'no-store',
    });

    if (!apiResponse.ok) {
        throw new Error(`Failed to load exam domains (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<ExamDomainsResponseDto>;
};

export const fetchTopicLessons = async (
    topicId: string,
): Promise<TopicLessonsResponseDto> => {
    const apiResponse = await fetch(`${getAppBaseUrl()}/api/topics/${topicId}/lessons`, {
        cache: 'no-store',
    });

    if (!apiResponse.ok) {
        throw new Error(`Failed to load topic lessons (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<TopicLessonsResponseDto>;
};

export const fetchMeProgress = async (
    filters: ProgressFilters = {},
): Promise<MeProgressResponseDto | null> => {
    const cookieHeader = (await cookies()).toString();
    const query = new URLSearchParams();

    if (filters.mode) query.set('mode', filters.mode);
    if (typeof filters.days === 'number') query.set('days', String(filters.days));
    if (typeof filters.recentAttemptsLimit === 'number') {
        query.set('recentAttemptsLimit', String(filters.recentAttemptsLimit));
    }

    const url = query.size > 0
        ? `${getAppBaseUrl()}/api/me/progress?${query.toString()}`
        : `${getAppBaseUrl()}/api/me/progress`;

    const apiResponse = await fetch(url, {
        cache: 'no-store',
        headers: {
            cookie: cookieHeader,
        },
    });

    if (apiResponse.status === 401) {
        return null;
    }

    if (!apiResponse.ok) {
        throw new Error(`Failed to load progress (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<MeProgressResponseDto>;
};
