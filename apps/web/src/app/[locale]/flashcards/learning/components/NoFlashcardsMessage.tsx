'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BookOpen, AlertCircle, CheckCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface NoFlashcardsMessageProps {
    hasStudied: boolean;
    initialFlashcardCount: number | null;
    sessionStats: {
        cardsReviewed: number;
        correctAnswers: number;
        pointsEarned: number;
    };
    onGoBack: () => void;
}

export default function NoFlashcardsMessage({
    hasStudied,
    initialFlashcardCount,
    sessionStats,
    onGoBack,
}: NoFlashcardsMessageProps) {
    const tFlashcardLearning = useTranslations('flashcard.learning');
    
    const isActuallyCompleted = hasStudied && initialFlashcardCount !== null && initialFlashcardCount > 0;
    const hasNoFlashcards = initialFlashcardCount === 0;

    return (
        <div className="flex flex-col items-center justify-center min-h-[60vh] px-4">
            <div className="text-center space-y-4">
                <div className="w-16 h-16 mx-auto mb-4 bg-muted rounded-full flex items-center justify-center border border-border">
                    {isActuallyCompleted ? (
                        <CheckCircle className="w-8 h-8 text-success-text" aria-hidden="true" />
                    ) : (
                        <BookOpen className="w-8 h-8 text-subtle-foreground" aria-hidden="true" />
                    )}
                </div>
                
                {isActuallyCompleted ? (
                    <>
                        <h2 className="text-2xl font-semibold text-foreground flex items-center gap-2">
                            {tFlashcardLearning('greatJob')}
                            <span className="text-2xl">🎉</span>
                        </h2>
                        <p className="text-body-foreground max-w-md">
                            {tFlashcardLearning('flashcardsCompleted')}
                        </p>
                    </>
                ) : hasNoFlashcards ? (
                    <>
                        <h2 className="text-2xl font-semibold text-muted-foreground flex items-center gap-2">
                            <AlertCircle className="w-6 h-6" aria-hidden="true" />
                            {tFlashcardLearning('noFlashcardsAvailable')}
                        </h2>
                        <p className="text-body-foreground max-w-md">
                            {tFlashcardLearning('noFlashcardsAvailableBody')}
                        </p>
                    </>
                ) : (
                    <>
                        <h2 className="text-2xl font-semibold text-muted-foreground flex items-center gap-2">
                            <BookOpen className="w-6 h-6" aria-hidden="true" />
                            {tFlashcardLearning('noFlashcardsToStudy')}
                        </h2>
                        <p className="text-body-foreground max-w-md">
                            {tFlashcardLearning('noFlashcardsToStudyBody')}
                        </p>
                    </>
                )}
                
                {/* Session Summary - Only show if user actually studied */}
                {isActuallyCompleted && sessionStats.cardsReviewed > 0 && (
                    <Card className="mt-6 w-full max-w-md">
                        <CardContent className="pt-6">
                            <div className="space-y-3">
                                <h3 className="text-lg font-semibold text-center">{tFlashcardLearning('sessionSummaryTitle')}</h3>
                                <div className="grid grid-cols-2 gap-4 text-sm">
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">{tFlashcardLearning('cardsReviewedLabel')}</span>
                                        <span className="font-semibold">{sessionStats.cardsReviewed}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">{tFlashcardLearning('correctAnswersLabel')}</span>
                                        <span className="font-semibold text-success-text">{sessionStats.correctAnswers}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">{tFlashcardLearning('pointsEarnedLabel')}</span>
                                        <span className="font-semibold text-warning-text">+{sessionStats.pointsEarned}</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-muted-foreground">{tFlashcardLearning('accuracyLabel')}</span>
                                        <span className="font-semibold">
                                            {sessionStats.cardsReviewed > 0 
                                                ? Math.round((sessionStats.correctAnswers / sessionStats.cardsReviewed) * 100)
                                                : 0}%
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                )}
                
                <div className="pt-4">
                    <Button
                        type="button"
                        onClick={onGoBack}
                        className="px-6 py-2 bg-foreground text-background rounded-lg hover:bg-foreground/90 transition-colors border border-border-strong"
                    >
                        {tFlashcardLearning('goBack')}
                    </Button>
                </div>
            </div>
        </div>
    );
}

