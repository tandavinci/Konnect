import { useState, useEffect } from 'react';
import { Tabs, Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, TouchableOpacity } from 'react-native';
import { useAuth, needsInterestPicker } from '../../src/context/AuthContext';
import { api } from '../../src/lib/api';
import { subscribeSocket } from '../../src/lib/socket';
import { showLocalNotification } from '../../src/lib/notifications';
import { Fonts } from '../../src/constants/theme';
import { useTheme } from '../../src/context/ThemeContext';
import { SkeletonRows } from '../../src/components/Skeleton';

function NotificationBell() {
  const { colors } = useTheme();
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  useEffect(() => { loadUnread(); }, []);

  // Attach the listener each time the socket (re)connects. Reading getSocket() once at mount
  // missed the socket whenever it connected after this component rendered.
  useEffect(() => {
    let attached: any = null;
    const onNotification = (notif: any) => {
      setUnread((prev) => prev + 1);
      // Show local push notification when app is open
      showLocalNotification(notif.title, notif.body || '');
    };
    const unsubscribe = subscribeSocket((socket) => {
      if (attached) { attached.off('notification', onNotification); attached = null; }
      if (socket) {
        socket.on('notification', onNotification);
        attached = socket;
        loadUnread(); // catch up on anything missed while disconnected
      }
    });
    return () => {
      unsubscribe();
      if (attached) attached.off('notification', onNotification);
    };
  }, []);
  async function loadUnread() {
    try {
      const data = await api.getUnreadCount();
      setUnread(data.unread_count);
    } catch {}
  }

  return (
    <TouchableOpacity
      onPress={() => router.push('/notifications')}
      style={{ marginRight: 16, position: 'relative' }}
    >
      <Ionicons name="notifications-outline" size={24} color={colors.text} />
      {unread > 0 && (
        <View style={{
          position: 'absolute', top: -4, right: -6,
          backgroundColor: colors.primary,
          borderRadius: 8, minWidth: 16, height: 16,
          justifyContent: 'center', alignItems: 'center',
          paddingHorizontal: 3,
        }}>
          <Text style={{ color: colors.onPrimary, fontSize: 9, fontFamily: Fonts.uiBold }}>
            {unread > 9 ? '9+' : unread}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <SkeletonRows />
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }
  if (needsInterestPicker(user)) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.link,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontFamily: Fonts.uiMedium, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
          borderTopWidth: 1,
        },
        headerStyle: {
          backgroundColor: colors.bg,
        },
        headerTitleStyle: { fontFamily: Fonts.displayBold },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        headerRight: () => <NotificationBell />,
      }}
    >
      <Tabs.Screen
        name="feed"
        options={{
          title: 'Feed',
          tabBarIcon: ({ color, size }) => <Ionicons name="flame-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Jobs',
          tabBarIcon: ({ color, size }) => <Ionicons name="briefcase-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="make"
        options={{
          title: 'Make',
          tabBarIcon: ({ color, size }) => <Ionicons name="film-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'Messages',
          tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color as string} />,
        }}
      />
      {/* Discover moved behind the search icon on the Feed header. The route stays, the tab is hidden. */}
      <Tabs.Screen name="discover" options={{ href: null, title: 'Discover' }} />
    </Tabs>
  );
}

