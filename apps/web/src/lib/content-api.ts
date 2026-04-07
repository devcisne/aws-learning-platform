import {
    ExamCode,
    ExamDomainsResponseDto,
    MeRecommendationsQueryDto,
    MeRecommendationsResponseDto,
    MeProgressQueryDto,
    MeProgressResponseDto,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';
import { cookies } from 'next/headers';
import { getAppBaseUrl } from './app-base-url';
import { toDefinedStringEntries } from './object-mapping';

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

export const fetchMeRecommendations = async (
    query: MeRecommendationsQueryDto = {},
): Promise<MeRecommendationsResponseDto | null> => {
    const cookieHeader = (await cookies()).toString();
    const apiUrl = new URL(`${getAppBaseUrl()}/api/me/recommendations`);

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
        throw new Error(`Failed to load recommendations (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<MeRecommendationsResponseDto>;
};
