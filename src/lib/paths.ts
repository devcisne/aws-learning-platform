// Nothing is encoded: slugs are validated as kebab-case and attempt ids are server-generated UUIDs, so none contains a
// character that needs it.

export const LOGIN_PATH = '/auth/login';
export const REGISTER_PATH = '/auth/register';
export const STUDY_PATH = '/study';
export const PROGRESS_PATH = '/progress';
export const QUIZ_START_PATH = '/quiz/start';

export const studyDomainPath = (domainSlug: string): string => `${STUDY_PATH}/domain/${domainSlug}`;

export const studyTopicPath = (topicSlug: string): string => `${STUDY_PATH}/topic/${topicSlug}`;

export const studyLessonPath = (topicSlug: string, lessonSlug: string): string =>
    `${studyTopicPath(topicSlug)}/${lessonSlug}`;

export const EXAM_QUIZ_PATH = `${QUIZ_START_PATH}?mode=exam`;

export const topicQuizPath = (topicSlug: string): string => `${QUIZ_START_PATH}?mode=topic&topic=${topicSlug}`;

export const attemptPath = (attemptId: string): string => `/quiz/attempt/${attemptId}`;
