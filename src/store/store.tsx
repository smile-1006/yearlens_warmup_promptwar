import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import type {
  YearRecord,
  Correction,
  InsightsResult,
  PlanResult,
  StoryResult,
  ChatTurn,
  Session,
  PrivacyMode,
} from '../lib/types';
import {
  getSession,
  loadJSON,
  saveJSON,
  userKey,
  clearAllForUser,
  getPrivacyMode,
  savePrivacyMode,
} from '../lib/storage';
import { parseCsv } from '../lib/csv';
import { publicRecords as getPublicRecords, filterRecordsByPrivacy } from '../lib/privacy';
import { localInsights, localPlan } from '../lib/localEngine';

interface Store {
  session: Session | null;
  setSession: (s: Session | null) => void;
  records: YearRecord[];
  visibleRecords: YearRecord[];
  publicRecordsList: YearRecord[];
  privateCount: number;
  recordById: ReadonlyMap<string, YearRecord>;
  setRecords: (r: YearRecord[]) => void;
  privacyMode: PrivacyMode;
  setPrivacyMode: (m: PrivacyMode) => void;
  togglePrivacyMode: () => void;
  corrections: Correction[];
  setCorrections: (c: Correction[]) => void;
  insights: InsightsResult | null;
  setInsights: (i: InsightsResult | null) => void;
  plan: PlanResult | null;
  setPlan: (p: PlanResult | null) => void;
  stories: StoryResult[];
  setStories: (s: StoryResult[]) => void;
  chat: ChatTurn[];
  setChat: (c: ChatTurn[]) => void;
  lastQuestion: string;
  setLastQuestion: (q: string) => void;
  seeding: boolean;
  clearAllData: () => void;
  onDataChanged: () => void;
}

const Ctx = createContext<Store | null>(null);

export const SAMPLE_CSV_FILENAME = 'yearwise_sample_2026.csv';

