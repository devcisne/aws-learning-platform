import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { STUDY_PATH } from '@/lib/paths';
import { requireUser } from '@/server/auth/request-session';

// The address of the site leads to the overview. The title stays the app's, in case the redirect is slow.
export const metadata: Metadata = { title: { absolute: 'AWS Learning Platform' } };

// The session is checked first, so a visitor without one is sent to the login page and not to a page that would send
// them there anyway.
const Home = async (): Promise<never> => {
    await requireUser();
    redirect(STUDY_PATH);
};

export default Home;
