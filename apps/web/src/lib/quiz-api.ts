import {
    StartQuizAttemptRequestDto,
    StartQuizAttemptResponseDto,
} from '@aws-learning-platform/types';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function getAppBaseUrl() {
    return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
}

export async function startQuizAttempt(
    payload: StartQuizAttemptRequestDto,
    fetcher: FetchLike = fetch,
): Promise<StartQuizAttemptResponseDto> {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/start`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
    });

    if (!apiResponse.ok) {
        const errorText = await apiResponse.text();
        throw new Error(errorText || `Failed to start quiz attempt (${apiResponse.status})`);
    }

    return apiResponse.json() as Promise<StartQuizAttemptResponseDto>;
}
