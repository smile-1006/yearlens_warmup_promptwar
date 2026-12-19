/** Centralized application limits, timeouts, and defaults. */
export const REQUEST_TIMEOUT_MS = 25_000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SEARCH_DEBOUNCE_MS = 200;

export const MAX_CSV_BYTES = 10 * 1024 * 1024;
export const MAX_CSV_ROWS = 50_000;
export const MAX_DESC_LENGTH = 2000;

export const AI_INSIGHTS_RECORD_LIMIT = 80;
export const AI_CHAT_RECORD_LIMIT = 40;
export const AI_PLAN_RECORD_LIMIT = 30;
export const AI_STORY_RECORD_LIMIT = 80;
export const AI_RECORD_TEXT_LIMIT = 200;
export const AI_CACHE_MAX_ENTRIES = 32;

export const MAX_NEVER_SHARE_TERMS = 50;
export const MAX_NEVER_SHARE_TERM_LEN = 40;