export function getSampleCsvUrl(): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sample/${SAMPLE_CSV_FILENAME}`;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<Session | null>(() => getSession());
  const [records, setRecordsState] = useState<YearRecord[]>([]);
  const [privacyMode, setPrivacyModeState] = useState<PrivacyMode>('private');
  const [corrections, setCorrectionsState] = useState<Correction[]>([]);
  const [insights, setInsightsState] = useState<InsightsResult | null>(null);
  const [plan, setPlanState] = useState<PlanResult | null>(null);
  const [stories, setStoriesState] = useState<StoryResult[]>([]);
  const [chat, setChatState] = useState<ChatTurn[]>([]);
  const [lastQuestion, setLastQuestionState] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [version, setVersion] = useState(0);
  const seedingRef = useRef<string | null>(null);

  const onDataChanged = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!session) {
      setRecordsState([]);
      setPrivacyModeState('private');
      setCorrectionsState([]);
      setInsightsState(null);
      setPlanState(null);
      setStoriesState([]);
      setChatState([]);
      setLastQuestionState('');
      seedingRef.current = null;
      return;
    }

    const hash = session.userHash;
    const loadedRecords = loadJSON<YearRecord[]>('records', [], hash);
    const loadedCorrections = loadJSON<Correction[]>('corrections', [], hash);
    const loadedInsights = loadJSON<InsightsResult | null>('insights', null, hash);
    const loadedPlan = loadJSON<PlanResult | null>('plan', null, hash);
    const loadedStories = loadJSON<StoryResult[]>('stories', [], hash);
    const loadedChat = loadJSON<ChatTurn[]>('chat', [], hash);
    const loadedLastQ = loadJSON<string>('lastQuestion', '', hash);
    const loadedPrivacy = getPrivacyMode(hash);
    const cleared = loadJSON<boolean>('dataCleared', false, hash);

    setRecordsState(loadedRecords);
    setPrivacyModeState(loadedPrivacy);
    setCorrectionsState(loadedCorrections);
    setInsightsState(loadedInsights);
    setPlanState(loadedPlan);
    setStoriesState(loadedStories);
    setChatState(loadedChat);
    setLastQuestionState(loadedLastQ);

    // Auto-seed the 318-row sample dataset once for fresh accounts so all views work immediately.
    if (loadedRecords.length === 0 && !cleared && seedingRef.current !== hash) {
      seedingRef.current = hash;
      let cancelled = false;
      setSeeding(true);
      fetch(getSampleCsvUrl())
        .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
        .then((text) => {
          if (cancelled) return;
          const parsed = parseCsv(text, SAMPLE_CSV_FILENAME);
          if (parsed.records.length === 0) return;
          const initialInsights = localInsights({ records: parsed.records, corrections: [] });
          const initialPlan = localPlan(parsed.records, [], initialInsights.insights);
          saveJSON('records', parsed.records, hash);
          saveJSON('insights', initialInsights, hash);
          saveJSON('plan', initialPlan, hash);
          setRecordsState(parsed.records);
          setInsightsState(initialInsights);
          setPlanState(initialPlan);
        })
        .catch(() => {
          // Graceful fallback: user can manually upload or click "Load sample data".
        })
        .finally(() => {
          if (!cancelled) setSeeding(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [session, version]);

  const setSession = useCallback((s: Session | null) => {
    setSessionState(s);
  }, []);

  const setRecords = useCallback((v: YearRecord[]) => {
    setRecordsState(v);
    saveJSON('records', v);
    if (v.length > 0) saveJSON('dataCleared', false);
  }, []);

  const setPrivacyMode = useCallback((m: PrivacyMode) => {
    setPrivacyModeState(m);
    savePrivacyMode(m);
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyModeState((prev) => {
      const next: PrivacyMode = prev === 'private' ? 'shareable' : 'private';
      savePrivacyMode(next);
      return next;
    });
  }, []);

  const setCorrections = useCallback((v: Correction[]) => {
    setCorrectionsState(v);
    saveJSON('corrections', v);
  }, []);

  const setInsights = useCallback((v: InsightsResult | null) => {
    setInsightsState(v);
    saveJSON('insights', v);
  }, []);

  const setPlan = useCallback((v: PlanResult | null) => {
    setPlanState(v);
    saveJSON('plan', v);
  }, []);

  const setStories = useCallback((v: StoryResult[]) => {
    setStoriesState(v);
    saveJSON('stories', v);
  }, []);

  const setChat = useCallback((v: ChatTurn[]) => {
    setChatState(v);
    saveJSON('chat', v);
  }, []);

  const setLastQuestion = useCallback((v: string) => {
    setLastQuestionState(v);
    saveJSON('lastQuestion', v);
  }, []);

  const clearAllData = useCallback(() => {
    if (session) {
      clearAllForUser(session.userHash);
      saveJSON('dataCleared', true, session.userHash);
    }
    setVersion((v) => v + 1);
  }, [session]);

  const publicRecordsList = useMemo(() => getPublicRecords(records), [records]);
  const visibleRecords = useMemo(
    () => filterRecordsByPrivacy(records, privacyMode),
    [records, privacyMode]
  );
  const privateCount = records.length - publicRecordsList.length;

  const recordById = useMemo(() => {
    const map = new Map<string, YearRecord>();
    for (const r of records) map.set(r.id, r);
    return map;
  }, [records]);

  const value = useMemo<Store>(
    () => ({
      session,
      setSession,
      records,
      visibleRecords,
      publicRecordsList,
      privateCount,
      recordById,
      setRecords,
      privacyMode,
      setPrivacyMode,
      togglePrivacyMode,
      corrections,
      setCorrections,
      insights,
      setInsights,
      plan,
      setPlan,
      stories,
      setStories,
      chat,
      setChat,
      lastQuestion,
      setLastQuestion,
      seeding,
      clearAllData,
      onDataChanged,
    }),
    [
      session,
      setSession,
      records,
      visibleRecords,
      publicRecordsList,
      privateCount,
      recordById,
      setRecords,
      privacyMode,
      setPrivacyMode,
      togglePrivacyMode,
      corrections,
      setCorrections,
      insights,
      setInsights,
      plan,
      setPlan,
      stories,
      setStories,
      chat,
      setChat,
      lastQuestion,
      setLastQuestion,
      seeding,
      clearAllData,
      onDataChanged,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}

export { userKey };
