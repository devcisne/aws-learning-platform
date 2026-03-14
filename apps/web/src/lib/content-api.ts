import {
    ExamCode,
    ExamDomainsResponseDto,
    MeProgressResponseDto,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';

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

export const fetchMeProgress = async (): Promise<MeProgressResponseDto | null> => {
    const apiResponse = await fetch(`${getAppBaseUrl()}/api/me/progress`, {
        cache: 'no-store',
    });

    if (apiResponse.status === 401) {
        return null;
    }

    if (!apiResponse.ok) {
        throw new Error(`Failed to load progress (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<MeProgressResponseDto>;
};
