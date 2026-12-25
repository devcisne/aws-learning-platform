// Where links and redirects point, written once for the domain functions, pages and actions that use them. It has no
// server-only code on purpose, so browser code can send someone to the login page too, for example when an action
// answers that the session has ended. Slugs come from content files that nothing forces to be URL-safe, so they are
// encoded.

export const LOGIN_PATH = '/auth/login';
export const STUDY_PATH = '/study';

export const studyDomainPath = (domainSlug: string): string => `/study/domain/${encodeURIComponent(domainSlug)}`;

export const studyTopicPath = (topicSlug: string): string => `/study/topic/${encodeURIComponent(topicSlug)}`;

// The quiz start form, preset to a topic quiz for this topic.
export const topicQuizPath = (topicSlug: string): string =>
    `/quiz/start?${new URLSearchParams({ mode: 'topic', topic: topicSlug })}`;

export const attemptPath = (attemptId: string): string => `/quiz/attempt/${encodeURIComponent(attemptId)}`;
