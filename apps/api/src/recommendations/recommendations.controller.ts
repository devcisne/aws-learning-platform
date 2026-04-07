import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
    AuthUser,
    MeRecommendationsResponseDto,
} from '@aws-learning-platform/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetMeRecommendationsQueryDto } from './dto/get-me-recommendations-query.dto';
import { RecommendationsService } from './recommendations.service';

@Controller('me')
@UseGuards(JwtAuthGuard)
export class RecommendationsController {
    constructor(private readonly recommendationsService: RecommendationsService) { }

    @Get('recommendations')
    getRecommendations(
        @CurrentUser() user: AuthUser,
        @Query() query: GetMeRecommendationsQueryDto,
    ): Promise<MeRecommendationsResponseDto> {
        return this.recommendationsService.getMeRecommendations(user.id, query);
    }
}
