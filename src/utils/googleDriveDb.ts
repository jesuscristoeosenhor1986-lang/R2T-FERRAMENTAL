import firebaseConfig from '../../firebase-applet-config.json';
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
  WORKSPACE_SCOPES,
  clearGoogleAccessToken,
  getGoogleAccessToken,
  setGoogleAccessToken,
} from '../lib/firebase';

export const DRIVE_DB_FILENAME = 'r2t-almoxarifado-db.json';
const DRIVE_DB_META_KEY = 'r2t_drive_db_meta_v1';
const LOCAL_DB_STORAGE_KEY = 'r2t_local_db_v1';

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

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
  expires_in?: number;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

/**
 * Loads Google Identity Services (GIS) client library once on demand.
 * Enables direct browser-side OAuth access tokens strictly in memory,
 * without server redirects, client secrets, or Firebase App Check dependency.
 */
export function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Navegador indisponível para autenticação Google.'));
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }
  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Falha ao carregar o serviço de login do Google.'));
        },
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Não foi possível carregar o Google Identity Services. Verifique sua conexão ou bloqueadores.'
        )
      );
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

/**
 * Requests a Google Drive/Sheets OAuth access token directly via GIS popup.
 * Token is cached strictly in memory (never in localStorage/sessionStorage).
 */
export async function requestDriveAccessToken(
  options: { prompt?: 'select_account' | 'consent' | '' } = {}
): Promise<string> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId || !clientId.trim()) {
    throw new Error(
      'OAuth Client ID não encontrado na configuração do aplicativo.'
    );
  }

  await loadGisScript();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Serviço Google OAuth indisponível neste navegador.');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: WORKSPACE_SCOPES.join(' '),
      callback: (response) => {
        if (settled) return;
        settled = true;
        if (response.error || !response.access_token) {
          const detail = response.error_description || response.error || '';
          if (response.error === 'access_denied') {
            reject(new Error('Permissão negada para acessar o Google Drive.'));
          } else {
            reject(
              new Error(
                detail
                  ? `Não foi possível autorizar o Google Drive: ${detail}`
                  : 'Não foi possível obter autorização do Google Drive.'
              )
            );
          }
          return;
        }
        setGoogleAccessToken(response.access_token);
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err?.type === 'popup_closed') {
          reject(new Error('Janela de login fechada antes de concluir a autorização.'));
        } else if (err?.type === 'popup_failed_to_open') {
          reject(
            new Error(
              'O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.'
            )
          );
        } else {
          reject(
            new Error(
              err?.message || 'Erro ao abrir janela de autorização do Google Drive.'
            )
          );
        }
      },
    });

    tokenClient.requestAccessToken({
      prompt: options.prompt ?? 'select_account',
    });
  });
}

export function disconnectDriveSession(): void {
  clearGoogleAccessToken();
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
