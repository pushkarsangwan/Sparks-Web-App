import { Session, User } from '../types/index';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const SESSION_KEY = 'sparks_session';
const ACCOUNTS_KEY = 'sparks_accounts';
const LAST_ENTRY_KEY = 'sparks_last_entry';

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

export interface StoredAccount {
  name: string;
  entryNumber: string;
  avatarUrl?: string;
  password: string;
  joinedAt: string;
  lastLogin: string;
}

function getStoredAccounts(): Record<string, StoredAccount> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredAccount>) : {};
  } catch {
    return {};
  }
}

function saveStoredAccounts(accounts: Record<string, StoredAccount>): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getStoredAccount(entryNumber: string): StoredAccount | null {
  const normalized = entryNumber.trim().toUpperCase();
  if (!normalized) return null;
  const accounts = getStoredAccounts();
  return accounts[normalized] || null;
}

export function getReturningAccount(): StoredAccount | null {
  if (typeof window === 'undefined') return null;
  const lastEntry = localStorage.getItem(LAST_ENTRY_KEY);
  if (lastEntry) {
    const acc = getStoredAccount(lastEntry);
    if (acc) return acc;
  }
  const accounts = getStoredAccounts();
  const list = Object.values(accounts);
  if (list.length === 0) return null;
  list.sort(
    (a, b) => new Date(b.lastLogin).getTime() - new Date(a.lastLogin).getTime()
  );
  return list[0];
}

export function isFirstTimeUser(): boolean {
  return getReturningAccount() === null;
}

export function validatePasswordRules(password: string): {
  isValid: boolean;
  error: string;
} {
  if (!password || password.length === 0) {
    return { isValid: false, error: 'Password is required' };
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      isValid: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      isValid: false,
      error: `Password must be ${PASSWORD_MAX_LENGTH} characters or less`,
    };
  }
  return { isValid: true, error: '' };
}

export interface EntryValidationResult {
  isValid: boolean;
  errors: string[];
  fieldErrors: {
    name: string;
    entryNumber: string;
    password: string;
  };
}

