import React from 'react';
import { ActivityIndicator, View } from 'react-native';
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
          options={({ route }) => {
            const isNavyHeader = name === 'Enquiry' || name === 'MyVisits' || name === 'RentDetail';
            return {
              headerShown: name !== 'Onboarding' && name !== 'Legal' && name !== 'MyTenancy' && name !== 'SiteVisit' && name !== 'Testimonials' && name !== 'Enquiry' && name !== 'RentDetail' && name !== 'MyVisits' && name !== 'RentalSubmit',
              title: SCREENS[name].headerTitle?.(route.params) ?? SCREENS[name].title,
              ...(isNavyHeader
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