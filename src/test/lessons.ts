import type { Catalog, CatalogLesson } from '@/server/content/catalog';

export const lessonOf = (slug: string, title: string, body = `All about ${title}.\n`): CatalogLesson => ({
    slug,
    title,
    summary: `About ${title}.`,
    awsDocsUrl: `https://docs.aws.amazon.com/${slug}`,
    body,
});

// The same catalog with every topic having these lessons.
export const withLessons = (catalog: Catalog, lessons: CatalogLesson[]): Catalog => ({
    ...catalog,
    topicBySlug: (slug) => {
        const topic = catalog.topicBySlug(slug);
        return topic && { ...topic, lessons };
    },
});
