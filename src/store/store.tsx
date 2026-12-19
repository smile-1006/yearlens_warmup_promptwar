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
  CsvDataset,
  CategoryMappingRule,
  DataDictionaryEntry,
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
import {
  parseCsv,
  parseCategoryMappingCsv,
  parseDataDictionaryCsv,
  BUNDLED_CSVS,
  MASTER_CSV_FILENAME,
  MAPPING_CSV_FILENAME,
  DICTIONARY_CSV_FILENAME,
  fetchCsvText,
} from '../lib/csv';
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
  datasets: CsvDataset[];
  activeCsvId: string;
  activeDataset: CsvDataset | null;
  setActiveCsvId: (id: string) => void;
  addCsvDataset: (ds: CsvDataset) => void;
  categoryMappingRules: CategoryMappingRule[];
  dataDictionary: DataDictionaryEntry[];
  clearAllData: () => void;
  onDataChanged: () => void;
}

const Ctx = createContext<Store | null>(null);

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
  const [datasets, setDatasets] = useState<CsvDataset[]>([]);
  const [activeCsvId, setActiveCsvIdState] = useState<string>(MASTER_CSV_FILENAME);
  const [categoryMappingRules, setCategoryMappingRules] = useState<CategoryMappingRule[]>([]);
  const [dataDictionary, setDataDictionary] = useState<DataDictionaryEntry[]>([]);
  const [version, setVersion] = useState(0);
  const seedingRef = useRef<string | null>(null);

  const onDataChanged = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!session) {
      setRecordsState([]);
      setDatasets([]);
      setActiveCsvIdState(MASTER_CSV_FILENAME);
      setCategoryMappingRules([]);
      setDataDictionary([]);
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
    const loadedCorrections = loadJSON<Correction[]>('corrections', [], hash);
    const loadedStories = loadJSON<StoryResult[]>('stories', [], hash);
    const loadedChat = loadJSON<ChatTurn[]>('chat', [], hash);
    const loadedLastQ = loadJSON<string>('lastQuestion', '', hash);
    const loadedPrivacy = getPrivacyMode(hash);
    const savedActiveId = loadJSON<string>('activeCsvId', MASTER_CSV_FILENAME, hash);
    const customDatasets = loadJSON<CsvDataset[]>('customDatasets', [], hash);

    setPrivacyModeState(loadedPrivacy);
    setCorrectionsState(loadedCorrections);
    setStoriesState(loadedStories);
    setChatState(loadedChat);
    setLastQuestionState(loadedLastQ);
    setActiveCsvIdState(savedActiveId);

    if (seedingRef.current !== hash) {
      seedingRef.current = hash;
      let cancelled = false;
      setSeeding(true);

      Promise.all(
        BUNDLED_CSVS.map(async (meta) => {
          const text = await fetchCsvText(meta.filename);
          return { meta, text };
        })
      )
        .then((rawFiles) => {
          if (cancelled) return;
          const mapFile = rawFiles.find((f) => f.meta.filename === MAPPING_CSV_FILENAME);
          const dictFile = rawFiles.find((f) => f.meta.filename === DICTIONARY_CSV_FILENAME);
          const rules = mapFile ? parseCategoryMappingCsv(mapFile.text) : [];
          const dict = dictFile ? parseDataDictionaryCsv(dictFile.text) : [];
          setCategoryMappingRules(rules);
          setDataDictionary(dict);

          const bundledDatasets: CsvDataset[] = rawFiles.map(({ meta, text }) => {
            if (meta.kind === 'mapping') {
              return {
                id: meta.id,
                filename: meta.filename,
                title: meta.title,
                kind: 'mapping',
                description: meta.description,
                bundled: true,
                records: [],
                mappingRules: rules,
                added: rules.length,
                skipped: 0,
                badDates: 0,
              };
            }
            if (meta.kind === 'dictionary') {
              return {
                id: meta.id,
                filename: meta.filename,
                title: meta.title,
                kind: 'dictionary',
                description: meta.description,
                bundled: true,
                records: [],
                dictionaryEntries: dict,
                added: dict.length,
                skipped: 0,
                badDates: 0,
              };
            }
            const parsed = parseCsv(text, meta.filename, rules);
            return {
              id: meta.id,
              filename: meta.filename,
              title: meta.title,
              kind: 'ledger',
              description: meta.description,
              bundled: true,
              records: parsed.records,
              added: parsed.added,
              skipped: parsed.skipped,
              badDates: parsed.badDates,
            };
          });

          const merged = [...bundledDatasets, ...customDatasets];
          setDatasets(merged);
          const active = merged.find((d) => d.id === savedActiveId) ?? bundledDatasets[0];
          if (active) {
            setActiveCsvIdState(active.id);
            setRecordsState(active.records);
            if (active.records.length > 0) {
              const initialInsights = localInsights({ records: active.records, corrections: loadedCorrections });
              const initialPlan = localPlan(active.records, loadedCorrections, initialInsights.insights);
              setInsightsState(initialInsights);
              setPlanState(initialPlan);
            }
          }
        })
        .catch(() => {
          // Graceful fallback if bundled files cannot be fetched.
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

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeCsvId) ?? null,
    [datasets, activeCsvId]
  );

  const setActiveCsvId = useCallback(
    (id: string) => {
      setActiveCsvIdState(id);
      saveJSON('activeCsvId', id);
      const target = datasets.find((d) => d.id === id);
      if (target) {
        setRecordsState(target.records);
        if (target.records.length > 0) {
          const nextInsights = localInsights({ records: target.records, corrections });
          const nextPlan = localPlan(target.records, corrections, nextInsights.insights);
          setInsightsState(nextInsights);
          setPlanState(nextPlan);
        } else {
          setInsightsState(null);
          setPlanState(null);
        }
      }
    },
    [datasets, corrections]
  );

  const addCsvDataset = useCallback(
    (ds: CsvDataset) => {
      setDatasets((prev) => {
        const idx = prev.findIndex((d) => d.id === ds.id);
        const next = idx >= 0 ? prev.map((d) => (d.id === ds.id ? ds : d)) : [...prev, ds];
        saveJSON('customDatasets', next.filter((d) => !d.bundled));
        return next;
      });
      setActiveCsvIdState(ds.id);
      saveJSON('activeCsvId', ds.id);
      setRecordsState(ds.records);
      if (ds.records.length > 0) {
        const nextInsights = localInsights({ records: ds.records, corrections });
        const nextPlan = localPlan(ds.records, corrections, nextInsights.insights);
        setInsightsState(nextInsights);
        setPlanState(nextPlan);
      }
    },
    [corrections]
  );

  const setRecords = useCallback(
    (v: YearRecord[]) => {
      setRecordsState(v);
      setDatasets((prev) => {
        const next = prev.map((d) => (d.id === activeCsvId ? { ...d, records: v } : d));
        saveJSON('customDatasets', next.filter((d) => !d.bundled));
        return next;
      });
      if (v.length > 0) {
        saveJSON('dataCleared', false);
        const nextInsights = localInsights({ records: v, corrections });
        const nextPlan = localPlan(v, corrections, nextInsights.insights);
        setInsightsState(nextInsights);
        setPlanState(nextPlan);
      }
    },
    [activeCsvId, corrections]
  );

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
      datasets,
      activeCsvId,
      activeDataset,
      setActiveCsvId,
      addCsvDataset,
      categoryMappingRules,
      dataDictionary,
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
      datasets,
      activeCsvId,
      activeDataset,
      setActiveCsvId,
      addCsvDataset,
      categoryMappingRules,
      dataDictionary,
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
