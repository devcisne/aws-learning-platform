import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { describe, expect, it } from 'vitest';
import * as entities from '../entities';
import { QuizController } from './quiz.controller';
import { QuizModule } from './quiz.module';
import { QuizAttemptExpiryService } from './services/quiz-attempt-expiry.service';

describe('QuizModule', () => {
    it('resolves the controller and exports the expiry service', async () => {
        const moduleRef = await Test.createTestingModule({
            imports: [
                ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ JWT_SECRET: 'test' })] }),
                TypeOrmModule.forRoot({
                    type: 'sqlite',
                    database: ':memory:',
                    entities: Object.values(entities).filter((value) => typeof value === 'function'),
                    synchronize: true,
                }),
                QuizModule,
            ],
        }).compile();

        expect(moduleRef.get(QuizController)).toBeInstanceOf(QuizController);
        expect(moduleRef.get(QuizAttemptExpiryService)).toBeInstanceOf(QuizAttemptExpiryService);

        await moduleRef.close();
    });
});
