import { expect, test } from '@playwright/test';
import { chooseOptions, confirmFinish, followSidebarLink, logIn, startQuiz } from './app';

test.beforeEach(async ({ page }) => {
    await logIn(page);
});

test('a topic quiz explains each answer and ends with a result', async ({ page }) => {
    await startQuiz(page, { mode: 'topic', questions: 2 });

    await chooseOptions(page);
    await page.getByRole('button', { name: 'Submit answer' }).click();

    const feedback = page.getByRole('group', { name: 'Feedback' });
    await expect(feedback.getByText(/(Correct|Incorrect) answer$/)).toBeVisible();
    // The verdict comes first and the explanation second.
    await expect(feedback.getByRole('paragraph').nth(1)).not.toBeEmpty();

    await page.getByRole('button', { name: 'Next question' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Question 2 of 2' })).toBeVisible();

    await page.getByRole('button', { name: 'Finish quiz' }).click();
    await confirmFinish(page, 'Finish the quiz?');

    await expect(page.getByRole('heading', { level: 1, name: /^\d of 2 correct/ })).toBeVisible();
});

test('a timed exam keeps a saved answer across a reload and ends with a result', async ({ page }) => {
    await startQuiz(page, { mode: 'exam', questions: 2 });
    const panel = page.getByRole('navigation', { name: 'Exam questions' });
    const answered = panel.getByRole('button', { name: 'Question 1, answered, current' });

    const chosen = await chooseOptions(page);
    await page.getByRole('button', { name: 'Save answer' }).click();
    await expect(answered).toBeVisible();

    await page.reload();
    // The timer is only drawn in the browser, so once it shows the buttons respond.
    await expect(page.getByRole('timer', { name: 'Time remaining' })).toBeVisible();
    await expect(answered).toBeVisible();
    for (const option of chosen) await expect(option).toBeChecked();

    await panel.getByRole('button', { name: 'Finish exam' }).click();
    await confirmFinish(page, 'Finish the exam?');

    await expect(page.getByRole('heading', { level: 1, name: /^\d of 2 correct/ })).toBeVisible();
    await expect(page.getByRole('main').getByText(/1 answered/)).toBeVisible();
});

test('a finished attempt appears in Progress', async ({ page }) => {
    const attemptPath = await startQuiz(page, { mode: 'mixed', questions: 1 });

    await chooseOptions(page);
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /^\d of 1 correct/ })).toBeVisible();

    await followSidebarLink(page, 'Progress');

    // The newest attempt is listed first.
    const newest = page
        .getByRole('main')
        .getByRole('link', { name: /view summary/ })
        .first();
    await expect(newest).toHaveAttribute('href', attemptPath);
    await expect(newest).toHaveText(/^mixed · \d\/1 · /i);
});
