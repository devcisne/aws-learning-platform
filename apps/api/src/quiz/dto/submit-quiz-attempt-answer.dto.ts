import { ArrayNotEmpty, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class SubmitQuizAttemptAnswerDto {
    @IsUUID()
    questionId: string;

    @IsArray()
    @ArrayNotEmpty()
    @ArrayUnique()
    @IsUUID('4', { each: true })
    selectedOptionIds: string[];
}
