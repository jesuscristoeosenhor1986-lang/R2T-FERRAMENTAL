export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const DEFAULT_OAUTH_CLIENT_ID =
  '552476257859-m7l04odi0em2dkefe7vj3m49sfverom2.apps.googleusercontent.com';

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function setGoogleAccessToken(token: string | null): void {
  cachedAccessToken = token;
}

export function clearGoogleAccessToken(): void {
  cachedAccessToken = null;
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

export function getGoogleOAuthClientId(): string {
  const fromEnv = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.VITE_GOOGLE_OAUTH_CLIENT_ID;
  return (fromEnv && fromEnv.trim()) || DEFAULT_OAUTH_CLIENT_ID;
}

/**
 * Requests a Google Drive/Sheets OAuth access token directly via Google Identity Services.
 * No Firebase dependency. Token is kept strictly in memory.
 */
export async function requestDriveAccessToken(
  options: { prompt?: 'select_account' | 'consent' | '' } = {}
): Promise<string> {
  const clientId = getGoogleOAuthClientId();
  if (!clientId) {
    throw new Error('OAuth Client ID do Google não configurado.');
  }

  await loadGisScript();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Serviço Google OAuth indisponível neste navegador.');
  }

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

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
          const lower = detail.toLowerCase();
          if (response.error === 'access_denied') {
            reject(new Error('Permissão negada para acessar o Google Drive.'));
          } else if (lower.includes('origin_mismatch')) {
            reject(
              new Error(
                origin
                  ? `Origem não autorizada no Google Cloud (origin_mismatch). Adicione "${origin}" em Origens JavaScript autorizadas no Google Cloud Console.`
                  : 'Origem não autorizada no Google Cloud (origin_mismatch).'
              )
            );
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
        const msg = err?.message || '';
        if (err?.type === 'popup_closed') {
          reject(new Error('Janela de login fechada antes de concluir a autorização.'));
        } else if (err?.type === 'popup_failed_to_open') {
          reject(
            new Error(
              'O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.'
            )
          );
        } else if (msg.toLowerCase().includes('origin_mismatch')) {
          reject(
            new Error(
              origin
                ? `Origem não autorizada no Google Cloud (origin_mismatch). Adicione "${origin}" em Origens JavaScript autorizadas no Google Cloud Console.`
                : 'Origem não autorizada no Google Cloud (origin_mismatch).'
            )
          );
        } else {
          reject(
            new Error(msg || 'Erro ao abrir janela de autorização do Google Drive.')
          );
        }
      },
    });

    tokenClient.requestAccessToken({
      prompt: options.prompt ?? 'select_account',
    });
  });
}
