import { ExamCode } from '../exam-code';

export type ExamTopicDto = {
    id: string;
    slug: string;
    title: string;
    sortOrder: number;
};

export type ExamDomainDto = {
    id: string;
    slug: string;
    title: string;
    sortOrder: number;
    topics: ExamTopicDto[];
};

export type ExamDomainsResponseDto = {
    exam: {
        id: string;
        code: ExamCode;
        title: string;
    };
    domains: ExamDomainDto[];
};

export type TopicLessonDto = {
    id: string;
    title: string;
    slug: string;
    summary: string | null;
    contentMarkdown: string;
    awsDocsUrl: string | null;
    sortOrder: number;
};

export type TopicLessonsResponseDto = {
    topic: {
        id: string;
        title: string;
        slug: string;
    };
    lessons: TopicLessonDto[];
};
