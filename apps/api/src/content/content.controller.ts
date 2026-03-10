import { Controller, Get, Param, ParseEnumPipe, ParseUUIDPipe } from '@nestjs/common';
import { ExamCode } from '@aws-learning-platform/types';
import { ContentService } from './content.service';

@Controller()
export class ContentController {
    constructor(private readonly contentService: ContentService) { }

    @Get('exam/:code/domains')
    getExamDomains(@Param('code', new ParseEnumPipe(ExamCode)) code: ExamCode) {
        return this.contentService.getExamDomains(code);
    }

    @Get('topics/:id/lessons')
    getTopicLessons(@Param('id', new ParseUUIDPipe()) topicId: string) {
        return this.contentService.getTopicLessons(topicId);
    }
}
