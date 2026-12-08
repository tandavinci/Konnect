import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { SkeletonRows } from '../src/components/Skeleton';

export default function Index() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SkeletonRows />;
  }

  if (user) {
    return <Redirect href="/(tabs)/feed" />;
  }

  return <Redirect href="/(auth)/login" />;
}

