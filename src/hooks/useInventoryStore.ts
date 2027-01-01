import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { INITIAL_R2T_ITEMS } from '../data/seedCatalog';
import {
  OperationType,
  auth,
  db,
  formatFirebaseAuthError,
  handleFirestoreError,
  clearGoogleAccessToken,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import {
  DriveDatabaseSnapshot,
  DriveDbMeta,
  DriveUserProfile,
  disconnectDriveSession,
  fetchDriveUserProfile,
  getActiveDriveToken,
  loadDriveDbMeta,
  loadLocalDbSnapshot,
  loadOrCreateDriveDatabase,
  readDriveDatabaseFile,
  requestDriveAccessToken,
  saveDriveDbMeta,
  saveDriveDatabase,
  saveLocalDbSnapshot,
} from '../utils/googleDriveDb';
import {
  Collaborator,
  CollaboratorFormValues,
  CollaboratorStatus,
  EquipmentFormValues,
  EquipmentItem,
  FIELD_LIMITS,
  FichaEpi,
  FichaEpiEntry,
  MovementType,
  StockMovement,
} from '../types/inventory';
import { sanitizeCollaboratorText } from '../utils/collaboratorCsv';
import { clampEquipmentPayload, sanitizeId } from '../utils/inventoryHelpers';

function formatFriendlyCloudError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | undefined;
  const code = errObj?.code ? `[${errObj.code}] ` : '';
  const rawMsg =
    error instanceof Error
      ? error.message
      : String(errObj?.message || error || 'Erro desconhecido ao sincronizar com a nuvem.');
  const lower = `${code}${rawMsg}`.toLowerCase();

  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return `Limite diário gratuito do banco de dados atingido (Quota exceeded). A cota é renovada à meia-noite (horário do Pacífico).`;
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return `Sem permissão para acessar os dados na nuvem. Saia e entre novamente com sua conta Google verificada.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable')) {
    return `Sem conexão com o banco de dados na nuvem no momento. Verifique sua internet e tente novamente.`;
  }
  return `${code}${rawMsg}`;
}

function clampCollaboratorPayload(values: CollaboratorFormValues): CollaboratorFormValues {
  return {
    nome: sanitizeCollaboratorText(values.nome).slice(0, FIELD_LIMITS.nomeMax),
    matricula: sanitizeCollaboratorText(values.matricula).slice(0, FIELD_LIMITS.matriculaMax),
    funcao: sanitizeCollaboratorText(values.funcao).slice(0, FIELD_LIMITS.funcaoMax) || 'Técnico de Campo',
    equipe: sanitizeCollaboratorText(values.equipe).slice(0, FIELD_LIMITS.equipeMax),
    telefone: sanitizeCollaboratorText(values.telefone).slice(0, FIELD_LIMITS.telefoneMax),
    status: values.status || 'ATIVO',
  };
}

export function useInventoryStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [cloudItems, setCloudItems] = useState<EquipmentItem[]>([]);
  const [cloudMovements, setCloudMovements] = useState<StockMovement[]>([]);
  const [cloudCollaborators, setCloudCollaborators] = useState<Collaborator[]>([]);
  const [cloudFichasEpi, setCloudFichasEpi] = useState<FichaEpi[]>([]);
  const initialLocal = useMemo(() => loadLocalDbSnapshot(), []);
  const [localItems, setLocalItems] = useState<EquipmentItem[]>(() =>
    Array.isArray(initialLocal?.items) && initialLocal.items.length > 0
      ? initialLocal.items
      : INITIAL_R2T_ITEMS
  );
  const [localMovements, setLocalMovements] = useState<StockMovement[]>(() =>
    Array.isArray(initialLocal?.movements) ? initialLocal.movements : []
  );
  const [localCollaborators, setLocalCollaborators] = useState<Collaborator[]>(() =>
    Array.isArray(initialLocal?.collaborators) ? initialLocal.collaborators : []
  );
  const [localFichasEpi, setLocalFichasEpi] = useState<FichaEpi[]>(() =>
    Array.isArray(initialLocal?.fichasEpi) ? initialLocal.fichasEpi : []
  );
  const [localFichaEntries, setLocalFichaEntries] = useState<
    Record<string, FichaEpiEntry[]>
  >(() =>
    initialLocal?.fichaEntries && typeof initialLocal.fichaEntries === 'object'
      ? initialLocal.fichaEntries
      : {}
  );
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncingAction, setSyncingAction] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Google Drive JSON database state (bypasses Firebase App Check via direct GIS OAuth)
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveProfile, setDriveProfile] = useState<DriveUserProfile | null>(null);
  const [driveDbMeta, setDriveDbMeta] = useState<DriveDbMeta | null>(() => loadDriveDbMeta());
  const [driveSyncState, setDriveSyncState] = useState<
    'idle' | 'connecting' | 'saving' | 'loading' | 'error'
  >('idle');
  const [driveError, setDriveError] = useState<string | null>(null);
  const suppressNextDriveSaveRef = React.useRef(false);
  const driveSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearDriveError = useCallback(() => setDriveError(null), []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        clearGoogleAccessToken();
        setWorkspaceReady(false);
        setLoadingCloud(false);
        setSyncError(null);
        setCloudItems([]);
        setCloudMovements([]);
        setCloudCollaborators([]);
        setCloudFichasEpi([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  // Ensure workspace document exists when authenticated
  useEffect(() => {
    if (!authReady || !uid) return;
    let active = true;
    const workspaceRef = doc(db, 'workspaces', uid);

    async function ensureWorkspace() {
      setLoadingCloud(true);
      setSyncError(null);
      try {
        const snap = await getDoc(workspaceRef);
        if (!snap.exists()) {
          await setDoc(workspaceRef, {
            ownerId: uid,
            name: 'R2T Ferramental — Feira de Santana',
            unitCode: 'R2T-AMOX.FSA',
            seeded: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (active) setWorkspaceReady(true);
      } catch (error) {
        if (active) {
          setSyncError(formatFriendlyCloudError(error));
          setWorkspaceReady(false);
        }
        console.warn('Falha ao inicializar workspace na nuvem:', error);
      } finally {
        if (active) setLoadingCloud(false);
      }
    }

    void ensureWorkspace();
    return () => {
      active = false;
    };
  }, [authReady, uid]);

  // Live subscription to equipment items, movements & collaborators once workspace is ready
  useEffect(() => {
    if (!authReady || !uid || !workspaceReady) return;

    const itemsPath = `workspaces/${uid}/items`;
    const itemsQuery = query(
      collection(db, itemsPath),
      where('ownerId', '==', uid),
      limit(500)
    );

    const unsubItems = onSnapshot(
      itemsQuery,
      (snapshot) => {
        const rows: EquipmentItem[] = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ownerId: String(raw.ownerId ?? uid),
              idEquipamento: String(raw.idEquipamento ?? ''),
              idCodigo: String(raw.idCodigo ?? d.id),
              descricao: String(raw.descricao ?? ''),
              unidade: String(raw.unidade ?? 'UN'),
              saldo: Number(raw.saldo) || 0,
              ca: String(raw.ca ?? ''),
              validadeCa: String(raw.validadeCa ?? ''),
              patrimonio: String(raw.patrimonio ?? ''),
              fornecedor: String(raw.fornecedor ?? ''),
              imagem: String(raw.imagem ?? ''),
              observacao: String(raw.observacao ?? ''),
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            };
          })
          .sort((a, b) => a.idCodigo.localeCompare(b.idCodigo, 'pt-BR'));
        setCloudItems(rows);
        setLoadingCloud(false);
      },
      (error) => {
        setLoadingCloud(false);
        setSyncError(formatFriendlyCloudError(error));
        console.warn(`Erro no listener ${itemsPath}:`, error);
      }
    );

    const movementsPath = `workspaces/${uid}/movements`;
    const movementsQuery = query(
      collection(db, movementsPath),
      where('ownerId', '==', uid),
      limit(200)
    );

    const toMillis = (ts: unknown): number => {
      if (!ts) return 0;
      if (ts instanceof Date) return ts.getTime();
      if (
        typeof ts === 'object' &&
        ts !== null &&
        'toMillis' in ts &&
        typeof (ts as { toMillis: () => number }).toMillis === 'function'
      ) {
        return (ts as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    const unsubMovements = onSnapshot(
      movementsQuery,
      (snapshot) => {
        const rows: StockMovement[] = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ownerId: String(raw.ownerId ?? uid),
              itemId: String(raw.itemId ?? ''),
              idCodigo: String(raw.idCodigo ?? ''),
              descricao: String(raw.descricao ?? ''),
              tipo: (raw.tipo as MovementType) || 'ENTRADA',
              quantidade: Number(raw.quantidade) || 0,
              saldoAnterior: Number(raw.saldoAnterior) || 0,
              saldoPosterior: Number(raw.saldoPosterior) || 0,
              responsavel: String(raw.responsavel ?? ''),
              motivo: String(raw.motivo ?? ''),
              createdAt: raw.createdAt,
            };
          })
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setCloudMovements(rows);
      },
      (error) => {
        setSyncError(formatFriendlyCloudError(error));
        console.warn(`Erro no listener ${movementsPath}:`, error);
      }
    );

    const collaboratorsPath = `workspaces/${uid}/collaborators`;
    const collaboratorsQuery = query(
      collection(db, collaboratorsPath),
      where('ownerId', '==', uid),
      limit(1000)
    );

    const unsubCollaborators = onSnapshot(
      collaboratorsQuery,
      (snapshot) => {
        const rows: Collaborator[] = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const status: CollaboratorStatus =
              raw.status === 'AFASTADO' || raw.status === 'DESLIGADO'
                ? raw.status
                : 'ATIVO';
            return {
              id: d.id,
              ownerId: String(raw.ownerId ?? uid),
              nome: String(raw.nome ?? ''),
              matricula: String(raw.matricula ?? ''),
              funcao: String(raw.funcao ?? ''),
              equipe: String(raw.equipe ?? ''),
              telefone: String(raw.telefone ?? ''),
              status,
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            };
          })
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        setCloudCollaborators(rows);
      },
      (error) => {
        setSyncError(formatFriendlyCloudError(error));
        console.warn(`Erro no listener ${collaboratorsPath}:`, error);
      }
    );

    const fichasPath = `workspaces/${uid}/fichasEpi`;
    const fichasQuery = query(
      collection(db, fichasPath),
      where('ownerId', '==', uid),
      limit(200)
    );

    const unsubFichas = onSnapshot(
      fichasQuery,
      (snapshot) => {
        const rows: FichaEpi[] = snapshot.docs
          .map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ownerId: String(raw.ownerId ?? uid),
              numero: String(raw.numero ?? d.id),
              collaboratorId: String(raw.collaboratorId ?? ''),
              nome: String(raw.nome ?? ''),
              matricula: String(raw.matricula ?? ''),
              funcao: String(raw.funcao ?? ''),
              numeroBotina: String(raw.numeroBotina ?? ''),
              numeroCalca: String(raw.numeroCalca ?? ''),
              dataAdmissao: String(raw.dataAdmissao ?? ''),
              dataDemissao: String(raw.dataDemissao ?? ''),
              itemCount: Number(raw.itemCount) || 0,
              createdAt: raw.createdAt,
            };
          })
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setCloudFichasEpi(rows);
      },
      (error) => {
        setSyncError(formatFriendlyCloudError(error));
        console.warn(`Erro no listener ${fichasPath}:`, error);
      }
    );

    return () => {
      unsubItems();
      unsubMovements();
      unsubCollaborators();
      unsubFichas();
    };
  }, [authReady, uid, workspaceReady]);

  const isCloudMode = Boolean(uid && workspaceReady);
  const items = isCloudMode ? cloudItems : localItems;
  const movements = isCloudMode ? cloudMovements : localMovements;
  const collaborators = isCloudMode ? cloudCollaborators : localCollaborators;
  const fichasEpi = isCloudMode ? cloudFichasEpi : localFichasEpi;

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  // Persist local offline mirror (no tokens stored) so work survives page reloads
  useEffect(() => {
    if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    localSaveTimerRef.current = setTimeout(() => {
      const snapshot: DriveDatabaseSnapshot = {
        version: 1,
        unitCode: 'R2T-AMOX.FSA',
        updatedAt: new Date().toISOString(),
        items: localItems,
        movements: localMovements,
        collaborators: localCollaborators,
        fichasEpi: localFichasEpi,
        fichaEntries: localFichaEntries,
      };
      saveLocalDbSnapshot(snapshot);
    }, 500);
    return () => {
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    };
  }, [localItems, localMovements, localCollaborators, localFichasEpi, localFichaEntries]);

  // Debounced auto-save to Google Drive JSON database whenever data mutates
  useEffect(() => {
    if (!driveConnected || !driveDbMeta?.fileId || isCloudMode) return;
    if (suppressNextDriveSaveRef.current) {
      suppressNextDriveSaveRef.current = false;
      return;
    }
    const token = getActiveDriveToken();
    if (!token) return;

    if (driveSaveTimerRef.current) clearTimeout(driveSaveTimerRef.current);
    driveSaveTimerRef.current = setTimeout(async () => {
      const liveToken = getActiveDriveToken();
      if (!liveToken || !driveDbMeta?.fileId) return;
      setDriveSyncState('saving');
      setDriveError(null);
      try {
        const savedAt = await saveDriveDatabase(liveToken, driveDbMeta.fileId, {
          version: 1,
          unitCode: 'R2T-AMOX.FSA',
          updatedAt: new Date().toISOString(),
          items: localItems,
          movements: localMovements,
          collaborators: localCollaborators,
          fichasEpi: localFichasEpi,
          fichaEntries: localFichaEntries,
        });
        const nextMeta: DriveDbMeta = { ...driveDbMeta, lastSyncedAt: savedAt };
        setDriveDbMeta(nextMeta);
        saveDriveDbMeta(nextMeta);
        setDriveSyncState('idle');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Falha ao salvar alterações no Google Drive.';
        setDriveError(msg);
        setDriveSyncState('error');
        if (err instanceof Error && err.name === 'DriveAuthError') {
          setDriveConnected(false);
        }
      }
    }, 1500);

    return () => {
      if (driveSaveTimerRef.current) clearTimeout(driveSaveTimerRef.current);
    };
  }, [
    driveConnected,
    driveDbMeta,
    isCloudMode,
    localItems,
    localMovements,
    localCollaborators,
    localFichasEpi,
    localFichaEntries,
  ]);

  const applyDriveSnapshot = useCallback((snapshot: DriveDatabaseSnapshot) => {
    suppressNextDriveSaveRef.current = true;
    setLocalItems(snapshot.items.length > 0 ? snapshot.items : INITIAL_R2T_ITEMS);
    setLocalMovements(snapshot.movements);
    setLocalCollaborators(snapshot.collaborators);
    setLocalFichasEpi(snapshot.fichasEpi);
    setLocalFichaEntries(snapshot.fichaEntries);
    saveLocalDbSnapshot(snapshot);
  }, []);

  const connectGoogleDriveDb = useCallback(async () => {
    setDriveError(null);
    setDriveSyncState('connecting');
    try {
      const token = await requestDriveAccessToken({ prompt: 'select_account' });
      const profile = await fetchDriveUserProfile(token);
      setDriveProfile(profile);

      const currentSnapshot: DriveDatabaseSnapshot = {
        version: 1,
        unitCode: 'R2T-AMOX.FSA',
        updatedAt: new Date().toISOString(),
        items: localItems,
        movements: localMovements,
        collaborators: localCollaborators,
        fichasEpi: localFichasEpi,
        fichaEntries: localFichaEntries,
      };
      const { meta, snapshot, created } = await loadOrCreateDriveDatabase(
        token,
        currentSnapshot
      );
      setDriveDbMeta(meta);
      setDriveConnected(true);
      setDriveSyncState('idle');

      if (!created) {
        applyDriveSnapshot(snapshot);
      }
      return {
        created,
        meta,
        itemCount: created ? currentSnapshot.items.length : snapshot.items.length,
        profile,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao Google Drive.';
      setDriveError(msg);
      setDriveSyncState('error');
      throw err;
    }
  }, [
    applyDriveSnapshot,
    localCollaborators,
    localFichaEntries,
    localFichasEpi,
    localItems,
    localMovements,
  ]);

  const saveGoogleDriveDbNow = useCallback(async () => {
    const token = getActiveDriveToken();
    if (!token || !driveDbMeta?.fileId) {
      throw new Error('Conecte ao Google Drive primeiro para salvar na nuvem.');
    }
    setDriveError(null);
    setDriveSyncState('saving');
    try {
      const savedAt = await saveDriveDatabase(token, driveDbMeta.fileId, {
        version: 1,
        unitCode: 'R2T-AMOX.FSA',
        updatedAt: new Date().toISOString(),
        items: localItems,
        movements: localMovements,
        collaborators: localCollaborators,
        fichasEpi: localFichasEpi,
        fichaEntries: localFichaEntries,
      });
      const nextMeta: DriveDbMeta = { ...driveDbMeta, lastSyncedAt: savedAt };
      setDriveDbMeta(nextMeta);
      saveDriveDbMeta(nextMeta);
      setDriveSyncState('idle');
      return savedAt;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao salvar dados no Google Drive.';
      setDriveError(msg);
      setDriveSyncState('error');
      if (err instanceof Error && err.name === 'DriveAuthError') {
        setDriveConnected(false);
      }
      throw err;
    }
  }, [
    driveDbMeta,
    localCollaborators,
    localFichaEntries,
    localFichasEpi,
    localItems,
    localMovements,
  ]);

  const reloadFromGoogleDriveDb = useCallback(async () => {
    const token = getActiveDriveToken();
    if (!token || !driveDbMeta?.fileId) {
      throw new Error('Conecte ao Google Drive primeiro para recarregar os dados.');
    }
    setDriveError(null);
    setDriveSyncState('loading');
    try {
      const snapshot = await readDriveDatabaseFile(token, driveDbMeta.fileId);
      applyDriveSnapshot(snapshot);
      const nextMeta: DriveDbMeta = {
        ...driveDbMeta,
        lastSyncedAt: snapshot.updatedAt || new Date().toISOString(),
      };
      setDriveDbMeta(nextMeta);
      saveDriveDbMeta(nextMeta);
      setDriveSyncState('idle');
      return snapshot;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro ao carregar dados do Google Drive.';
      setDriveError(msg);
      setDriveSyncState('error');
      if (err instanceof Error && err.name === 'DriveAuthError') {
        setDriveConnected(false);
      }
      throw err;
    }
  }, [applyDriveSnapshot, driveDbMeta]);

  const disconnectGoogleDriveDb = useCallback(() => {
    if (driveSaveTimerRef.current) clearTimeout(driveSaveTimerRef.current);
    disconnectDriveSession();
    setDriveConnected(false);
    setDriveProfile(null);
    setDriveSyncState('idle');
    setDriveError(null);
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    await signOutUser();
  }, []);

  const seedBaseCatalog = useCallback(
    async (sourceItems: EquipmentItem[] = INITIAL_R2T_ITEMS) => {
      if (!uid) {
        setLocalItems(INITIAL_R2T_ITEMS);
        return;
      }

      setSyncingAction(true);
      const itemsPath = `workspaces/${uid}/items`;
      try {
        const existingMap = new Map(cloudItems.map((it) => [it.id, it]));
        for (let i = 0; i < sourceItems.length; i += 400) {
          const chunk = sourceItems.slice(i, i + 400);
          const batch = writeBatch(db);

          for (const rawItem of chunk) {
            const clamped = clampEquipmentPayload(rawItem);
            const docId = sanitizeId(rawItem.id || clamped.idCodigo);
            const ref = doc(db, itemsPath, docId);
            const existing = existingMap.get(docId);

            if (existing) {
              batch.update(ref, {
                ...clamped,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(ref, {
                ownerId: uid,
                ...clamped,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }

          batch.update(doc(db, 'workspaces', uid), {
            seeded: true,
            updatedAt: serverTimestamp(),
          });

          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, itemsPath);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, cloudItems]
  );

  const createItem = useCallback(
    async (values: EquipmentFormValues) => {
      const clamped = clampEquipmentPayload(values);
      const baseId = sanitizeId(clamped.idCodigo);

      if (!uid) {
        const exists = localItems.some((i) => i.id === baseId);
        const newId = exists ? sanitizeId(`${baseId}_${Date.now()}`) : baseId;
        const newItem: EquipmentItem = {
          id: newId,
          ownerId: 'local-preview',
          ...clamped,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        setLocalItems((prev) => [newItem, ...prev]);
        return;
      }

      setSyncingAction(true);
      const exists = cloudItems.some((i) => i.id === baseId);
      const docId = exists ? sanitizeId(`${baseId}_${Date.now()}`) : baseId;
      const path = `workspaces/${uid}/items/${docId}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          ...clamped,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, localItems, cloudItems]
  );

  const updateItem = useCallback(
    async (itemId: string, values: EquipmentFormValues) => {
      const clamped = clampEquipmentPayload(values);
      if (!uid) {
        setLocalItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? { ...item, ...clamped, updatedAt: new Date() }
              : item
          )
        );
        return;
      }

      setSyncingAction(true);
      const path = `workspaces/${uid}/items/${itemId}`;
      try {
        await updateDoc(doc(db, path), {
          ...clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const quickUpdateCell = useCallback(
    async (item: EquipmentItem, patch: { saldo?: number; observacao?: string }) => {
      const nextSaldo =
        patch.saldo !== undefined
          ? Math.max(0, Math.min(1000000, Math.round(patch.saldo)))
          : item.saldo;
      const nextObs =
        patch.observacao !== undefined
          ? patch.observacao.trim().slice(0, 500)
          : item.observacao;

      if (nextSaldo === item.saldo && nextObs === item.observacao) return;

      if (!uid) {
        setLocalItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, saldo: nextSaldo, observacao: nextObs, updatedAt: new Date() }
              : it
          )
        );
        return;
      }

      const path = `workspaces/${uid}/items/${item.id}`;
      try {
        await updateDoc(doc(db, path), {
          saldo: nextSaldo,
          observacao: nextObs,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid]
  );

  const deleteItem = useCallback(
    async (itemId: string) => {
      if (!uid) {
        setLocalItems((prev) => prev.filter((item) => item.id !== itemId));
        return;
      }

      setSyncingAction(true);
      const path = `workspaces/${uid}/items/${itemId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const recordMovement = useCallback(
    async (params: {
      item: EquipmentItem;
      tipo: MovementType;
      quantidade: number;
      responsavel: string;
      motivo: string;
    }) => {
      const { item, tipo, quantidade, responsavel, motivo } = params;
      const qty = Math.max(0, Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(quantidade) || 0)));
      const saldoAnterior = Math.max(0, Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(item.saldo) || 0)));
      let saldoPosterior = saldoAnterior;

      if (tipo === 'ENTRADA' || tipo === 'DEVOLUCAO') {
        saldoPosterior = Math.min(FIELD_LIMITS.saldoMax, saldoAnterior + qty);
      } else if (tipo === 'SAIDA') {
        saldoPosterior = Math.max(0, saldoAnterior - qty);
      } else if (tipo === 'AJUSTE') {
        saldoPosterior = Math.max(0, Math.min(FIELD_LIMITS.saldoMax, qty));
      }

      const cleanResp = responsavel.trim().slice(0, FIELD_LIMITS.responsavelMax) || 'Almoxarifado';
      const cleanMotivo = motivo.trim().slice(0, FIELD_LIMITS.motivoMax);

      if (!uid) {
        setLocalItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, saldo: saldoPosterior, updatedAt: new Date() }
              : it
          )
        );
        const mov: StockMovement = {
          id: `MOV_${Date.now()}`,
          ownerId: 'local-preview',
          itemId: item.id,
          idCodigo: item.idCodigo,
          descricao: item.descricao,
          tipo,
          quantidade: qty,
          saldoAnterior,
          saldoPosterior,
          responsavel: cleanResp,
          motivo: cleanMotivo,
          createdAt: new Date(),
        };
        setLocalMovements((prev) => [mov, ...prev]);
        return;
      }

      setSyncingAction(true);
      const itemPath = `workspaces/${uid}/items/${item.id}`;
      const movId = sanitizeId(`MOV_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const movPath = `workspaces/${uid}/movements/${movId}`;

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, itemPath), {
          saldo: saldoPosterior,
          observacao: item.observacao,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, movPath), {
          ownerId: uid,
          itemId: item.id,
          idCodigo: item.idCodigo,
          descricao: item.descricao,
          tipo,
          quantidade: qty,
          saldoAnterior,
          saldoPosterior,
          responsavel: cleanResp,
          motivo: cleanMotivo,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, movPath);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const importItems = useCallback(
    async (parsedItems: EquipmentItem[]) => {
      if (!uid) {
        setLocalItems((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const nextItem of parsedItems) {
            map.set(nextItem.id, { ...nextItem, ownerId: 'local-preview' });
          }
          return Array.from(map.values());
        });
        return;
      }
      await seedBaseCatalog(parsedItems);
    },
    [uid, seedBaseCatalog]
  );

  const createCollaborator = useCallback(
    async (values: CollaboratorFormValues) => {
      const clamped = clampCollaboratorPayload(values);
      const docId = sanitizeId(
        `COL_${clamped.matricula || Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      );

      if (!uid) {
        const newCol: Collaborator = {
          id: docId,
          ownerId: 'local-preview',
          ...clamped,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        setLocalCollaborators((prev) =>
          [...prev, newCol].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        );
        return;
      }

      setSyncingAction(true);
      const path = `workspaces/${uid}/collaborators/${docId}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: uid,
          ...clamped,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const updateCollaborator = useCallback(
    async (collaboratorId: string, values: CollaboratorFormValues) => {
      const clamped = clampCollaboratorPayload(values);
      if (!uid) {
        setLocalCollaborators((prev) =>
          prev
            .map((c) =>
              c.id === collaboratorId
                ? { ...c, ...clamped, updatedAt: new Date() }
                : c
            )
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        );
        return;
      }

      setSyncingAction(true);
      const path = `workspaces/${uid}/collaborators/${collaboratorId}`;
      try {
        await updateDoc(doc(db, path), {
          ...clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const deleteCollaborator = useCallback(
    async (collaboratorId: string) => {
      if (!uid) {
        setLocalCollaborators((prev) => prev.filter((c) => c.id !== collaboratorId));
        return;
      }

      setSyncingAction(true);
      const path = `workspaces/${uid}/collaborators/${collaboratorId}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const deleteCollaboratorsBatch = useCallback(
    async (
      collaboratorIds: string[],
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      const uniqueIds = Array.from(new Set(collaboratorIds.filter(Boolean)));
      const total = uniqueIds.length;
      if (total === 0) return { removed: 0, failed: 0, lastError: null };

      if (!uid) {
        const idSet = new Set(uniqueIds);
        setLocalCollaborators((prev) => prev.filter((c) => !idSet.has(c.id)));
        onProgress?.({ done: total, total, failed: 0 });
        return { removed: total, failed: 0, lastError: null };
      }

      setSyncingAction(true);
      const colPath = `workspaces/${uid}/collaborators`;
      const BATCH_SIZE = 450;
      const FALLBACK_WAVE_SIZE = 20;
      let removed = 0;
      let failed = 0;
      let lastError: string | null = null;
      const removedIds = new Set<string>();

      try {
        for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
          const chunk = uniqueIds.slice(i, i + BATCH_SIZE);
          try {
            const batch = writeBatch(db);
            for (const colId of chunk) {
              batch.delete(doc(db, colPath, colId));
            }
            await batch.commit();
            for (const colId of chunk) {
              removedIds.add(colId);
            }
            removed += chunk.length;
            onProgress?.({ done: removed + failed, total, failed });
          } catch (batchErr) {
            console.warn('writeBatch falhou, tentando exclusão paralela direta:', batchErr);
            let abortFallback = false;
            for (let j = 0; j < chunk.length; j += FALLBACK_WAVE_SIZE) {
              const wave = chunk.slice(j, j + FALLBACK_WAVE_SIZE);
              const results = await Promise.allSettled(
                wave.map((colId) => deleteDoc(doc(db, colPath, colId)))
              );

              let waveFailures = 0;
              results.forEach((res, idx) => {
                if (res.status === 'fulfilled') {
                  removed += 1;
                  removedIds.add(wave[idx]);
                } else {
                  failed += 1;
                  waveFailures += 1;
                  const reason = res.reason as { code?: string; message?: string } | undefined;
                  const code = reason?.code ? `[${reason.code}] ` : '';
                  const msg =
                    reason instanceof Error
                      ? reason.message
                      : String(reason?.message || reason || 'Erro desconhecido');
                  lastError = `${code}${msg}`;
                }
              });

              onProgress?.({ done: removed + failed, total, failed });

              if (waveFailures === wave.length && removed === 0) {
                abortFallback = true;
                break;
              }
            }
            if (abortFallback) break;
          }
        }

        if (removedIds.size > 0) {
          setCloudCollaborators((prev) => prev.filter((c) => !removedIds.has(c.id)));
        }

        return { removed, failed, lastError };
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const clearCorruptedCollaborators = useCallback(
    async (
      targetIds: string[],
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      return deleteCollaboratorsBatch(targetIds, onProgress);
    },
    [deleteCollaboratorsBatch]
  );

  const deleteAllCollaborators = useCallback(
    async (
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      if (!uid) {
        const count = localCollaborators.length;
        setLocalCollaborators([]);
        onProgress?.({ done: count, total: count, failed: 0 });
        return { removed: count, failed: 0, lastError: null };
      }

      setSyncingAction(true);
      const colPath = `workspaces/${uid}/collaborators`;
      const BATCH_SIZE = 450;
      const FALLBACK_WAVE_SIZE = 20;
      const MAX_ROUNDS = 50; // safely handles up to 22,500 documents in a single click
      let removed = 0;
      let failed = 0;
      let lastError: string | null = null;
      const removedIds = new Set<string>();
      const failedIds = new Set<string>();
      let estimatedTotal = cloudCollaborators.length;

      try {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          let snap;
          try {
            snap = await getDocs(
              query(
                collection(db, colPath),
                where('ownerId', '==', uid),
                limit(BATCH_SIZE)
              )
            );
          } catch (queryErr) {
            const reason = queryErr as { code?: string; message?: string } | undefined;
            const code = reason?.code ? `[${reason.code}] ` : '';
            const msg =
              reason instanceof Error
                ? reason.message
                : String(reason?.message || reason || 'Erro ao buscar colaboradores');
            lastError = `${code}${msg}`;
            failed += Math.max(1, cloudCollaborators.length - removed);
            break;
          }

          if (snap.empty) break;

          const docsToDelete = snap.docs.filter((d) => !failedIds.has(d.id));
          if (docsToDelete.length === 0) break;

          if (removed + failed + docsToDelete.length > estimatedTotal) {
            estimatedTotal = removed + failed + docsToDelete.length;
          }

          let roundRemoved = 0;
          try {
            const batch = writeBatch(db);
            for (const d of docsToDelete) {
              batch.delete(d.ref);
            }
            await batch.commit();
            for (const d of docsToDelete) {
              removedIds.add(d.id);
            }
            removed += docsToDelete.length;
            roundRemoved = docsToDelete.length;
            onProgress?.({ done: removed + failed, total: estimatedTotal, failed });
          } catch (batchErr) {
            console.warn('writeBatch falhou em deleteAllCollaborators, usando exclusão direta:', batchErr);
            let abortAll = false;
            for (let j = 0; j < docsToDelete.length; j += FALLBACK_WAVE_SIZE) {
              const wave = docsToDelete.slice(j, j + FALLBACK_WAVE_SIZE);
              const results = await Promise.allSettled(wave.map((d) => deleteDoc(d.ref)));

              let waveFailures = 0;
              results.forEach((res, idx) => {
                const targetDoc = wave[idx];
                if (res.status === 'fulfilled') {
                  removed += 1;
                  roundRemoved += 1;
                  removedIds.add(targetDoc.id);
                } else {
                  failed += 1;
                  waveFailures += 1;
                  failedIds.add(targetDoc.id);
                  const reason = res.reason as { code?: string; message?: string } | undefined;
                  const code = reason?.code ? `[${reason.code}] ` : '';
                  const msg =
                    reason instanceof Error
                      ? reason.message
                      : String(reason?.message || reason || 'Erro desconhecido');
                  lastError = `${code}${msg}`;
                }
              });

              onProgress?.({ done: removed + failed, total: estimatedTotal, failed });

              if (waveFailures === wave.length && roundRemoved === 0) {
                abortAll = true;
                break;
              }
            }
            if (abortAll) break;
          }

          if (roundRemoved === 0) break;
          if (snap.docs.length < BATCH_SIZE) break;
        }

        if (removedIds.size > 0) {
          setCloudCollaborators((prev) => prev.filter((c) => !removedIds.has(c.id)));
        }

        return { removed, failed, lastError };
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, localCollaborators.length, cloudCollaborators.length]
  );

  const importCollaborators = useCallback(
    async (entries: CollaboratorFormValues[]) => {
      if (entries.length === 0) return;

      const findMatch = (
        list: Collaborator[],
        clamped: CollaboratorFormValues
      ): Collaborator | undefined => {
        const matKey = clamped.matricula.trim().toUpperCase();
        const nomeKey = clamped.nome.trim().toUpperCase();
        if (matKey) {
          const byMat = list.find((c) => c.matricula.trim().toUpperCase() === matKey);
          if (byMat) return byMat;
          // Only match by name if the existing DB record has no matricula yet
          return list.find(
            (c) => !c.matricula.trim() && c.nome.trim().toUpperCase() === nomeKey
          );
        }
        return list.find((c) => c.nome.trim().toUpperCase() === nomeKey);
      };

      const mergeWithExistingMatricula = (
        existing: Collaborator,
        clamped: CollaboratorFormValues
      ): CollaboratorFormValues => ({
        ...clamped,
        matricula: existing.matricula.trim() ? existing.matricula.trim() : clamped.matricula,
      });

      if (!uid) {
        setLocalCollaborators((prev) => {
          const next = [...prev];
          entries.forEach((raw, idx) => {
            const clamped = clampCollaboratorPayload(raw);
            if (clamped.nome.length < 2) return;
            const existing = findMatch(next, clamped);
            if (existing) {
              const pos = next.findIndex((c) => c.id === existing.id);
              if (pos >= 0) {
                next[pos] = {
                  ...existing,
                  ...mergeWithExistingMatricula(existing, clamped),
                  updatedAt: new Date(),
                };
              }
            } else {
              const docId = sanitizeId(
                `COL_${clamped.matricula || Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`
              );
              next.push({
                id: docId,
                ownerId: 'local-preview',
                ...clamped,
                createdAt: new Date(),
                updatedAt: new Date(),
              });
            }
          });
          return next.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        });
        return;
      }

      setSyncingAction(true);
      const colPath = `workspaces/${uid}/collaborators`;
      const CHUNK_SIZE = 8;
      try {
        const workingExisting = [...cloudCollaborators];
        const pendingByKey = new Map<string, CollaboratorFormValues>();
        for (const raw of entries) {
          const clamped = clampCollaboratorPayload(raw);
          if (clamped.nome.length < 2) continue;
          const dedupKey = clamped.matricula
            ? `M:${clamped.matricula.trim().toUpperCase()}`
            : `N:${clamped.nome.trim().toUpperCase()}`;
          pendingByKey.set(dedupKey, clamped);
        }
        const uniqueEntries = Array.from(pendingByKey.values());

        for (let i = 0; i < uniqueEntries.length; i += CHUNK_SIZE) {
          const chunk = uniqueEntries.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          let ops = 0;

          chunk.forEach((clamped, idx) => {
            const existing = findMatch(workingExisting, clamped);
            if (existing) {
              const merged = mergeWithExistingMatricula(existing, clamped);
              const ref = doc(db, colPath, existing.id);
              batch.update(ref, {
                ...merged,
                updatedAt: serverTimestamp(),
              });
              const existingIdx = workingExisting.findIndex((c) => c.id === existing.id);
              if (existingIdx >= 0) {
                workingExisting[existingIdx] = { ...existing, ...merged };
              }
              ops += 1;
            } else {
              const docId = sanitizeId(
                `COL_${clamped.matricula || Date.now()}_${i + idx}_${Math.random().toString(36).slice(2, 5)}`
              );
              const ref = doc(db, colPath, docId);
              batch.set(ref, {
                ownerId: uid,
                ...clamped,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              workingExisting.push({
                id: docId,
                ownerId: uid,
                ...clamped,
              });
              ops += 1;
            }
          });

          if (ops > 0) {
            await batch.commit();
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, colPath);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, cloudCollaborators]
  );

  const createFichaEpi = useCallback(
    async (input: {
      collaboratorId: string;
      nome: string;
      matricula: string;
      funcao: string;
      numeroBotina: string;
      numeroCalca: string;
      dataAdmissao: string;
      dataDemissao: string;
      entries: Array<{
        quantidade: number;
        descricao: string;
        ca: string;
        validadeCa: string;
        dataEntrega: string;
      }>;
    }): Promise<FichaEpi> => {
      const sourceList = uid ? cloudFichasEpi : localFichasEpi;
      const maxSeq = sourceList.reduce((acc, f) => {
        const match = f.numero.match(/(\d+)$/);
        const num = match ? Number(match[1]) : 0;
        return Number.isFinite(num) && num > acc ? num : acc;
      }, 0);
      const numero = String(maxSeq + 1).padStart(4, '0');
      const safeColId =
        input.collaboratorId && FIELD_LIMITS.idPattern.test(input.collaboratorId)
          ? input.collaboratorId.slice(0, 128)
          : '';
      const cleanNome = input.nome.trim().slice(0, FIELD_LIMITS.nomeMax);
      const cleanMatricula = input.matricula.trim().slice(0, FIELD_LIMITS.matriculaMax);
      const cleanFuncao = input.funcao.trim().slice(0, FIELD_LIMITS.funcaoMax);
      const cleanBotina = input.numeroBotina.trim().slice(0, FIELD_LIMITS.fichaExtraMax);
      const cleanCalca = input.numeroCalca.trim().slice(0, FIELD_LIMITS.fichaExtraMax);
      const cleanAdmissao = input.dataAdmissao.trim().slice(0, FIELD_LIMITS.fichaExtraMax);
      const cleanDemissao = input.dataDemissao.trim().slice(0, FIELD_LIMITS.fichaExtraMax);
      const cleanEntries = input.entries
        .filter((e) => e.descricao.trim().length > 0)
        .slice(0, 200)
        .map((e) => ({
          quantidade: Math.max(
            1,
            Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(e.quantidade) || 1))
          ),
          descricao: e.descricao.trim().slice(0, FIELD_LIMITS.descricaoMax),
          ca: e.ca.trim().slice(0, FIELD_LIMITS.caMax),
          validadeCa: e.validadeCa.trim().slice(0, FIELD_LIMITS.validadeCaMax),
          dataEntrega: e.dataEntrega.trim().slice(0, FIELD_LIMITS.fichaExtraMax),
        }));

      const fichaId = sanitizeId(
        `FICHA_${numero}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      );

      if (!uid) {
        const now = new Date();
        const createdFicha: FichaEpi = {
          id: fichaId,
          ownerId: 'local-preview',
          numero,
          collaboratorId: safeColId,
          nome: cleanNome,
          matricula: cleanMatricula,
          funcao: cleanFuncao,
          numeroBotina: cleanBotina,
          numeroCalca: cleanCalca,
          dataAdmissao: cleanAdmissao,
          dataDemissao: cleanDemissao,
          itemCount: cleanEntries.length,
          createdAt: now,
        };
        const createdEntries: FichaEpiEntry[] = cleanEntries.map((entry, idx) => ({
          id: `ENT_${idx + 1}_${Date.now()}`,
          ownerId: 'local-preview',
          fichaId,
          ...entry,
          createdAt: now,
        }));
        setLocalFichasEpi((prev) => [createdFicha, ...prev]);
        setLocalFichaEntries((prev) => ({ ...prev, [fichaId]: createdEntries }));
        return createdFicha;
      }

      setSyncingAction(true);
      const fichaPath = `workspaces/${uid}/fichasEpi/${fichaId}`;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, fichaPath), {
          ownerId: uid,
          numero,
          collaboratorId: safeColId,
          nome: cleanNome,
          matricula: cleanMatricula,
          funcao: cleanFuncao,
          numeroBotina: cleanBotina,
          numeroCalca: cleanCalca,
          dataAdmissao: cleanAdmissao,
          dataDemissao: cleanDemissao,
          itemCount: cleanEntries.length,
          createdAt: serverTimestamp(),
        });
        cleanEntries.forEach((entry, idx) => {
          const entryId = sanitizeId(`ENT_${idx + 1}_${Date.now()}`);
          const entryPath = `${fichaPath}/entries/${entryId}`;
          batch.set(doc(db, entryPath), {
            ownerId: uid,
            fichaId,
            ...entry,
            createdAt: serverTimestamp(),
          });
        });
        await batch.commit();

        return {
          id: fichaId,
          ownerId: uid,
          numero,
          collaboratorId: safeColId,
          nome: cleanNome,
          matricula: cleanMatricula,
          funcao: cleanFuncao,
          numeroBotina: cleanBotina,
          numeroCalca: cleanCalca,
          dataAdmissao: cleanAdmissao,
          dataDemissao: cleanDemissao,
          itemCount: cleanEntries.length,
          createdAt: new Date(),
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, fichaPath);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, cloudFichasEpi, localFichasEpi]
  );

  const getFichaEpiEntries = useCallback(
    async (fichaId: string): Promise<FichaEpiEntry[]> => {
      if (!uid) {
        return localFichaEntries[fichaId] || [];
      }
      const entriesPath = `workspaces/${uid}/fichasEpi/${fichaId}/entries`;
      try {
        const q = query(
          collection(db, entriesPath),
          where('ownerId', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        return snap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            ownerId: String(raw.ownerId ?? uid),
            fichaId: String(raw.fichaId ?? fichaId),
            quantidade: Number(raw.quantidade) || 1,
            descricao: String(raw.descricao ?? ''),
            ca: String(raw.ca ?? ''),
            validadeCa: String(raw.validadeCa ?? ''),
            dataEntrega: String(raw.dataEntrega ?? ''),
            createdAt: raw.createdAt,
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, entriesPath);
      }
    },
    [uid, localFichaEntries]
  );

  const deleteAllMovements = useCallback(
    async (
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      if (!uid) {
        const count = localMovements.length;
        setLocalMovements([]);
        onProgress?.({ done: count, total: count, failed: 0 });
        return { removed: count, failed: 0, lastError: null };
      }

      setSyncingAction(true);
      const movPath = `workspaces/${uid}/movements`;
      const BATCH_SIZE = 450;
      const FALLBACK_WAVE_SIZE = 20;
      const MAX_ROUNDS = 50;
      let removed = 0;
      let failed = 0;
      let lastError: string | null = null;
      const removedIds = new Set<string>();
      const failedIds = new Set<string>();
      let estimatedTotal = cloudMovements.length;

      try {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          let snap;
          try {
            snap = await getDocs(
              query(
                collection(db, movPath),
                where('ownerId', '==', uid),
                limit(BATCH_SIZE)
              )
            );
          } catch (queryErr) {
            const reason = queryErr as { code?: string; message?: string } | undefined;
            const code = reason?.code ? `[${reason.code}] ` : '';
            const msg =
              reason instanceof Error
                ? reason.message
                : String(reason?.message || reason || 'Erro ao buscar movimentações');
            lastError = `${code}${msg}`;
            failed += Math.max(1, cloudMovements.length - removed);
            break;
          }

          if (snap.empty) break;

          const docsToDelete = snap.docs.filter((d) => !failedIds.has(d.id));
          if (docsToDelete.length === 0) break;

          if (removed + failed + docsToDelete.length > estimatedTotal) {
            estimatedTotal = removed + failed + docsToDelete.length;
          }

          let roundRemoved = 0;
          try {
            const batch = writeBatch(db);
            for (const d of docsToDelete) {
              batch.delete(d.ref);
            }
            await batch.commit();
            for (const d of docsToDelete) {
              removedIds.add(d.id);
            }
            removed += docsToDelete.length;
            roundRemoved = docsToDelete.length;
            onProgress?.({ done: removed + failed, total: estimatedTotal, failed });
          } catch (batchErr) {
            console.warn('writeBatch falhou em deleteAllMovements, usando exclusão direta:', batchErr);
            let abortAll = false;
            for (let j = 0; j < docsToDelete.length; j += FALLBACK_WAVE_SIZE) {
              const wave = docsToDelete.slice(j, j + FALLBACK_WAVE_SIZE);
              const results = await Promise.allSettled(wave.map((d) => deleteDoc(d.ref)));

              let waveFailures = 0;
              results.forEach((res, idx) => {
                const targetDoc = wave[idx];
                if (res.status === 'fulfilled') {
                  removed += 1;
                  roundRemoved += 1;
                  removedIds.add(targetDoc.id);
                } else {
                  failed += 1;
                  waveFailures += 1;
                  failedIds.add(targetDoc.id);
                  const reason = res.reason as { code?: string; message?: string } | undefined;
                  const code = reason?.code ? `[${reason.code}] ` : '';
                  const msg =
                    reason instanceof Error
                      ? reason.message
                      : String(reason?.message || reason || 'Erro desconhecido');
                  lastError = `${code}${msg}`;
                }
              });

              onProgress?.({ done: removed + failed, total: estimatedTotal, failed });

              if (waveFailures === wave.length && removed === 0) {
                abortAll = true;
                break;
              }
            }
            if (abortAll) break;
          }

          if (roundRemoved === 0) break;
        }

        if (removedIds.size > 0) {
          setCloudMovements((prev) => prev.filter((m) => !removedIds.has(m.id)));
        }

        return { removed, failed, lastError };
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, cloudMovements.length, localMovements.length]
  );

  const deleteFichaEpi = useCallback(
    async (fichaId: string): Promise<void> => {
      if (!uid) {
        setLocalFichasEpi((prev) => prev.filter((f) => f.id !== fichaId));
        setLocalFichaEntries((prev) => {
          const next = { ...prev };
          delete next[fichaId];
          return next;
        });
        return;
      }

      setSyncingAction(true);
      const fichaPath = `workspaces/${uid}/fichasEpi/${fichaId}`;
      const entriesPath = `${fichaPath}/entries`;
      try {
        // Delete child entries first (or together in the same batch)
        const entriesSnap = await getDocs(
          query(
            collection(db, entriesPath),
            where('ownerId', '==', uid),
            limit(200)
          )
        );
        const batch = writeBatch(db);
        entriesSnap.docs.forEach((d) => batch.delete(d.ref));
        batch.delete(doc(db, fichaPath));
        await batch.commit();
        setCloudFichasEpi((prev) => prev.filter((f) => f.id !== fichaId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, fichaPath);
      } finally {
        setSyncingAction(false);
      }
    },
    [uid]
  );

  const deleteAllFichasEpi = useCallback(
    async (): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      if (!uid) {
        const count = localFichasEpi.length;
        setLocalFichasEpi([]);
        setLocalFichaEntries({});
        return { removed: count, failed: 0, lastError: null };
      }

      setSyncingAction(true);
      const fichasColPath = `workspaces/${uid}/fichasEpi`;
      let removed = 0;
      let failed = 0;
      let lastError: string | null = null;
      const removedIds = new Set<string>();

      try {
        const snap = await getDocs(
          query(
            collection(db, fichasColPath),
            where('ownerId', '==', uid),
            limit(200)
          )
        );

        for (const fichaDoc of snap.docs) {
          try {
            const entriesSnap = await getDocs(
              query(
                collection(db, `${fichasColPath}/${fichaDoc.id}/entries`),
                where('ownerId', '==', uid),
                limit(200)
              )
            );
            const batch = writeBatch(db);
            entriesSnap.docs.forEach((entryDoc) => batch.delete(entryDoc.ref));
            batch.delete(fichaDoc.ref);
            await batch.commit();
            removed += 1;
            removedIds.add(fichaDoc.id);
          } catch (err) {
            failed += 1;
            const reason = err as { code?: string; message?: string } | undefined;
            const code = reason?.code ? `[${reason.code}] ` : '';
            const msg =
              reason instanceof Error
                ? reason.message
                : String(reason?.message || reason || 'Erro ao apagar ficha');
            lastError = `${code}${msg}`;
          }
        }

        if (removedIds.size > 0) {
          setCloudFichasEpi((prev) => prev.filter((f) => !removedIds.has(f.id)));
        }
        return { removed, failed, lastError };
      } finally {
        setSyncingAction(false);
      }
    },
    [uid, localFichasEpi.length]
  );

  return useMemo(
    () => ({
      user,
      authReady,
      isCloudMode,
      loadingCloud,
      syncingAction,
      authError,
      clearAuthError,
      syncError,
      clearSyncError,
      driveConnected,
      driveProfile,
      driveDbMeta,
      driveSyncState,
      driveError,
      clearDriveError,
      connectGoogleDriveDb,
      saveGoogleDriveDbNow,
      reloadFromGoogleDriveDb,
      disconnectGoogleDriveDb,
      items,
      movements,
      collaborators,
      fichasEpi,
      handleSignIn,
      handleSignOut,
      seedBaseCatalog,
      createItem,
      updateItem,
      quickUpdateCell,
      deleteItem,
      recordMovement,
      deleteAllMovements,
      importItems,
      createCollaborator,
      updateCollaborator,
      deleteCollaborator,
      deleteCollaboratorsBatch,
      deleteAllCollaborators,
      clearCorruptedCollaborators,
      importCollaborators,
      createFichaEpi,
      getFichaEpiEntries,
      deleteFichaEpi,
      deleteAllFichasEpi,
    }),
    [
      user,
      authReady,
      isCloudMode,
      loadingCloud,
      syncingAction,
      authError,
      clearAuthError,
      syncError,
      clearSyncError,
      driveConnected,
      driveProfile,
      driveDbMeta,
      driveSyncState,
      driveError,
      clearDriveError,
      connectGoogleDriveDb,
      saveGoogleDriveDbNow,
      reloadFromGoogleDriveDb,
      disconnectGoogleDriveDb,
      items,
      movements,
      collaborators,
      fichasEpi,
      handleSignIn,
      handleSignOut,
      seedBaseCatalog,
      createItem,
      updateItem,
      quickUpdateCell,
      deleteItem,
      recordMovement,
      deleteAllMovements,
      importItems,
      createCollaborator,
      updateCollaborator,
      deleteCollaborator,
      deleteCollaboratorsBatch,
      deleteAllCollaborators,
      clearCorruptedCollaborators,
      importCollaborators,
      createFichaEpi,
      getFichaEpiEntries,
      deleteFichaEpi,
      deleteAllFichasEpi,
    ]
  );
}
