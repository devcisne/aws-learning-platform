import {
    ExamCode,
    ExamDomainsResponseDto,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';

function getAppBaseUrl() {
    return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
}

export async function fetchExamDomains(
    code: ExamCode,
): Promise<ExamDomainsResponseDto> {
    const apiResponse = await fetch(`${getAppBaseUrl()}/api/exam/${code}/domains`, {
        cache: 'no-store',
    });

    if (!apiResponse.ok) {
        throw new Error(`Failed to load exam domains (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<ExamDomainsResponseDto>;
}

export async function fetchTopicLessons(
    topicId: string,
): Promise<TopicLessonsResponseDto> {
    const apiResponse = await fetch(`${getAppBaseUrl()}/api/topics/${topicId}/lessons`, {
        cache: 'no-store',
    });

    if (!apiResponse.ok) {
        throw new Error(`Failed to load topic lessons (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<TopicLessonsResponseDto>;
}
