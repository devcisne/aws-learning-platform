import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

enum RecommendationMode {
    TOPIC = 'topic',
    MIXED = 'mixed',
    EXAM = 'exam',
}

export class GetMeRecommendationsQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(20)
    limit?: number;

    @IsOptional()
    @IsEnum(RecommendationMode)
    mode?: RecommendationMode;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    minAnswered?: number;
}
