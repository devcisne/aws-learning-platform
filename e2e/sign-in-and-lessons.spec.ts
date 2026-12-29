import { expect, test } from '@playwright/test';
import { fillLoginForm, logIn, open } from './app';

test('a signed-out visitor is sent to log in, and a wrong password is refused', async ({ page }) => {
    await open(page, '/progress');
    await expect(page).toHaveURL('/auth/login');

    await fillLoginForm(page, 'not-the-password');

    await expect(page.getByRole('main').getByRole('alert')).toHaveText('Incorrect email or password.');
    await expect(page).toHaveURL('/auth/login');
});

test('logging in, reading lessons and logging out', async ({ page }) => {
    await logIn(page);
    const main = page.getByRole('main');
    const title = main.getByRole('heading', { level: 1 });

    const firstDomain = page.getByRole('navigation', { name: 'Study navigation' }).getByRole('group').first();
    const topicLink = firstDomain.getByRole('link').first();
    await topicLink.click();
    await expect(page).toHaveURL(/\/study\/topic\/[^/]+$/);
    await expect(topicLink).toHaveAttribute('aria-current', 'page');

    const lessonLink = main.getByRole('listitem').first().getByRole('link');
    const lessonTitle = await lessonLink.innerText();
    await lessonLink.click();
    await expect(title).toHaveText(lessonTitle);
    await expect(main.getByText(/^Lesson 1 of \d+$/)).toBeVisible();

    const lessonNav = main.getByRole('navigation', { name: 'Lessons in this topic' });
    await lessonNav.getByRole('link', { name: /^Next:/ }).click();
    await expect(main.getByText(/^Lesson 2 of \d+$/)).toBeVisible();
    await expect(title).not.toHaveText(lessonTitle);

    await lessonNav.getByRole('link', { name: /^Previous:/ }).click();
    await expect(title).toHaveText(lessonTitle);

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL('/auth/login');
    // The session has ended on the server, not only left the screen.
    await page.goto('/study');
    await expect(page).toHaveURL('/auth/login');
});
