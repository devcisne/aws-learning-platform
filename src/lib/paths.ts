// Where links and redirects point, written once for the domain functions, pages, actions and browser code that use
// them. Nothing is encoded: content validation requires slugs to be kebab-case, and attempt ids are UUIDs the server
// generates, so none of them contains a character that needs it.

export const LOGIN_PATH = '/auth/login';
export const REGISTER_PATH = '/auth/register';
export const STUDY_PATH = '/study';
export const PROGRESS_PATH = '/progress';
export const QUIZ_START_PATH = '/quiz/start';

export const studyDomainPath = (domainSlug: string): string => `${STUDY_PATH}/domain/${domainSlug}`;

export const studyTopicPath = (topicSlug: string): string => `${STUDY_PATH}/topic/${topicSlug}`;

// The quiz start form, preset to a timed exam.
export const EXAM_QUIZ_PATH = `${QUIZ_START_PATH}?mode=exam`;

// The quiz start form, preset to a topic quiz for this topic.
export const topicQuizPath = (topicSlug: string): string => `${QUIZ_START_PATH}?mode=topic&topic=${topicSlug}`;

export const attemptPath = (attemptId: string): string => `/quiz/attempt/${attemptId}`;
