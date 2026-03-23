import {
    ExamCode,
    ExamDomainsResponseDto,
    MeProgressQueryDto,
    MeProgressResponseDto,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';
import { cookies } from 'next/headers';
import { toDefinedStringEntries } from './object-mapping';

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
    query: MeProgressQueryDto = {},
): Promise<MeProgressResponseDto | null> => {
    const cookieHeader = (await cookies()).toString();
    const apiUrl = new URL(`${getAppBaseUrl()}/api/me/progress`);

    for (const [key, value] of toDefinedStringEntries(query)) {
        apiUrl.searchParams.set(key, value);
    }

    const apiResponse = await fetch(apiUrl.toString(), {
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
