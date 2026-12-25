import { describe, expect, it } from 'vitest';
import { EXAM_QUIZ_PATH } from '@/lib/paths';
import type { TopicChoiceDto } from '@/server/quiz/dto';
import { resolveStartPreset } from './preset';

const topic = (slug: string, hasQuestions: boolean): TopicChoiceDto => ({
    slug,
    title: slug,
    domainTitle: 'Domain',
    hasQuestions,
});
const TOPICS = [topic('empty', false), topic('lambda', true), topic('s3', true)];

describe('resolveStartPreset', () => {
    it('selects the topic asked for in topic mode', () => {
        expect(resolveStartPreset({ mode: 'topic', topic: 's3' }, TOPICS)).toEqual({ mode: 'topic', topicSlug: 's3' });
    });

    it('defaults to topic mode and the first topic that has questions', () => {
        expect(resolveStartPreset({}, TOPICS)).toEqual({ mode: 'topic', topicSlug: 'lambda' });
    });

    it('ignores a topic that does not exist', () => {
        expect(resolveStartPreset({ mode: 'topic', topic: 'nope' }, TOPICS).topicSlug).toBe('lambda');
    });

    it('ignores a topic that has no questions', () => {
        expect(resolveStartPreset({ topic: 'empty' }, TOPICS).topicSlug).toBe('lambda');
    });

    it('ignores a mode it does not know', () => {
        expect(resolveStartPreset({ mode: 'practice', topic: 's3' }, TOPICS)).toEqual({
            mode: 'topic',
            topicSlug: 's3',
        });
    });

    it('ignores a parameter given more than once', () => {
        expect(resolveStartPreset({ mode: ['exam', 'mixed'], topic: ['s3', 'lambda'] }, TOPICS)).toEqual({
            mode: 'topic',
            topicSlug: 'lambda',
        });
    });

    it('keeps another mode as asked', () => {
        expect(resolveStartPreset({ mode: 'exam' }, TOPICS).mode).toBe('exam');
    });

    it('opens in exam mode from the overview link', () => {
        const query = Object.fromEntries(new URL(EXAM_QUIZ_PATH, 'http://localhost').searchParams);

        expect(resolveStartPreset(query, TOPICS).mode).toBe('exam');
    });

    it('has no topic when none has questions', () => {
        expect(resolveStartPreset({ topic: 'empty' }, [topic('empty', false)]).topicSlug).toBeUndefined();
    });
});
