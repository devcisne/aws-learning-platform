// The sentence under a recommendation. The days are whole days, counted as the formula counts them.
const sinceText = (days: number): string => {
    if (days === 0) return 'today';
    return days === 1 ? '1 day ago' : `${days} days ago`;
};

export const rationaleOf = (accuracyPercent: number, answeredCount: number, daysSinceLastAttempt: number): string => {
    const questions = answeredCount === 1 ? '1 question' : `${answeredCount} questions`;
    return `${accuracyPercent}% accuracy over ${questions}; last attempted ${sinceText(daysSinceLastAttempt)}.`;
};
