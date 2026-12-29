// Steps that more than one flow takes.
import { expect, type Locator, type Page } from '@playwright/test';
import { TEST_ACCOUNT } from './test-account';

// For pages opened by address. A form typed into before React has taken over the page is reset when it does, and the
// page shows nothing that tells the two apart, so this waits until the scripts have loaded and gone quiet.
export const open = async (page: Page, path: string): Promise<void> => {
    await page.goto(path, { waitUntil: 'networkidle' });
};

export const fillLoginForm = async (page: Page, password: string): Promise<void> => {
    await page.getByLabel('Email').fill(TEST_ACCOUNT.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
};

export const logIn = async (page: Page): Promise<void> => {
    await open(page, '/auth/login');
    await fillLoginForm(page, TEST_ACCOUNT.password);
    await expect(page).toHaveURL('/study');
};

export const followSidebarLink = async (page: Page, name: string): Promise<void> => {
    await page.getByRole('navigation', { name: 'Study navigation' }).getByRole('link', { name, exact: true }).click();
};

type NewQuiz = { mode: 'topic' | 'mixed' | 'exam'; questions: number };

// Returns the address of the new attempt. A topic quiz takes the topic the form offers first.
export const startQuiz = async (page: Page, { mode, questions }: NewQuiz): Promise<string> => {
    await followSidebarLink(page, 'Quizzes and exams');
    await page.getByRole('combobox', { name: 'Mode' }).selectOption(mode);
    await page.getByRole('spinbutton', { name: 'Question limit' }).fill(String(questions));
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await expect(page).toHaveURL(/\/quiz\/attempt\//);
    await expect(page.getByRole('heading', { level: 1, name: `Question 1 of ${questions}` })).toBeVisible();
    return new URL(page.url()).pathname;
};

// Chooses the first option, or the first two where several are right. Which ones are correct does not matter here.
export const chooseOptions = async (page: Page): Promise<Locator[]> => {
    const question = page.getByRole('article');
    await expect(question.getByRole('group')).toBeVisible();
    const checkboxes = question.getByRole('checkbox');
    const chosen =
        (await checkboxes.count()) > 0 ? [checkboxes.nth(0), checkboxes.nth(1)] : [question.getByRole('radio').nth(0)];
    for (const option of chosen) await option.check();
    return chosen;
};

export const confirmFinish = async (page: Page, title: string): Promise<void> => {
    await page.getByRole('dialog', { name: title }).getByRole('button', { name: 'Finish now' }).click();
};
