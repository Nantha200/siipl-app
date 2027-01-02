import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Icon } from '../components';
import { DefaultTheme, LinkingOptions, NavigationContainer, Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from '../theme';
import type { RootScreenName, RootStackParamList } from '../types/navigation';
import { restorePersistedSession, sessionStore } from '../api/auth';
import { getRoleLandingRoute, normalizeUserRole } from '../utils/pmsAccess';
import { hasCompletedOnboarding } from '../utils/onboardingStorage';
import { headerOptions } from './options';
import { SCREENS } from './routes';
import { TabNavigator } from './TabNavigator';
import { PmsTabNavigator } from './PmsTabNavigator';

function CurvedAdminHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: '#17365D',
        paddingTop: Math.max(insets.top, 28) + 10,
        paddingBottom: 16,
        paddingHorizontal: 16,
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}>
      <Pressable
        onPress={onBack}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 999,
          backgroundColor: 'rgba(255,255,255,0.16)',
        }}>
        <Icon name="chevronLeft" size={16} color="#FFFFFF" />
        <AppText variant="caption" color="#FFFFFF" style={{ fontWeight: '700', fontSize: 13 }}>
          Back
        </AppText>
      </Pressable>
      <AppText
        variant="h2"
        color="#FFFFFF"
        numberOfLines={1}
        style={{ flex: 1, fontSize: 19, fontWeight: '800' }}>
        {title}
      </AppText>
    </View>
  );
}

const Stack = createNativeStackNavigator<RootStackParamList>();

const theme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.pageBg,
    card: colors.white,
    text: colors.ink,
    border: colors.border,
    notification: colors.primary,
  },
};

const linking: LinkingOptions<RootStackParamList> = {
  prefixes: [
    'siipl://',
    'https://infonest.co.in',
    'https://pms.santhoshinfinityinfra.com',
    'https://santhoshinfinityinfra.com',
  ],
  config: {
    screens: {
      MyTenancy: {
        path: 'tenant-application-invitations/:action?',
        parse: {
          invitationToken: (token: string) => token,
          token: (token: string) => token,
        },
        stringify: {
          invitationToken: (token: string) => token,
        },
      },
    },
  },
  getStateFromPath: (path, options) => {
    const [cleanPath, queryString = ''] = path.split('?');
    if (
      cleanPath.includes('tenant-application-invitations') ||
      cleanPath.includes('my-tenancy')
    ) {
      const params: Record<string, string> = {};
      queryString.split('&').forEach(pair => {
        if (!pair) return;
        const [rawKey, rawVal = ''] = pair.split('=');
        const key = decodeURIComponent(rawKey);
        const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
        if (key === 'token' || key === 'invitationToken') {
          params.invitationToken = val;
        } else if (key === 'invitationId') {
          params.invitationId = val;
        }
      });
      return {
        routes: [{ name: 'MyTenancy', params }],
      };
    }
    return undefined;
  },
};

export function RootNavigator() {
  const [session, setSession] = React.useState(sessionStore.getSession());
  const [isRestored, setIsRestored] = React.useState(false);

  React.useEffect(() => {
    let mounted = true;
    const timeoutId = setTimeout(() => {
      if (mounted) {
        setSession(sessionStore.getSession());
        setIsRestored(true);
      }
    }, 2500);

    restorePersistedSession()
      .catch(() => false)
      .finally(() => {
        clearTimeout(timeoutId);
        if (mounted) {
          setSession(sessionStore.getSession());
          setIsRestored(true);
        }
      });

    const unsubscribe = sessionStore.subscribe(nextSession => {
      if (mounted) setSession(nextSession);
    });
    return () => {
      mounted = false;
      clearTimeout(timeoutId);
      unsubscribe();
    };
  }, []);

  const stackScreens = React.useMemo(
    () =>
      (Object.keys(SCREENS) as RootScreenName[]).map(name => (
        <Stack.Screen
          key={name}
          name={name}
          component={SCREENS[name].component}
          options={({ route, navigation }) => {
            const isAdminNavyHeader =
              name.startsWith('Admin') || String(name) === 'VisitManagement';
            const isNavyHeader =
              name === 'Enquiry' ||
              name === 'MyVisits' ||
              name === 'RentDetail' ||
              isAdminNavyHeader;
            const resolvedTitle =
              SCREENS[name].headerTitle?.(route.params) ?? SCREENS[name].title;
            return {
              headerShown: name !== 'Onboarding' && name !== 'Legal' && name !== 'MyTenancy' && name !== 'SiteVisit' && name !== 'Testimonials' && name !== 'Enquiry' && name !== 'RentDetail' && name !== 'MyVisits' && name !== 'RentalSubmit' && name !== 'AdminProperties' && name !== 'AdminPropertyReviewTracker' && name !== 'AdminCustomerViewingTracker' && name !== 'AdminStaff' && name !== 'AdminVisits' && name !== 'AdminForms',
              title: resolvedTitle,
              ...(isAdminNavyHeader
                ? {
                  header: () => (
                    <CurvedAdminHeader
                      title={resolvedTitle}
                      onBack={() => navigation.goBack()}
                    />
                  ),
                }
                : isNavyHeader
                  ? {
                    headerStyle: { backgroundColor: '#17365D' },
                    headerTintColor: '#FFFFFF',
                    headerTitleStyle: { color: '#FFFFFF', fontWeight: '800' as const },
                    headerShadowVisible: false,
                  }
                  : {}),
            };
          }}
        />
      )),
    [],
  );

  const [onboardingChecked, setOnboardingChecked] = React.useState(false);
  const [onboardingDone, setOnboardingDone] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    hasCompletedOnboarding()
      .then(done => {
        if (active) {
          setOnboardingDone(done);
          setOnboardingChecked(true);
        }
      })
      .catch(() => {
        if (active) setOnboardingChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isRestored || (!session && !onboardingChecked)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.pageBg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const normalizedRole = normalizeUserRole(session?.user);
  const initialRoute = session
    ? getRoleLandingRoute(normalizedRole).name
    : onboardingDone
      ? 'AuthPortal'
      : 'Onboarding';

  return (
    <NavigationContainer theme={theme} linking={linking}>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{ ...headerOptions, headerBackTitle: 'Back' }}>
        <Stack.Screen name="Tabs" component={TabNavigator} options={{ headerShown: false }} />
        <Stack.Screen name="PmsAdminTabs" component={PmsTabNavigator} options={{ headerShown: false }} />
        <Stack.Screen name="PmsStaffTabs" component={PmsTabNavigator} options={{ headerShown: false }} />
        {stackScreens}
      </Stack.Navigator>
    </NavigationContainer>
  );
}