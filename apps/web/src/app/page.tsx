import Link from 'next/link';
import { AuthActions } from '@/components/auth-actions';

const Home = () => {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-start justify-center gap-6 p-6">
      <AuthActions />
      <h1 className="text-3xl font-semibold">AWS Learning Platform</h1>
      <p className="text-gray-600">
        Ticket 2 study structure is ready. Browse domains, topics, and lessons.
      </p>
      <Link
        href="/study"
        className="rounded bg-black px-4 py-2 text-white hover:bg-gray-800"
      >
        Go to Study
      </Link>
    </main>
  );
};

export default Home;
