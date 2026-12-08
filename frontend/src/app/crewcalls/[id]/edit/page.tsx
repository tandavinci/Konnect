'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, CrewCall, CrewCallInput } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from '@/context/AuthContext';
import { SkeletonRows } from '@/components/Skeleton';
import ErrorState from '@/components/ErrorState';
import EmptyState from '@/components/EmptyState';
import RequireAuth from '@/components/RequireAuth';
import CrewCallForm from '@/components/CrewCallForm';
import { useCrafts } from '@/components/CraftSelect';

export default function EditCrewCallPage() {
  return (
    <RequireAuth what="edit a crew call">
      <EditCrewCall />
    </RequireAuth>
  );
}

function EditCrewCall() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const crafts = useCrafts();
  const [call, setCall] = useState<CrewCall | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setCall(await api.getCrewCall(id));
    } catch (err) {
      setError(errorText(err, "Couldn't load this crew call. Try again."));
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function submit(input: CrewCallInput) {
    await api.updateCrewCall(id, input);
    router.push(`/crewcalls/${id}`);
  }

  let body: React.ReactNode;
  if (loading || crafts.loading) {
    body = <SkeletonRows count={4} label="Loading the form" />;
  } else if (error) {
    body = <ErrorState message={error} onRetry={load} />;
  } else if (crafts.error || !crafts.departments) {
    body = <ErrorState message={crafts.error || "Couldn't load the craft list. Try again."} onRetry={crafts.reload} />;
  } else if (!call || call.poster_id !== user?.id) {
    body = (
      <EmptyState
        title="Only the poster can edit this call."
        action={<Link href={`/crewcalls/${id}`}><button className="btn-secondary">Back to the call</button></Link>}
      />
    );
  } else if (call.status !== 'OPEN') {
    body = (
      <EmptyState
        title="This call is closed."
        help="Only open calls can be edited."
        action={<Link href={`/crewcalls/${id}`}><button className="btn-secondary">Back to the call</button></Link>}
      />
    );
  } else {
    body = (
      <CrewCallForm crafts={crafts.departments} initial={call} submitLabel="Save changes" onSubmit={submit} onCancel={() => router.push(`/crewcalls/${id}`)} />
    );
  }

  return (
    <div className="container page">
      <header className="page-head">
        <h1>Edit crew call</h1>
        <Link href={`/crewcalls/${id}`} className="btn-link">Back to the call</Link>
      </header>
      {body}
    </div>
  );
}
