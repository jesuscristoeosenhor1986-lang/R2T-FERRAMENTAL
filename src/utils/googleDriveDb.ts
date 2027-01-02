import {
  Collaborator,
  EquipmentItem,
  FichaEpi,
  FichaEpiEntry,
  StockMovement,
} from '../types/inventory';
import {
  DRIVE_FOLDER_NAME,
  DriveAuthError,
  ensureAppDriveFolder,
} from './googleDrive';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  requestDriveAccessToken,
  requestDriveAccessTokenWithProfile,
  signOutGoogleWorkspace,
} from './googleAuth';

export { requestDriveAccessToken, requestDriveAccessTokenWithProfile };
export {
  getCurrentHostname,
  getFirebaseAuthSettingsUrl,
  isGoogleDriveConfigured,
  isUnauthorizedDomainMessage,
} from './googleAuth';

export const DRIVE_DB_FILENAME = 'r2t-almoxarifado-db.json';
const DRIVE_DB_META_KEY = 'r2t_drive_db_meta_v1';
const LOCAL_DB_STORAGE_KEY = 'r2t_local_db_v1';
const LOCAL_LAST_BACKUP_KEY = 'r2t_last_backup_at_v1';

export class DriveProjectDeletedError extends Error {
  constructor(
    message = 'O projeto do Google Cloud vinculado foi excluído. Use o backup local em arquivo .json ou configure um novo Client ID.'
  ) {
    super(message);
    this.name = 'DriveProjectDeletedError';
  }
}

export function isDeletedProjectMessage(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('has been deleted') ||
    lower.includes('project_deleted') ||
    (lower.includes('project #') && lower.includes('deleted'))
  );
}

export interface DriveDatabaseSnapshot {
  version: 1;
  unitCode: 'R2T-AMOX.FSA';
  updatedAt: string;
  items: EquipmentItem[];
  movements: StockMovement[];
  collaborators: Collaborator[];
  fichasEpi: FichaEpi[];
  fichaEntries: Record<string, FichaEpiEntry[]>;
}

export interface DriveDbMeta {
  fileId: string;
  fileName: string;
  webViewLink: string;
  lastSyncedAt?: string;
}

export interface DriveUserProfile {
  name: string;
  email: string;
}

export function disconnectDriveSession(): void {
  clearGoogleAccessToken();
  void signOutGoogleWorkspace();
}

export function getActiveDriveToken(): string | null {
  return getGoogleAccessToken();
}

