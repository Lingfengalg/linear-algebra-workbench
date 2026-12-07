export interface SubTag {
  code: string;
  name: string;
}

export interface ExerciseItem {
  id: string;
  pdf_chapter: string;
  topic_code: string;
  topic_name: string;
  page_ex: number;
  page_sol: number;
  origin_ref: string;
  paper: string;
  ex_tags: string;
  sol_tags: string;
  stem_md: string;
  quick_answer_md: string;
  solution_md: string;
  faux_bold_page: boolean;
  prereq_sections: string[];
  target_section: string;
  is_synthesis: boolean;
  method_note: string;
  main_l_code: string;
  main_l_name: string;
  sub_l_tags: SubTag[];
  year: string;
}

export interface TocItem {
  level: number;
  raw: string;
  text: string;
}

export interface FutureUnlockItem {
  id: string;
  target_section: string;
  main_l_name: string;
  pdf_chapter: string;
  prereq_sections: string[];
}

export interface ChapterBundle {
  id: string;
  group: string;
  title: string;
  prevId: string | null;
  nextId: string | null;
  readMinutes: number;
  toc: TocItem[];
  markdown: string;
  exercises: ExerciseItem[];
  futureUnlocks: FutureUnlockItem[];
  isSupplement: boolean;
}

export interface CurriculumItem {
  id: string;
  index: number;
  group: string;
  title: string;
  readMinutes: number;
  directCount: number;
  synthesisCount: number;
  totalCount: number;
  futureUnlockCount: number;
  isSupplement: boolean;
  topicNames: string[];
}

export type ChapterStatus = 'unread' | 'reading' | 'done';
export type AttemptStatus = 'unseen' | 'correct' | 'wrong' | 'uncertain';

export const MISTAKE_REASONS = [
  '概念定义模糊',
  '前置推导缺失',
  '计算或符号失误',
  '方法路径选错',
  '审题遗漏条件',
  '跨章综合卡壳',
] as const;

export type MistakeReason = (typeof MISTAKE_REASONS)[number] | '';

export interface AttemptRecord {
  status: AttemptStatus;
  draft: string;
  inWrongBook: boolean;
  masteredAfterWrong: boolean;
  errorReason: string;
  note: string;
  wrongAddedAt?: number;
  reviewCount: number;
  lastReviewedAt?: number;
  updatedAt: number;
}

export interface UiPrefs {
  theme: 'light' | 'dark';
  practiceOpen: boolean;
  sidebarOpen: boolean;
  practiceWidth: number;
}

export interface StudyState {
  version: number;
  updatedAt: number;
  lastChapterId: string;
  chapterStatus: Record<string, ChapterStatus>;
  attempts: Record<string, AttemptRecord>;
  uiPrefs: UiPrefs;
}

export type AppView = 'study' | 'bank' | 'wrongbook' | 'overview';

export function normalizePdfChapter(raw: string): string {
  return raw.replace(/^(第\d+章)\s*/, '$1 ').trim();
}

export function createEmptyAttempt(): AttemptRecord {
  return {
    status: 'unseen',
    draft: '',
    inWrongBook: false,
    masteredAfterWrong: false,
    errorReason: '',
    note: '',
    reviewCount: 0,
    updatedAt: 0,
  };
}

export function createDefaultStudyState(): StudyState {
  return {
    version: 1,
    updatedAt: 0,
    lastChapterId: '00',
    chapterStatus: {},
    attempts: {},
    uiPrefs: {
      theme: 'light',
      practiceOpen: true,
      sidebarOpen: true,
      practiceWidth: 480,
    },
  };
}
