import type {
    FinishQuizAttemptResponseDto,
    GetQuizAttemptResponseDto,
    StartQuizAttemptRequestDto,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerRequestDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@/types/quiz';
import type { FetchLike } from './api-error';
import { throwApiError } from './api-error';
import { getAppBaseUrl } from './app-base-url';

// ApiError lives in ./api-error; re-exported so existing imports keep working.
export { ApiError } from './api-error';

export const startQuizAttempt = async (
    payload: StartQuizAttemptRequestDto,
    fetcher: FetchLike = fetch,
): Promise<StartQuizAttemptResponseDto> => {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/start`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
    });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to start quiz attempt');

    return apiResponse.json() as Promise<StartQuizAttemptResponseDto>;
};

export const getQuizAttempt = async (
    attemptId: string,
    fetcher: FetchLike = fetch,
): Promise<GetQuizAttemptResponseDto> => {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/${attemptId}`, {
        method: 'GET',
    });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to get quiz attempt');

    return apiResponse.json() as Promise<GetQuizAttemptResponseDto>;
};

export const submitQuizAttemptAnswer = async (
    attemptId: string,
    payload: SubmitQuizAttemptAnswerRequestDto,
    fetcher: FetchLike = fetch,
): Promise<SubmitQuizAttemptAnswerResponseDto> => {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/${attemptId}/answer`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
    });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to submit quiz answer');

    return apiResponse.json() as Promise<SubmitQuizAttemptAnswerResponseDto>;
};

export const finishQuizAttempt = async (
    attemptId: string,
    fetcher: FetchLike = fetch,
): Promise<FinishQuizAttemptResponseDto> => {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/${attemptId}/finish`, {
        method: 'POST',
    });

    if (!apiResponse.ok) await throwApiError(apiResponse, 'Failed to finish quiz attempt');

    return apiResponse.json() as Promise<FinishQuizAttemptResponseDto>;
};
