import validator from '@/core/validations/validator';
import {
    quizGenerateSchema,
    quizSubmitSchema,
    quizCreateSchema,
    quizRecommendSchema,
    quizNextSchema,
    quizCountsSchema,
    quizAnswerSchema,
} from '@/dtos/quiz/quiz.dto';

export const validateQuizGenerateQuery = () =>
  validator.validate({ 
    selector: 'query',
    schema: quizGenerateSchema 
});

export const validateQuizSubmit = () =>
  validator.validate({
    selector: 'body',
    schema: quizSubmitSchema,
  });

export const validateQuizCreate = () =>
  validator.validate({ 
    selector: 'body',
    schema: quizCreateSchema 
  });  

export const validateQuizRecommendQuery = () =>
    validator.validate({
        selector: 'query',
        schema: quizRecommendSchema,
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
