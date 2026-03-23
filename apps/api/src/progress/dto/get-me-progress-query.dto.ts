import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

enum ProgressMode {
    TOPIC = 'topic',
    MIXED = 'mixed',
    EXAM = 'exam',
}

export class GetMeProgressQueryDto {
    @IsOptional()
    @IsEnum(ProgressMode)
    mode?: ProgressMode;

    @IsOptional()
    @IsDateString()
    from?: string;

    @IsOptional()
    @IsDateString()
    to?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50)
    recentLimit?: number;
}
