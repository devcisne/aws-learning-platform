export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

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

export const throwApiError = async (apiResponse: Response, fallbackMessage: string): Promise<never> => {
    const contentType = apiResponse.headers.get('content-type') ?? '';

    if (contentType.includes('application/json')) {
        const errorPayload = (await apiResponse.json()) as ApiErrorPayload;
        throw new ApiError(
            errorPayload.message || `${fallbackMessage} (${apiResponse.status})`,
            apiResponse.status,
            errorPayload,
        );
    }

    const errorText = await apiResponse.text();
    throw new ApiError(
        errorText || `${fallbackMessage} (${apiResponse.status})`,
        apiResponse.status,
    );
};
