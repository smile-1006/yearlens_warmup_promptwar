import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { YearRecord, Correction, InsightsResult, PlanResult, StoryResult, ChatTurn, Session } from '../lib/types';
import { getSession, loadJSON, saveJSON, userKey, clearAllForUser } from '../lib/storage';

interface Store {
  session: Session | null;
  setSession: (s: Session | null) => void;
  records: YearRecord[];
  setRecords: (r: YearRecord[]) => void;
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
  clearAllData: () => void;
  onDataChanged: () => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<Session | null>(() => getSession());
  const [records, setRecordsState] = useState<YearRecord[]>([]);
  const [corrections, setCorrectionsState] = useState<Correction[]>([]);
  const [insights, setInsightsState] = useState<InsightsResult | null>(null);
  const [plan, setPlanState] = useState<PlanResult | null>(null);
  const [stories, setStoriesState] = useState<StoryResult[]>([]);
  const [chat, setChatState] = useState<ChatTurn[]>([]);
  const [lastQuestion, setLastQuestionState] = useState('');
  const [version, setVersion] = useState(0);

  const onDataChanged = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (session) {
      setRecordsState(loadJSON<YearRecord[]>('records', []));
      setCorrectionsState(loadJSON<Correction[]>('corrections', []));
      setInsightsState(loadJSON<InsightsResult | null>('insights', null));
      setPlanState(loadJSON<PlanResult | null>('plan', null));
      setStoriesState(loadJSON<StoryResult[]>('stories', []));
      setChatState(loadJSON<ChatTurn[]>('chat', []));
      setLastQuestionState(loadJSON<string>('lastQuestion', ''));
    } else {
      setRecordsState([]);
      setCorrectionsState([]);
      setInsightsState(null);
      setPlanState(null);
      setStoriesState([]);
      setChatState([]);
      setLastQuestionState('');
    }
  }, [session, version]);

  const setSession = useCallback((s: Session | null) => {
    setSessionState(s);
  }, []);

  const wrap = <T,>(key: string, setter: (v: T) => void): ((v: T) => void) =>
    (v: T) => { setter(v); saveJSON(key, v); };

  const value: Store = {
    session, setSession,
    records,
    setRecords: wrap('records', setRecordsState),
    corrections,
    setCorrections: wrap('corrections', setCorrectionsState),
    insights,
    setInsights: wrap('insights', setInsightsState),
    plan,
    setPlan: wrap('plan', setPlanState),
    stories,
    setStories: wrap('stories', setStoriesState),
    chat,
    setChat: wrap('chat', setChatState),
    lastQuestion,
    setLastQuestion: wrap('lastQuestion', setLastQuestionState),
    clearAllData: () => {
      if (session) clearAllForUser(session.userHash);
      setVersion((v) => v + 1);
    },
    onDataChanged,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}

export { userKey };
