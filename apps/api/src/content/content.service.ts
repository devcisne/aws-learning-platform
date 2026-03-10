import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
    ExamCode,
    ExamDomainsResponseDto,
    TopicLessonsResponseDto,
} from '@aws-learning-platform/types';
import { Repository } from 'typeorm';
import { ExamEntity, TopicEntity } from '../entities';

@Injectable()
export class ContentService {
    constructor(
        @InjectRepository(ExamEntity)
        private readonly examRepository: Repository<ExamEntity>,
        @InjectRepository(TopicEntity)
        private readonly topicRepository: Repository<TopicEntity>,
    ) { }

    async getExamDomains(code: ExamCode): Promise<ExamDomainsResponseDto> {
        const exam = await this.examRepository.findOne({
            where: { code },
            relations: {
                domains: {
                    topics: true,
                },
            },
            order: {
                domains: {
                    sortOrder: 'ASC',
                    topics: {
                        sortOrder: 'ASC',
                    },
                },
            },
        });

        if (!exam) {
            throw new NotFoundException(`Exam ${code} not found`);
        }

        return {
            exam: {
                id: exam.id,
                code: exam.code as ExamCode,
                title: exam.title,
            },
            domains: exam.domains.map((domain) => ({
                id: domain.id,
                slug: domain.slug,
                title: domain.title,
                sortOrder: domain.sortOrder,
                topics: domain.topics.map((topic) => ({
                    id: topic.id,
                    slug: topic.slug,
                    title: topic.title,
                    sortOrder: topic.sortOrder,
                })),
            })),
        };
    }

    async getTopicLessons(topicId: string): Promise<TopicLessonsResponseDto> {
        const topic = await this.topicRepository.findOne({
            where: { id: topicId },
            relations: {
                lessons: true,
            },
            order: {
                lessons: {
                    sortOrder: 'ASC',
                },
            },
        });

        if (!topic) {
            throw new NotFoundException(`Topic ${topicId} not found`);
        }

        return {
            topic: {
                id: topic.id,
                title: topic.title,
                slug: topic.slug,
            },
            lessons: topic.lessons
                .filter((lesson) => lesson.isPublished)
                .map((lesson) => ({
                    id: lesson.id,
                    title: lesson.title,
                    slug: lesson.slug,
                    summary: lesson.summary,
                    contentMarkdown: lesson.contentMarkdown,
                    awsDocsUrl: lesson.awsDocsUrl,
                    sortOrder: lesson.sortOrder,
                })),
        };
    }
}
