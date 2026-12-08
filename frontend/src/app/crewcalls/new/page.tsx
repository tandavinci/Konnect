'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, CrewCallInput } from '@/lib/api';
import { SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import RequireAuth from '@/components/RequireAuth';
import CrewCallForm from '@/components/CrewCallForm';
import { useCrafts } from '@/components/CraftSelect';

export default function NewCrewCallPage() {
  return (
    <RequireAuth what="post a crew call">
      <NewCrewCall />
    </RequireAuth>
  );
}

function NewCrewCall() {
  const router = useRouter();
  const { departments, loading, error, reload } = useCrafts();

  async function submit(input: CrewCallInput) {
    const call = await api.createCrewCall(input);
    router.push(`/crewcalls/${call.id}`);
  }

  return (
    <div className="container page">
      <header className="page-head">
        <div>
          <h1>Post a crew call</h1>
          <p>Crew in range who are free on your dates get notified.</p>
        </div>
        <Link href="/crewcalls" className="btn-link">Back to crew calls</Link>
      </header>
      {loading ? (
        <SkeletonRows count={4} label="Loading the form" />
      ) : error || !departments ? (
        <ErrorState message={error || "Couldn't load the craft list. Try again."} onRetry={reload} />
      ) : (
        <CrewCallForm crafts={departments} submitLabel="Post crew call" onSubmit={submit} onCancel={() => router.push('/crewcalls')} />
      )}
    </div>
  );
}
