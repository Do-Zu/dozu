import validator from '@/core/validations/validator';
import {
    quizGenerateSchema,
    quizNextSchema,
    quizCountsSchema,
    quizAnswerSchema,
} from '@/dtos/quiz/quiz.dto';

export const validateQuizGenerateQuery = () =>
  validator.validate({ 
    selector: 'query',
    schema: quizGenerateSchema 
});

export const validateQuizNextQuery = () =>
    validator.validate({
        selector: 'query',
        schema: quizNextSchema,
    });

export const validateQuizCountsQuery = () =>
    validator.validate({
        selector: 'query',
        schema: quizCountsSchema,
    });

export const validateQuizAnswer = () =>
    validator.validate({
        selector: 'body',
        schema: quizAnswerSchema,
    });
