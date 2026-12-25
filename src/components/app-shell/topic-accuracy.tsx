import { use, type JSX } from 'react';

type TopicAccuracyProps = {
    topicSlug: string;
    // Already handled by whoever made it: it never rejects, so one failing number cannot take down the links.
    accuracies: Promise<ReadonlyMap<string, number>>;
};

// Waits for the promise, so it belongs in a Suspense boundary. A screen reader gets a sentence, not the bare "63%".
export const TopicAccuracy = ({ topicSlug, accuracies }: TopicAccuracyProps): JSX.Element | null => {
    const percent = use(accuracies).get(topicSlug);
    if (percent === undefined) return null;

    return (
        <>
            <span aria-hidden="true">{percent}%</span>
            <span className="sr-only">, {percent} percent correct</span>
        </>
    );
};
