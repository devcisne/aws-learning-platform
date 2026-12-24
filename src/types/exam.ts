export enum ExamCode {
    DVA_C02 = 'dva-c02',
}

export type ExamTopic = {
    id: string;
    slug: string;
    title: string;
    sortOrder: number;
};

export type ExamDomain = {
    id: string;
    slug: string;
    title: string;
    sortOrder: number;
    topics: ExamTopic[];
};

export type ExamDomainsResponseDto = {
    exam: {
        id: string;
        code: ExamCode;
        title: string;
    };
    domains: ExamDomain[];
};

export type TopicLesson = {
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
    lessons: TopicLesson[];
};
