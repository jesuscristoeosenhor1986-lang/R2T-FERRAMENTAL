import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export interface GoogleAuthProfile {
  name: string;
  email: string;
}

// Strictly in-memory token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let authListenerInitialized = false;

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function setGoogleAccessToken(token: string | null): void {
  cachedAccessToken = token;
}

export function clearGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export function getGoogleOAuthClientId(): string {
  const fromConfig =
    typeof firebaseConfig.oAuthClientId === 'string'
      ? firebaseConfig.oAuthClientId.trim()
      : '';
  return fromConfig;
}

export function isGoogleDriveConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId
  );
}

export function getFirebaseApp(): FirebaseApp {
  if (!isGoogleDriveConfigured()) {
    throw new Error(
      'Configuração do projeto Firebase indisponível. Verifique firebase-applet-config.json.'
    );
  }
  if (!firebaseAppInstance) {
    firebaseAppInstance =
      getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return firebaseAppInstance;
}

function getWorkspaceAuth(): Auth {
  const app = getFirebaseApp();
  if (!firebaseAuthInstance) {
    firebaseAuthInstance = getAuth(app);
  }
  if (!authListenerInitialized) {
    authListenerInitialized = true;
    onAuthStateChanged(firebaseAuthInstance, (user) => {
      if (!user && !isSigningIn) {
        cachedAccessToken = null;
      }
    });
  }
  return firebaseAuthInstance;
}

function createWorkspaceProvider(
  prompt: 'select_account' | 'consent' | '' = 'select_account'
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  if (prompt) {
    provider.setCustomParameters({ prompt });
  }
  return provider;
}

export function getCurrentHostname(): string {
  if (typeof window === 'undefined' || !window.location?.hostname) {
    return '';
  }
  return window.location.hostname.trim();
}

export function getFirebaseAuthSettingsUrl(): string {
  const projectId =
    typeof firebaseConfig.projectId === 'string' && firebaseConfig.projectId.trim()
      ? firebaseConfig.projectId.trim()
      : '';
  return projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(
        projectId
      )}/authentication/settings`
    : 'https://console.firebase.google.com/';
}

export function getFirebaseAiLogicUrl(): string {
  const projectId =
    typeof firebaseConfig.projectId === 'string' && firebaseConfig.projectId.trim()
      ? firebaseConfig.projectId.trim()
      : '';
  return projectId
    ? `https://console.firebase.google.com/project/${encodeURIComponent(
        projectId
      )}/ailogic`
    : 'https://console.firebase.google.com/';
}

export function isUnauthorizedDomainMessage(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('não está autorizado') ||
    lower.includes('nao esta autorizado') ||
    lower.includes('unauthorized-domain') ||
    lower.includes('domínios autorizados') ||
    lower.includes('authorized domains')
  );
}

function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : '';
  const lower = rawMessage.toLowerCase();

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Janela de login fechada antes de concluir a autorização.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela de login do Google. Permita pop-ups e tente novamente.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = getCurrentHostname();
    return host
      ? `Domínio "${host}" não está autorizado para login Google neste projeto. Adicione-o em Domínios autorizados no Firebase Console (sem https:// e sem / no final).`
      : 'Este domínio não está autorizado para login Google. Adicione-o em Domínios autorizados no Firebase Console (sem https:// e sem / no final).';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O login com Google não está ativado no projeto Firebase.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Falha de rede ao conectar com o Google. Verifique sua conexão e tente novamente.';
  }
  if (lower.includes('origin_mismatch')) {
    return 'Origem não autorizada no Google OAuth (origin_mismatch).';
  }
  if (code === 'auth/internal-error') {
    return 'Erro interno na autenticação Google. Tente novamente em instantes.';
  }
  return rawMessage || 'Não foi possível autorizar o acesso ao Google Drive.';
}

/**
 * Signs in via Firebase Auth popup (routed through authDomain to prevent origin_mismatch
 * on dynamic preview URLs). Does NOT use Firestore. Token is kept strictly in memory.
 */
export async function requestDriveAccessTokenWithProfile(
  options: { prompt?: 'select_account' | 'consent' | '' } = {}
): Promise<{ accessToken: string; profile: GoogleAuthProfile | null }> {
  const auth = getWorkspaceAuth();
  const provider = createWorkspaceProvider(options.prompt ?? 'select_account');

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'O Google não retornou a permissão de acesso ao Google Drive. Tente novamente e aceite as permissões.'
      );
    }
    cachedAccessToken = credential.accessToken;
    const email = result.user.email?.trim() || '';
    const name = result.user.displayName?.trim() || email || 'Conta Google';
    const profile: GoogleAuthProfile | null = email || name ? { name, email } : null;
    return { accessToken: credential.accessToken, profile };
  } catch (err) {
    throw new Error(formatGoogleAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function requestDriveAccessToken(
  options: { prompt?: 'select_account' | 'consent' | '' } = {}
): Promise<string> {
  const { accessToken } = await requestDriveAccessTokenWithProfile(options);
  return accessToken;
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  if (!isGoogleDriveConfigured() || !firebaseAuthInstance) {
    return;
  }
  try {
    await signOut(firebaseAuthInstance);
  } catch {
    // ignore sign-out errors while clearing local session state
  }
}