export function validateEntryForm(
  name: string,
  entryNumber: string,
  password = '',
  options: { requireName?: boolean; requirePassword?: boolean } = {}
): EntryValidationResult {
  const { requireName = true, requirePassword = true } = options;
  const errors: string[] = [];
  let nameError = '';
  let entryNumberError = '';
  let passwordError = '';

  if (requireName) {
    const trimmedName = name.trim();
    if (!trimmedName) {
      nameError = 'Name is required';
      errors.push(nameError);
    } else if (trimmedName.length > 40) {
      nameError = 'Name must be 40 characters or less';
      errors.push(nameError);
    }
  }

  const trimmedEntry = entryNumber.trim();
  if (!trimmedEntry) {
    entryNumberError = 'Entry number is required';
    errors.push(entryNumberError);
  } else if (trimmedEntry.length !== 11) {
    entryNumberError = 'Entry number must be an 11-character code (e.g. 2024CS10042)';
    errors.push(entryNumberError);
  } else if (!/^\d{4}/.test(trimmedEntry)) {
    entryNumberError = 'First 4 characters must be enrollment year digits (e.g. 2024)';
    errors.push(entryNumberError);
  } else if (!/^\d{4}[a-zA-Z0-9]{7}$/.test(trimmedEntry)) {
    entryNumberError = 'Entry number must be an 11-character alphanumeric code';
    errors.push(entryNumberError);
  }

  if (requirePassword) {
    const pwCheck = validatePasswordRules(password);
    if (!pwCheck.isValid) {
      passwordError = pwCheck.error;
      errors.push(passwordError);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    fieldErrors: {
      name: nameError,
      entryNumber: entryNumberError,
      password: passwordError,
    },
  };
}

async function checkRemoteEntryExists(entryNumber: string): Promise<boolean> {
  try {
    const userRef = doc(db, 'users', entryNumber);
    const snap = await Promise.race([
      getDoc(userRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);
    return Boolean(snap && snap.exists());
  } catch {
    return false;
  }
}

export class EntryAlreadyRegisteredError extends Error {
  constructor(entryNumber: string) {
    super(
      `Entry number ${entryNumber} is already registered. First-time login cannot reuse an existing entry number.`
    );
    this.name = 'EntryAlreadyRegisteredError';
  }
}

/**
 * First-time registration: creates a new local account + active session.
 * Rejects if the exact 11-character entry number was already registered.
 * Never sends the password to Firestore or any remote server.
 */
export async function createSession(
  name: string,
  entryNumber: string,
  password: string
): Promise<Session> {
  const normalizedName = name.trim();
  const normalizedEntry = entryNumber.trim().toUpperCase();

  const pwCheck = validatePasswordRules(password);
  if (!pwCheck.isValid) {
    throw new Error(pwCheck.error);
  }

  const accounts = getStoredAccounts();
  if (accounts[normalizedEntry]) {
    throw new EntryAlreadyRegisteredError(normalizedEntry);
  }

  const remoteExists = await checkRemoteEntryExists(normalizedEntry);
  if (remoteExists) {
    throw new EntryAlreadyRegisteredError(normalizedEntry);
  }

  const now = new Date().toISOString();
  const account: StoredAccount = {
    name: normalizedName,
    entryNumber: normalizedEntry,
    password, // Case-sensitive, localStorage only
    joinedAt: now,
    lastLogin: now,
  };

  accounts[normalizedEntry] = account;
  saveStoredAccounts(accounts);
  localStorage.setItem(LAST_ENTRY_KEY, normalizedEntry);

  const session: Session = {
    name: account.name,
    entryNumber: account.entryNumber,
    password: account.password,
    joinedAt: account.joinedAt,
    lastLogin: account.lastLogin,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));

  // Sync only public profile metadata to Firestore (never password).
  const user: User = {
    entryNumber: session.entryNumber,
    name: session.name,
    stats: { postsCount: 0, followersCount: 0, followingCount: 0 },
    createdAt: session.joinedAt,
    updatedAt: session.lastLogin,
  };

  try {
    const userDoc = doc(db, 'users', normalizedEntry);
    await Promise.race([
      setDoc(userDoc, user, { merge: true }),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
  } catch (err) {
    console.warn('Firestore user upsert skipped/failed (using local session):', err);
  }

  return session;
}

export function validatePassword(
  password: string,
  entryNumber?: string
): boolean {
  const target = entryNumber
    ? getStoredAccount(entryNumber)
    : getReturningAccount();
  if (!target) return false;
  return target.password === password;
}

/**
 * Returning user login: validates password against localStorage account
 * and restores the active session.
 */
export function loginReturningUser(
  entryNumber: string,
  password: string
): Session {
  const normalizedEntry = entryNumber.trim().toUpperCase();
  const accounts = getStoredAccounts();
  const account = accounts[normalizedEntry];

  if (!account) {
    throw new Error('No local account found for this Entry Number.');
  }

  if (account.password !== password) {
    throw new Error('Incorrect password');
  }

  const now = new Date().toISOString();
  const updatedAccount: StoredAccount = {
    ...account,
    lastLogin: now,
  };
  accounts[normalizedEntry] = updatedAccount;
  saveStoredAccounts(accounts);
  localStorage.setItem(LAST_ENTRY_KEY, normalizedEntry);

  const session: Session = {
    name: updatedAccount.name,
    entryNumber: updatedAccount.entryNumber,
    avatarUrl: updatedAccount.avatarUrl,
    password: updatedAccount.password,
    joinedAt: updatedAccount.joinedAt,
    lastLogin: updatedAccount.lastLogin,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function getSession(): Session | null {
  if (typeof window === 'undefined') return null;
  const stored = localStorage.getItem(SESSION_KEY);
  if (!stored) return null;
  try {
    return JSON.parse(stored) as Session;
  } catch {
    return null;
  }
}

export function updateSession(
  updates: Partial<Omit<Session, 'name' | 'entryNumber'>>
): Session | null {
  const current = getSession();
  if (!current) return null;
  const updated = { ...current, ...updates };
  localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('sparks:user-updated'));
  }
  return updated;
}

export function updateUserAvatar(entryNumber: string, avatarUrl: string): Session | null {
  const normalized = entryNumber.trim().toUpperCase();
  const accounts = getStoredAccounts();
  if (accounts[normalized]) {
    accounts[normalized] = {
      ...accounts[normalized],
      avatarUrl,
    };
    saveStoredAccounts(accounts);
  }
  const updated = updateSession({ avatarUrl });
  try {
    const userDoc = doc(db, 'users', normalized);
    void setDoc(userDoc, { avatarUrl }, { merge: true }).catch(() => {});
  } catch {
    // Ignore offline errors
  }
  return updated;
}

/**
 * Logs out the active session while preserving registered Entry Numbers
 * so returning login works and duplicate first-time registrations stay blocked.
 */
export function clearSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
}

/**
 * Full password/local reset (Forgot Password flow): clears local session and
 * local stored accounts, returning to first-time flow.
 */
export function resetLocalAuth(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(ACCOUNTS_KEY);
  localStorage.removeItem(LAST_ENTRY_KEY);
}

export function hasSession(): boolean {
  return getSession() !== null;
}
