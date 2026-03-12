import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export enum QuizModeInput {
    TOPIC = 'topic',
    MIXED = 'mixed',
    EXAM = 'exam',
}

export class StartQuizAttemptDto {
    @IsEnum(QuizModeInput)
    mode: QuizModeInput;

    @IsOptional()
    @IsUUID()
    topicId?: string;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(65)
    limit?: number;
}
