import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkX,
  BookOpen,
  Compass,
  Download,
  HardDrive,
  Layers,
  Moon,
  Search,
  Sun,
  Upload,
} from 'lucide-react';
import {
  AppView,
  AttemptRecord,
  ChapterBundle,
  createDefaultStudyState,
  createEmptyAttempt,
  CurriculumItem,
  ExerciseItem,
  StudyState,
} from './types';
import {
  exportStateAsDownload,
  loadInitialStudyState,
  parseImportedState,
  persistStudyState,
  probeSyncServer,
} from './lib/storage';
import { StudyWorkspace } from './components/StudyWorkspace';
import { QuestionBankView } from './components/QuestionBankView';
import { WrongBookView } from './components/WrongBookView';
import { DashboardHome } from './components/DashboardHome';
import { SearchModal } from './components/SearchModal';

function parseHashRoute(): { view: AppView; chapterId?: string } {
  const h = window.location.hash.replace(/^#/, '');
  if (h.startsWith('/chapter/')) {
    return { view: 'study', chapterId: decodeURIComponent(h.slice('/chapter/'.length)) };
  }
  if (h === '/bank') return { view: 'bank' };
  if (h === '/wrongbook') return { view: 'wrongbook' };
  if (h === '/overview') return { view: 'overview' };
  return { view: 'study' };
}

export function App() {
  const [curriculum, setCurriculum] = useState<CurriculumItem[]>([]);
  const [allExercises, setAllExercises] = useState<ExerciseItem[]>([]);
  const [studyState, setStudyState] = useState<StudyState>(() => createDefaultStudyState());
  const [stateReady, setStateReady] = useState<boolean>(false);
  const [serverConnected, setServerConnected] = useState<boolean>(false);
  const [fileHandle, setFileHandle] = useState<FileSystemFileHandle | null>(null);
  const [syncNotice, setSyncNotice] = useState<string>('');

  const [view, setView] = useState<AppView>(() => parseHashRoute().view);
  const [activeChapterId, setActiveChapterId] = useState<string>(
    () => parseHashRoute().chapterId || '00'
  );
  const [chapterBundle, setChapterBundle] = useState<ChapterBundle | null>(null);
  const [chapterLoading, setChapterLoading] = useState<boolean>(true);
  const [chapterError, setChapterError] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [backupMenuOpen, setBackupMenuOpen] = useState<boolean>(false);

  const importInputRef = useRef<HTMLInputElement>(null);
  const backupMenuRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const skipInitialPersistRef = useRef<boolean>(true);
  const exercisesLoadedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!backupMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (backupMenuRef.current && !backupMenuRef.current.contains(e.target as Node)) {
        setBackupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [backupMenuOpen]);

  // Sync HTML dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', studyState.uiPrefs.theme === 'dark');
  }, [studyState.uiPrefs.theme]);

  // Global Ctrl+K search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Hash navigation listener
  useEffect(() => {
    const onHash = () => {
      const r = parseHashRoute();
      setView(r.view);
      if (r.chapterId) setActiveChapterId(r.chapterId);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const loadAllExercises = useCallback(() => {
    if (exercisesLoadedRef.current) return;
    exercisesLoadedRef.current = true;
    fetch('./data/exercises_all.json')
      .then((r) => r.json() as Promise<ExerciseItem[]>)
      .then((exs) => setAllExercises(exs))
      .catch(() => {
        exercisesLoadedRef.current = false;
      });
  }, []);

  // Load lightweight curriculum + user state immediately on boot (defer 538KB exercises_all.json)
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('./data/curriculum.json').then((r) => r.json() as Promise<CurriculumItem[]>),
      loadInitialStudyState(),
    ])
      .then(([cur, init]) => {
        if (!alive) return;
        setCurriculum(cur);
        setStudyState(init.state);
        setServerConnected(init.serverConnected);
        setStateReady(true);

        const hashRoute = parseHashRoute();
        if (hashRoute.chapterId) {
          setActiveChapterId(hashRoute.chapterId);
        } else if (init.state.lastChapterId) {
          setActiveChapterId(init.state.lastChapterId);
        }
      })
      .catch((err) => {
        if (!alive) return;
        setChapterError(String(err));
        setChapterLoading(false);
      });

    return () => {
      alive = false;
    };
  }, []);

  // Load full 353-exercise catalog on demand (bank/wrongbook/overview/search) or once idle after boot
  useEffect(() => {
    if (view !== 'study' || searchOpen) {
      loadAllExercises();
      return;
    }
    const timer = window.setTimeout(loadAllExercises, 1800);
    return () => window.clearTimeout(timer);
  }, [view, searchOpen, loadAllExercises]);

  // Fetch active chapter bundle whenever activeChapterId changes
  useEffect(() => {
    if (!activeChapterId) return;
    let alive = true;
    setChapterLoading(true);
    setChapterError('');

    fetch(`./data/chapters/${encodeURIComponent(activeChapterId)}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ChapterBundle>;
      })
      .then((data) => {
        if (!alive) return;
        setChapterBundle(data);
        setChapterLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setChapterError(String(err));
        setChapterLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [activeChapterId]);

  // Persist StudyState on change (debounced for rapid typing)
  useEffect(() => {
    if (!stateReady) return;
    if (skipInitialPersistRef.current) {
      skipInitialPersistRef.current = false;
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      persistStudyState(studyState, serverConnected, fileHandle).then((ok) => {
        if (!ok && serverConnected) {
          setServerConnected(false);
        }
      });
    }, 320);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [studyState, stateReady, serverConnected, fileHandle]);

  const navigateChapter = useCallback((sectionId: string) => {
    setView('study');
    setActiveChapterId(sectionId);
    window.location.hash = `#/chapter/${sectionId}`;
    setStudyState((prev) => ({
      ...prev,
      lastChapterId: sectionId,
      chapterStatus: {
        ...prev.chapterStatus,
        [sectionId]: prev.chapterStatus[sectionId] === 'done' ? 'done' : 'reading',
      },
      updatedAt: Date.now(),
    }));
  }, []);

  const navigateView = (nextView: AppView) => {
    setView(nextView);
    if (nextView === 'study') {
      window.location.hash = `#/chapter/${activeChapterId}`;
    } else {
      window.location.hash = `#/${nextView}`;
    }
  };

  const updateAttempt = useCallback(
    (exerciseId: string, updater: (prev: AttemptRecord) => AttemptRecord) => {
      setStudyState((prev) => {
        const cur = prev.attempts[exerciseId] ?? createEmptyAttempt();
        return {
          ...prev,
          updatedAt: Date.now(),
          attempts: {
            ...prev.attempts,
            [exerciseId]: updater(cur),
          },
        };
      });
    },
    []
  );

  const toggleChapterDone = useCallback((sectionId: string) => {
    setStudyState((prev) => {
      const next = prev.chapterStatus[sectionId] === 'done' ? 'reading' : 'done';
      return {
        ...prev,
        updatedAt: Date.now(),
        chapterStatus: { ...prev.chapterStatus, [sectionId]: next },
      };
    });
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setStudyState((p) => ({
      ...p,
      uiPrefs: { ...p.uiPrefs, sidebarOpen: !p.uiPrefs.sidebarOpen },
    }));
  }, []);

  const handleTogglePractice = useCallback(() => {
    setStudyState((p) => ({
      ...p,
      uiPrefs: { ...p.uiPrefs, practiceOpen: !p.uiPrefs.practiceOpen },
    }));
  }, []);

  const handleResizePractice = useCallback((w: number) => {
    setStudyState((p) => ({
      ...p,
      uiPrefs: { ...p.uiPrefs, practiceWidth: w },
    }));
  }, []);

  const activeWrongCount = useMemo(() => {
    return Object.values(studyState.attempts).filter((r) => r.inWrongBook && !r.masteredAfterWrong)
      .length;
  }, [studyState.attempts]);

  const handleLinkLocalFile = async () => {
    const picker = (
      window as unknown as {
        showSaveFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle>;
      }
    ).showSaveFilePicker;
    if (!picker) {
      setSyncNotice('当前浏览器不支持文件直连，请使用下方 JSON 导出备份或本地同步服务端。');
      return;
    }
    try {
      const handle = await picker({
        suggestedName: 'linear-algebra-study-state.json',
        types: [{ description: 'JSON 学习记录', accept: { 'application/json': ['.json'] } }],
      });
      setFileHandle(handle);
      await persistStudyState(studyState, serverConnected, handle);
      setSyncNotice('已绑定本地 JSON 文件，后续做题将自动写入该文件。');
      setBackupMenuOpen(false);
    } catch {
      // User cancelled picker
    }
  };

  const handleReconnectServer = async () => {
    const { available } = await probeSyncServer();
    setServerConnected(available);
    setSyncNotice(
      available
        ? '已连接本地伴侣服务 (127.0.0.1:8765)，学习记录实时落盘。'
        : '未检测到本地伴侣服务，可运行「启动学习工作台.bat」开启硬盘落盘同步；当前已通过浏览器本地持久保存。'
    );
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const imported = parseImportedState(txt);
        setStudyState(imported);
        setSyncNotice('已成功导入备份文件并恢复进度与错题记录。');
        setBackupMenuOpen(false);
      } catch (err) {
        setSyncNotice(`导入失败：${err instanceof Error ? err.message : String(err)}`);
      }
    });
    e.target.value = '';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Compact Single-Line Masthead Header */}
      <header className="h-[var(--header-h)] shrink-0 px-3 sm:px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3 sm:gap-7 min-w-0 flex-1 h-full overflow-hidden">
          <button
            type="button"
            onClick={() => navigateView('study')}
            className="flex items-baseline gap-2 shrink-0 cursor-pointer group"
          >
            <span
              style={{ fontSize: '1.25rem', letterSpacing: '-0.03em' }}
              className="font-bold text-[var(--accent)] leading-none"
            >
              λ
            </span>
            <span
              style={{ fontSize: '1.1875rem', letterSpacing: '-0.03em' }}
              className="hidden sm:inline font-bold text-[var(--text-primary)] leading-none"
            >
              线性代数工作台
            </span>
          </button>

          <nav className="flex items-center gap-1 sm:gap-5 h-full min-w-0 overflow-x-auto">
            {(
              [
                ['study', '学练工作台', '学练', BookOpen],
                [
                  'wrongbook',
                  `错题本${activeWrongCount > 0 ? ` (${activeWrongCount})` : ''}`,
                  `错题${activeWrongCount > 0 ? `(${activeWrongCount})` : ''}`,
                  BookmarkX,
                ],
                ['bank', '353 真题库', '题库', Layers],
                ['overview', '学习概览', '概览', Compass],
              ] as [AppView, string, string, React.FC<{ className?: string }>][]
            ).map(([key, fullLabel, shortLabel, Icon]) => {
              const active = view === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateView(key)}
                  className={`h-full inline-flex items-center gap-1.5 px-1.5 sm:px-0.5 fs-ui font-medium whitespace-nowrap border-b-2 ui-transition cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] text-[var(--text-primary)] font-semibold'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="hidden sm:inline w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{fullLabel}</span>
                  <span className="sm:hidden">{shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="全局搜索（Ctrl + K）"
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--bg-subtle)] fs-ui text-[var(--text-secondary)] hover:text-[var(--text-primary)] ui-transition cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span className="hidden md:inline">搜索</span>
          </button>

          {/* Persistence / Backup Dropdown */}
          <div ref={backupMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setBackupMenuOpen((v) => !v)}
              title="数据持久化与备份"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md fs-ui font-medium ui-transition cursor-pointer ${
                serverConnected || fileHandle
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <HardDrive className="w-4 h-4" />
              <span className="hidden xl:inline">
                {serverConnected ? '硬盘同步' : fileHandle ? '文件直连' : '本地保存'}
              </span>
            </button>

            {backupMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl p-3.5 space-y-2.5 z-50">
                <div className="fs-ui text-[var(--text-secondary)] leading-relaxed">
                  {serverConnected
                    ? '已连接本地伴侣服务，做题记录与错题笔记实时保存在 sync_server/data/study_state.json。'
                    : '当前处于静态网页模式（进度已自动存入浏览器 IndexedDB），可导出 JSON 或关联本地文件长期备份。'}
                </div>

                {syncNotice && (
                  <div className="fs-ui px-2.5 py-1.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                    {syncNotice}
                  </div>
                )}

                <div className="pt-1 border-t border-[var(--border-subtle)] space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      exportStateAsDownload(studyState);
                      setBackupMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md hover:bg-[var(--bg-subtle)] fs-ui text-[var(--text-primary)] cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[var(--accent)]" />
                    导出学习与错题备份 (.json)
                  </button>

                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md hover:bg-[var(--bg-subtle)] fs-ui text-[var(--text-primary)] cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-[var(--accent)]" />
                    从备份文件恢复 (.json)
                  </button>

                  <button
                    type="button"
                    onClick={handleLinkLocalFile}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md hover:bg-[var(--bg-subtle)] fs-ui text-[var(--text-primary)] cursor-pointer"
                  >
                    <HardDrive className="w-4 h-4 text-[var(--success)]" />
                    绑定自动保存文件 (Edge/Chrome)
                  </button>

                  {!serverConnected && (
                    <button
                      type="button"
                      onClick={handleReconnectServer}
                      className="w-full text-left px-2.5 py-1.5 rounded-md fs-ui text-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      重连本地同步服务 (8765)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={() =>
              setStudyState((prev) => ({
                ...prev,
                updatedAt: Date.now(),
                uiPrefs: {
                  ...prev.uiPrefs,
                  theme: prev.uiPrefs.theme === 'dark' ? 'light' : 'dark',
                },
              }))
            }
            title={studyState.uiPrefs.theme === 'dark' ? '切换明亮模式' : '切换夜间专注模式'}
            className="p-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] ui-transition cursor-pointer"
          >
            {studyState.uiPrefs.theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content View */}
      <div className="flex-1 min-h-0">
        {view === 'study' && (
          <StudyWorkspace
            curriculum={curriculum}
            activeChapterId={activeChapterId}
            bundle={chapterBundle}
            loading={chapterLoading}
            loadError={chapterError}
            chapterStatus={studyState.chapterStatus}
            attempts={studyState.attempts}
            theme={studyState.uiPrefs.theme}
            sidebarOpen={studyState.uiPrefs.sidebarOpen}
            practiceOpen={studyState.uiPrefs.practiceOpen}
            practiceWidth={studyState.uiPrefs.practiceWidth}
            onToggleSidebar={handleToggleSidebar}
            onTogglePractice={handleTogglePractice}
            onResizePractice={handleResizePractice}
            onSelectChapter={navigateChapter}
            onToggleChapterDone={toggleChapterDone}
            onUpdateAttempt={updateAttempt}
          />
        )}

        {view === 'wrongbook' && (
          <WrongBookView
            curriculum={curriculum}
            exercises={allExercises}
            attempts={studyState.attempts}
            theme={studyState.uiPrefs.theme}
            onUpdateAttempt={updateAttempt}
            onJumpSection={navigateChapter}
          />
        )}

        {view === 'bank' && (
          <QuestionBankView
            curriculum={curriculum}
            exercises={allExercises}
            attempts={studyState.attempts}
            theme={studyState.uiPrefs.theme}
            onUpdateAttempt={updateAttempt}
            onJumpSection={navigateChapter}
          />
        )}

        {view === 'overview' && (
          <DashboardHome
            curriculum={curriculum}
            exercises={allExercises}
            chapterStatus={studyState.chapterStatus}
            attempts={studyState.attempts}
            lastChapterId={activeChapterId}
            onSelectChapter={navigateChapter}
            onOpenWrongBook={() => navigateView('wrongbook')}
            onOpenBank={() => navigateView('bank')}
          />
        )}
      </div>

      <SearchModal
        open={searchOpen}
        curriculum={curriculum}
        exercises={allExercises}
        onClose={() => setSearchOpen(false)}
        onSelectChapter={navigateChapter}
      />
    </div>
  );
}

export default App;
