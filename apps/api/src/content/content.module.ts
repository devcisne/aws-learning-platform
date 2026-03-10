import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ExamEntity, TopicEntity } from '../entities';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';

@Module({
    imports: [TypeOrmModule.forFeature([ExamEntity, TopicEntity])],
    controllers: [ContentController],
    providers: [ContentService],
})
export class ContentModule { }
