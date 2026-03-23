import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { MeProgressResponseDto, AuthUser } from '@aws-learning-platform/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProgressService } from './progress.service';
import { GetMeProgressQueryDto } from './dto/get-me-progress-query.dto';

@Controller('me')
@UseGuards(JwtAuthGuard)
export class ProgressController {
    constructor(private readonly progressService: ProgressService) { }

    @Get('progress')
    getProgress(
        @CurrentUser() user: AuthUser,
        @Query() query: GetMeProgressQueryDto,
    ): Promise<MeProgressResponseDto> {
        return this.progressService.getMeProgress(user.id, query);
    }
}