// Non-sensitive file metadata ONLY (never stores access tokens)
export function loadDriveDbMeta(): DriveDbMeta | null {
  try {
    const raw = window.localStorage.getItem(DRIVE_DB_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DriveDbMeta>;
    if (!parsed || typeof parsed.fileId !== 'string' || !parsed.fileId.trim()) {
      return null;
    }
    return {
      fileId: parsed.fileId,
      fileName: String(parsed.fileName || DRIVE_DB_FILENAME),
      webViewLink: String(
        parsed.webViewLink || `https://drive.google.com/file/d/${parsed.fileId}/view`
      ),
      lastSyncedAt: parsed.lastSyncedAt ? String(parsed.lastSyncedAt) : undefined,
    };
  } catch {
    return null;
  }
}

export function saveDriveDbMeta(meta: DriveDbMeta): void {
  try {
    window.localStorage.setItem(DRIVE_DB_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export function clearDriveDbMeta(): void {
  try {
    window.localStorage.removeItem(DRIVE_DB_META_KEY);
  } catch {
    // ignore
  }
}

// Local offline mirror (no tokens, just catalog/records backup)
export function loadLocalDbSnapshot(): Partial<DriveDatabaseSnapshot> | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DriveDatabaseSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalDbSnapshot(snapshot: DriveDatabaseSnapshot): void {
  try {
    window.localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}

export function loadLastBackupAt(): string | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_LAST_BACKUP_KEY);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function saveLastBackupAt(iso: string): void {
  try {
    window.localStorage.setItem(LOCAL_LAST_BACKUP_KEY, iso);
  } catch {
    // ignore storage errors
  }
}

export function downloadDatabaseBackupJson(snapshot: DriveDatabaseSnapshot): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `r2t-almoxarifado-backup-${datePart}.json`;
  const payload: DriveDatabaseSnapshot = {
    version: 1,
    unitCode: 'R2T-AMOX.FSA',
    updatedAt: snapshot.updatedAt || new Date().toISOString(),
    items: snapshot.items,
    movements: snapshot.movements,
    collaborators: snapshot.collaborators,
    fichasEpi: snapshot.fichasEpi,
    fichaEntries: snapshot.fichaEntries,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

export function parseDatabaseBackupJson(rawText: string): DriveDatabaseSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Arquivo inválido: não é um JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Estrutura inválida: o backup precisa ser um objeto JSON.');
  }
  const obj = parsed as Partial<DriveDatabaseSnapshot>;
  const hasAnyValidArray =
    Array.isArray(obj.items) ||
    Array.isArray(obj.movements) ||
    Array.isArray(obj.collaborators) ||
    Array.isArray(obj.fichasEpi);
  if (!hasAnyValidArray) {
    throw new Error(
      'Este arquivo JSON não corresponde a um backup do almoxarifado R2T Ferramental.'
    );
  }
  return {
    version: 1,
    unitCode: 'R2T-AMOX.FSA',
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date().toISOString(),
    items: Array.isArray(obj.items) ? obj.items : [],
    movements: Array.isArray(obj.movements) ? obj.movements : [],
    collaborators: Array.isArray(obj.collaborators) ? obj.collaborators : [],
    fichasEpi: Array.isArray(obj.fichasEpi) ? obj.fichasEpi : [],
    fichaEntries:
      obj.fichaEntries &&
      typeof obj.fichaEntries === 'object' &&
      !Array.isArray(obj.fichaEntries)
        ? obj.fichaEntries
        : {},
  };
}

async function driveFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    clearGoogleAccessToken();
    throw new DriveAuthError(
      'Sessão do Google Drive expirada. Conecte novamente para continuar sincronizando.'
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json?.error?.message || '';
    } catch {
      detail = '';
    }
    if (res.status === 403 && isDeletedProjectMessage(detail)) {
      clearGoogleAccessToken();
      clearDriveDbMeta();
      throw new DriveProjectDeletedError();
    }
    throw new Error(
      detail
        ? `Erro no banco Google Drive (${res.status}): ${detail}`
        : `Falha ao comunicar com o Google Drive (${res.status}).`
    );
  }
  return res;
}

export async function fetchDriveUserProfile(
  token: string
): Promise<DriveUserProfile | null> {
  try {
    const res = await driveFetch(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      token
    );
    const data = (await res.json()) as {
      user?: { displayName?: string; emailAddress?: string };
    };
    const email = data.user?.emailAddress?.trim() || '';
    const name = data.user?.displayName?.trim() || email || 'Conta Google Drive';
    if (!email && !data.user?.displayName) return null;
    return { name, email };
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
    return null;
  }
}

export async function findDriveDatabaseFile(
  token: string
): Promise<{ id: string; name: string; webViewLink: string; modifiedTime?: string } | null> {
  const query = `name='${DRIVE_DB_FILENAME}' and trashed=false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&orderBy=modifiedTime%20desc&pageSize=5&fields=files(id,name,webViewLink,modifiedTime)`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as {
    files?: {
      id: string;
      name: string;
      webViewLink?: string;
      modifiedTime?: string;
    }[];
  };
  const first = data.files?.[0];
  if (!first) return null;
  return {
    id: first.id,
    name: first.name,
    webViewLink: first.webViewLink || `https://drive.google.com/file/d/${first.id}/view`,
    modifiedTime: first.modifiedTime,
  };
}

export async function readDriveDatabaseFile(
  token: string,
  fileId: string
): Promise<DriveDatabaseSnapshot> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await driveFetch(url, token);
  const parsed = (await res.json()) as Partial<DriveDatabaseSnapshot>;

  return {
    version: 1,
    unitCode: 'R2T-AMOX.FSA',
    updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    items: Array.isArray(parsed.items) ? parsed.items : [],
    movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    collaborators: Array.isArray(parsed.collaborators) ? parsed.collaborators : [],
    fichasEpi: Array.isArray(parsed.fichasEpi) ? parsed.fichasEpi : [],
    fichaEntries:
      parsed.fichaEntries && typeof parsed.fichaEntries === 'object'
        ? parsed.fichaEntries
        : {},
  };
}

