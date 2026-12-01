import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { secretStore, StoredAuthSession } from '@/core/security';
import {
  AppSettings,
  appSettingsRepo,
  BusinessProfile,
  businessProfileRepo,
  DbAdapter,
  getDatabase,
} from '@/core/storage';

interface AppContextValue {
  ready: boolean;
  initError: string | null;
  db: DbAdapter | null;
  profile: BusinessProfile | null;
  settings: AppSettings | null;
  authSession: StoredAuthSession | null;
  refreshAppData: () => Promise<void>;
  updateAuthSession: (session: StoredAuthSession | null) => Promise<void>;
}

const AppContext = createContext<AppContextValue>({
  ready: false,
  initError: null,
  db: null,
  profile: null,
  settings: null,
  authSession: null,
  refreshAppData: async () => {},
  updateAuthSession: async () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [db, setDb] = useState<DbAdapter | null>(null);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [authSession, setAuthSession] = useState<StoredAuthSession | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const database = await getDatabase();
      const [loadedProfile, loadedSettings, loadedAuth] = await Promise.all([
        businessProfileRepo.get(database),
        appSettingsRepo.get(database),
        secretStore.getAuthSession(),
      ]);
      setDb(database);
      setProfile(loadedProfile);
      setSettings(loadedSettings);
      setAuthSession(loadedAuth);
      setInitError(null);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Failed to initialize local database.');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await loadAll();
    })();
    return () => {
      active = false;
    };
  }, [loadAll]);

  const updateAuthSession = useCallback(async (session: StoredAuthSession | null) => {
    if (session) {
      await secretStore.setAuthSession(session);
    } else {
      await secretStore.clearAuthSession();
    }
    setAuthSession(session);
  }, []);

  return (
    <AppContext.Provider
      value={{
        ready,
        initError,
        db,
        profile,
        settings,
        authSession,
        refreshAppData: loadAll,
        updateAuthSession,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  return useContext(AppContext);
}
