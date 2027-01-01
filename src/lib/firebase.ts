import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Pass firestoreDatabaseId explicitly per project provisioning
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

const workspaceGoogleProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceGoogleProvider.addScope(scope));
workspaceGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory cache ONLY (never persisted to localStorage or sessionStorage)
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

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const host =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';

  switch (code) {
    case 'auth/internal-error':
      return 'Erro interno ao autenticar com o Google (auth/internal-error). O Firebase Authentication deste projeto está exigindo um token do Firebase App Check, mas o aplicativo ainda não possui chave reCAPTCHA configurada. Desative a imposição do App Check para Authentication no Firebase Console (ou configure a chave reCAPTCHA).';
    case 'auth/unauthorized-domain':
      return host
        ? `O domínio "${host}" não está autorizado no Firebase Authentication. Adicione-o em Authentication > Settings > Domínios autorizados.`
        : 'Este domínio não está autorizado no Firebase Authentication.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.';
    case 'auth/popup-closed-by-user':
      return 'Janela de login fechada antes de concluir a autenticação.';
    case 'auth/cancelled-popup-request':
      return 'Solicitação de login cancelada porque outra janela de autenticação foi aberta.';
    case 'auth/network-request-failed':
      return 'Sem conexão com o servidor de autenticação. Verifique sua internet e tente novamente.';
    case 'auth/operation-not-allowed':
      return 'O login com Google não está ativado neste projeto Firebase.';
    case 'auth/web-storage-unsupported':
      return 'Armazenamento do navegador bloqueado ou incompatível. Ative cookies/armazenamento local e tente novamente.';
    default:
      if (error instanceof Error && error.message) {
        if (error.message.includes('auth/internal-error')) {
          return 'Erro interno ao autenticar com o Google (auth/internal-error). O Firebase Authentication deste projeto está exigindo um token do Firebase App Check, mas o aplicativo ainda não possui chave reCAPTCHA configurada. Desative a imposição do App Check para Authentication no Firebase Console (ou configure a chave reCAPTCHA).';
        }
        return error.message;
      }
      return 'Falha ao autenticar com o Google.';
  }
}

export async function requestGoogleWorkspaceToken(): Promise<{
  user: import('firebase/auth').User;
  accessToken: string;
}> {
  try {
    const result = await signInWithPopup(auth, workspaceGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Não foi possível obter autorização de acesso ao Google Drive. Permita pop-ups e tente novamente.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    throw new Error(formatFirebaseAuthError(error));
  }
}

export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return result;
  } catch (error) {
    throw new Error(formatFirebaseAuthError(error));
  }
}

export async function signOutUser() {
  cachedAccessToken = null;
  return signOut(auth);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