export async function createDriveDatabaseFile(
  token: string,
  snapshot: DriveDatabaseSnapshot
): Promise<DriveDbMeta> {
  const folderId = await ensureAppDriveFolder(token);
  const metadata: Record<string, unknown> = {
    name: DRIVE_DB_FILENAME,
    mimeType: 'application/json',
    description: `Banco de dados R2T Ferramental (${DRIVE_FOLDER_NAME})`,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = `r2t_db_${Date.now()}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(snapshot)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,modifiedTime',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const created = (await res.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
    modifiedTime?: string;
  };
  const meta: DriveDbMeta = {
    fileId: created.id,
    fileName: created.name || DRIVE_DB_FILENAME,
    webViewLink:
      created.webViewLink || `https://drive.google.com/file/d/${created.id}/view`,
    lastSyncedAt: new Date().toISOString(),
  };
  saveDriveDbMeta(meta);
  return meta;
}

export async function saveDriveDatabase(
  token: string,
  fileId: string,
  snapshot: DriveDatabaseSnapshot
): Promise<string> {
  const timestamp = new Date().toISOString();
  const payload: DriveDatabaseSnapshot = {
    ...snapshot,
    version: 1,
    unitCode: 'R2T-AMOX.FSA',
    updatedAt: timestamp,
  };
  await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
      fileId
    )}?uploadType=media`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(payload),
    }
  );
  return timestamp;
}

export async function loadOrCreateDriveDatabase(
  token: string,
  initialSnapshot: DriveDatabaseSnapshot
): Promise<{
  meta: DriveDbMeta;
  snapshot: DriveDatabaseSnapshot;
  created: boolean;
}> {
  // Check saved fileId first (handles renamed/moved files cleanly)
  const savedMeta = loadDriveDbMeta();
  if (savedMeta?.fileId) {
    try {
      const checkRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          savedMeta.fileId
        )}?fields=id,name,webViewLink,trashed`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (checkRes.status === 401) {
        clearGoogleAccessToken();
        throw new DriveAuthError();
      }
      if (checkRes.ok) {
        const info = (await checkRes.json()) as {
          id: string;
          name?: string;
          webViewLink?: string;
          trashed?: boolean;
        };
        if (!info.trashed) {
          const snapshot = await readDriveDatabaseFile(token, info.id);
          const meta: DriveDbMeta = {
            fileId: info.id,
            fileName: info.name || DRIVE_DB_FILENAME,
            webViewLink:
              info.webViewLink || `https://drive.google.com/file/d/${info.id}/view`,
            lastSyncedAt: snapshot.updatedAt || new Date().toISOString(),
          };
          saveDriveDbMeta(meta);
          return { meta, snapshot, created: false };
        }
      }
    } catch (err) {
      if (err instanceof DriveAuthError) throw err;
    }
  }

  // Fallback: search by filename in Drive
  const existing = await findDriveDatabaseFile(token);
  if (existing) {
    const snapshot = await readDriveDatabaseFile(token, existing.id);
    const meta: DriveDbMeta = {
      fileId: existing.id,
      fileName: existing.name,
      webViewLink: existing.webViewLink,
      lastSyncedAt: snapshot.updatedAt || existing.modifiedTime || new Date().toISOString(),
    };
    saveDriveDbMeta(meta);
    return { meta, snapshot, created: false };
  }

  // Create fresh database file initialized with current local snapshot
  const meta = await createDriveDatabaseFile(token, initialSnapshot);
  return { meta, snapshot: initialSnapshot, created: true };
}
