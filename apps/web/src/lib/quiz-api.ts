import {
    FinishQuizAttemptResponseDto,
    StartQuizAttemptRequestDto,
    StartQuizAttemptResponseDto,
    SubmitQuizAttemptAnswerRequestDto,
    SubmitQuizAttemptAnswerResponseDto,
} from '@aws-learning-platform/types';

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type ApiErrorPayload = {
    message?: string;
    [key: string]: unknown;
};

export class ApiError extends Error {
    readonly status: number;
    readonly payload?: ApiErrorPayload;

    constructor(message: string, status: number, payload?: ApiErrorPayload) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.payload = payload;
    }
}

const getAppBaseUrl = () => {
    return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
};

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

    if (!apiResponse.ok) {
        const contentType = apiResponse.headers.get('content-type') ?? '';

        if (contentType.includes('application/json')) {
            const errorPayload = (await apiResponse.json()) as ApiErrorPayload;
            throw new ApiError(
                errorPayload.message || `Failed to start quiz attempt (${apiResponse.status})`,
                apiResponse.status,
                errorPayload,
            );
        }

        const errorText = await apiResponse.text();
        throw new ApiError(
            errorText || `Failed to start quiz attempt (${apiResponse.status})`,
            apiResponse.status,
        );
    }

    return apiResponse.json() as Promise<StartQuizAttemptResponseDto>;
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

    if (!apiResponse.ok) {
        const contentType = apiResponse.headers.get('content-type') ?? '';

        if (contentType.includes('application/json')) {
            const errorPayload = (await apiResponse.json()) as ApiErrorPayload;
            throw new ApiError(
                errorPayload.message || `Failed to submit quiz answer (${apiResponse.status})`,
                apiResponse.status,
                errorPayload,
            );
        }

        const errorText = await apiResponse.text();
        throw new ApiError(
            errorText || `Failed to submit quiz answer (${apiResponse.status})`,
            apiResponse.status,
        );
    }

    return apiResponse.json() as Promise<SubmitQuizAttemptAnswerResponseDto>;
};

export const finishQuizAttempt = async (
    attemptId: string,
    fetcher: FetchLike = fetch,
): Promise<FinishQuizAttemptResponseDto> => {
    const apiResponse = await fetcher(`${getAppBaseUrl()}/api/quiz-attempts/${attemptId}/finish`, {
        method: 'POST',
    });

    if (!apiResponse.ok) {
        const contentType = apiResponse.headers.get('content-type') ?? '';

        if (contentType.includes('application/json')) {
            const errorPayload = (await apiResponse.json()) as ApiErrorPayload;
            throw new ApiError(
                errorPayload.message || `Failed to finish quiz attempt (${apiResponse.status})`,
                apiResponse.status,
                errorPayload,
            );
        }

        const errorText = await apiResponse.text();
        throw new ApiError(
            errorText || `Failed to finish quiz attempt (${apiResponse.status})`,
            apiResponse.status,
        );
    }

    return apiResponse.json() as Promise<FinishQuizAttemptResponseDto>;
};
