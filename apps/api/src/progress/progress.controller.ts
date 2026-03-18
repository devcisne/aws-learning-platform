import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { MeProgressResponseDto, AuthUser, QuizMode } from '@aws-learning-platform/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProgressService } from './progress.service';

@Controller('me')
@UseGuards(JwtAuthGuard)
export class ProgressController {
    constructor(private readonly progressService: ProgressService) { }

    @Get('progress')
    getProgress(
        @CurrentUser() user: AuthUser,
        @Query('mode') mode?: QuizMode,
        @Query('days') days?: string,
        @Query('recentAttemptsLimit') recentAttemptsLimit?: string,
    ): Promise<MeProgressResponseDto> {
        const parsedDays = days ? Number(days) : undefined;
        const parsedRecentAttemptsLimit = recentAttemptsLimit ? Number(recentAttemptsLimit) : undefined;

        const safeMode = mode === 'topic' || mode === 'mixed' || mode === 'exam' ? mode : undefined;
        const safeDays = typeof parsedDays === 'number' && Number.isFinite(parsedDays) && parsedDays > 0
            ? Math.floor(parsedDays)
            : undefined;
        const safeRecentAttemptsLimit =
            typeof parsedRecentAttemptsLimit === 'number'
                && Number.isFinite(parsedRecentAttemptsLimit)
                && parsedRecentAttemptsLimit > 0
                ? Math.min(50, Math.floor(parsedRecentAttemptsLimit))
                : undefined;

        return this.progressService.getMeProgress(user.id, {
            mode: safeMode,
            days: safeDays,
            recentAttemptsLimit: safeRecentAttemptsLimit,
        });
    }
}
