import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_R2T_ITEMS } from '../data/seedCatalog';
import {
  DriveDatabaseSnapshot,
  DriveDbMeta,
  DriveProjectDeletedError,
  DriveUserProfile,
  disconnectDriveSession,
  downloadDatabaseBackupJson,
  fetchDriveUserProfile,
  getActiveDriveToken,
  isDeletedProjectMessage,
  isGoogleDriveConfigured,
  loadDriveDbMeta,
  loadLastBackupAt,
  loadLocalDbSnapshot,
  loadOrCreateDriveDatabase,
  readDriveDatabaseFile,
  requestDriveAccessTokenWithProfile,
  saveDriveDbMeta,
  saveDriveDatabase,
  saveLastBackupAt,
  saveLocalDbSnapshot,
} from '../utils/googleDriveDb';
import {
  Collaborator,
  CollaboratorFormValues,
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

function clampCollaboratorPayload(values: CollaboratorFormValues): CollaboratorFormValues {
  return {
    nome: sanitizeCollaboratorText(values.nome).slice(0, FIELD_LIMITS.nomeMax),
    matricula: sanitizeCollaboratorText(values.matricula).slice(0, FIELD_LIMITS.matriculaMax),
    funcao:
      sanitizeCollaboratorText(values.funcao).slice(0, FIELD_LIMITS.funcaoMax) ||
      'Técnico de Campo',
    equipe: sanitizeCollaboratorText(values.equipe).slice(0, FIELD_LIMITS.equipeMax),
    telefone: sanitizeCollaboratorText(values.telefone).slice(0, FIELD_LIMITS.telefoneMax),
    status: values.status || 'ATIVO',
  };
}

/**
 * Store principal do almoxarifado R2T Ferramental.
 * Sem banco Firestore: salva automaticamente no navegador (localStorage) e,
 * quando conectado, usa o arquivo r2t-almoxarifado-db.json no Google Drive como banco de dados.
 */
export function useInventoryStore() {
  const initialLocal = useMemo(() => loadLocalDbSnapshot(), []);
  const [items, setItems] = useState<EquipmentItem[]>(() =>
    Array.isArray(initialLocal?.items) && initialLocal.items.length > 0
      ? initialLocal.items
      : INITIAL_R2T_ITEMS
  );
  const [movements, setMovements] = useState<StockMovement[]>(() =>
    Array.isArray(initialLocal?.movements) ? initialLocal.movements : []
  );
  const [collaborators, setCollaborators] = useState<Collaborator[]>(() =>
    Array.isArray(initialLocal?.collaborators) ? initialLocal.collaborators : []
  );
  const [fichasEpi, setFichasEpi] = useState<FichaEpi[]>(() =>
    Array.isArray(initialLocal?.fichasEpi) ? initialLocal.fichasEpi : []
  );
  const [fichaEntries, setFichaEntries] = useState<Record<string, FichaEpiEntry[]>>(() =>
    initialLocal?.fichaEntries && typeof initialLocal.fichaEntries === 'object'
      ? initialLocal.fichaEntries
      : {}
  );

  // Google Drive JSON database state (gestao-c8a42 OAuth via Firebase Auth popup)
  const driveConfigured = useMemo(() => isGoogleDriveConfigured(), []);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveProfile, setDriveProfile] = useState<DriveUserProfile | null>(null);
  const [driveDbMeta, setDriveDbMeta] = useState<DriveDbMeta | null>(() =>
    isGoogleDriveConfigured() ? loadDriveDbMeta() : null
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => loadLastBackupAt());
  const [driveSyncState, setDriveSyncState] = useState<
    'idle' | 'connecting' | 'saving' | 'loading' | 'error'
  >('idle');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [syncingAction] = useState(false);

  const suppressNextDriveSaveRef = useRef(false);
  const driveSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDriveError = useCallback(() => setDriveError(null), []);

  // Automatic local offline mirror (no tokens stored)
  useEffect(() => {
    if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    localSaveTimerRef.current = setTimeout(() => {
      const snapshot: DriveDatabaseSnapshot = {
        version: 1,
        unitCode: 'R2T-AMOX.FSA',
        updatedAt: new Date().toISOString(),
        items,
        movements,
        collaborators,
        fichasEpi,
        fichaEntries,
      };
      saveLocalDbSnapshot(snapshot);
    }, 400);
    return () => {
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    };
  }, [items, movements, collaborators, fichasEpi, fichaEntries]);

  // Debounced auto-save to Google Drive JSON database whenever data mutates
  useEffect(() => {
    if (!driveConnected || !driveDbMeta?.fileId) return;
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
          items,
          movements,
          collaborators,
          fichasEpi,
          fichaEntries,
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
        if (err instanceof DriveProjectDeletedError || isDeletedProjectMessage(msg)) {
          setDriveConnected(false);
          setDriveDbMeta(null);
          setDriveError(null);
          setDriveSyncState('idle');
          return;
        }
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
  }, [driveConnected, driveDbMeta, items, movements, collaborators, fichasEpi, fichaEntries]);

  const applyDriveSnapshot = useCallback((snapshot: DriveDatabaseSnapshot) => {
    suppressNextDriveSaveRef.current = true;
    setItems(snapshot.items.length > 0 ? snapshot.items : INITIAL_R2T_ITEMS);
    setMovements(snapshot.movements);
    setCollaborators(snapshot.collaborators);
    setFichasEpi(snapshot.fichasEpi);
    setFichaEntries(snapshot.fichaEntries);
    saveLocalDbSnapshot(snapshot);
  }, []);

  const connectGoogleDriveDb = useCallback(async () => {
    setDriveError(null);
    setDriveSyncState('connecting');
    try {
      const { accessToken: token, profile: authProfile } =
        await requestDriveAccessTokenWithProfile({ prompt: 'select_account' });
      const profile = authProfile || (await fetchDriveUserProfile(token));
      setDriveProfile(profile);

      const currentSnapshot: DriveDatabaseSnapshot = {
        version: 1,
        unitCode: 'R2T-AMOX.FSA',
        updatedAt: new Date().toISOString(),
        items,
        movements,
        collaborators,
        fichasEpi,
        fichaEntries,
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
      if (err instanceof DriveProjectDeletedError || isDeletedProjectMessage(msg)) {
        setDriveConnected(false);
        setDriveDbMeta(null);
        setDriveError(null);
        setDriveSyncState('idle');
        throw err;
      }
      setDriveError(msg);
      setDriveSyncState('error');
      throw err;
    }
  }, [applyDriveSnapshot, collaborators, fichaEntries, fichasEpi, items, movements]);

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
        items,
        movements,
        collaborators,
        fichasEpi,
        fichaEntries,
      });
      const nextMeta: DriveDbMeta = { ...driveDbMeta, lastSyncedAt: savedAt };
      setDriveDbMeta(nextMeta);
      saveDriveDbMeta(nextMeta);
      setDriveSyncState('idle');
      return savedAt;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao salvar dados no Google Drive.';
      if (err instanceof DriveProjectDeletedError || isDeletedProjectMessage(msg)) {
        setDriveConnected(false);
        setDriveDbMeta(null);
        setDriveError(null);
        setDriveSyncState('idle');
        throw err;
      }
      setDriveError(msg);
      setDriveSyncState('error');
      if (err instanceof Error && err.name === 'DriveAuthError') {
        setDriveConnected(false);
      }
      throw err;
    }
  }, [collaborators, driveDbMeta, fichaEntries, fichasEpi, items, movements]);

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
      if (err instanceof DriveProjectDeletedError || isDeletedProjectMessage(msg)) {
        setDriveConnected(false);
        setDriveDbMeta(null);
        setDriveError(null);
        setDriveSyncState('idle');
        throw err;
      }
      setDriveError(msg);
      setDriveSyncState('error');
      if (err instanceof Error && err.name === 'DriveAuthError') {
        setDriveConnected(false);
      }
      throw err;
    }
  }, [applyDriveSnapshot, driveDbMeta]);

  const exportLocalBackupJson = useCallback(() => {
    const nowIso = new Date().toISOString();
    const snapshot: DriveDatabaseSnapshot = {
      version: 1,
      unitCode: 'R2T-AMOX.FSA',
      updatedAt: nowIso,
      items,
      movements,
      collaborators,
      fichasEpi,
      fichaEntries,
    };
    const fileName = downloadDatabaseBackupJson(snapshot);
    saveLastBackupAt(nowIso);
    setLastBackupAt(nowIso);
    return {
      fileName,
      itemsCount: items.length,
      movementsCount: movements.length,
      collaboratorsCount: collaborators.length,
      fichasCount: fichasEpi.length,
    };
  }, [collaborators, fichaEntries, fichasEpi, items, movements]);

  const restoreLocalBackupSnapshot = useCallback((snapshot: DriveDatabaseSnapshot) => {
    setItems(snapshot.items.length > 0 ? snapshot.items : INITIAL_R2T_ITEMS);
    setMovements(snapshot.movements);
    setCollaborators(snapshot.collaborators);
    setFichasEpi(snapshot.fichasEpi);
    setFichaEntries(snapshot.fichaEntries);
    saveLocalDbSnapshot(snapshot);
  }, []);

  const disconnectGoogleDriveDb = useCallback(() => {
    if (driveSaveTimerRef.current) clearTimeout(driveSaveTimerRef.current);
    disconnectDriveSession();
    setDriveConnected(false);
    setDriveProfile(null);
    setDriveSyncState('idle');
    setDriveError(null);
  }, []);

  const seedBaseCatalog = useCallback(
    async (sourceItems: EquipmentItem[] = INITIAL_R2T_ITEMS) => {
      setItems(sourceItems);
    },
    []
  );

  const createItem = useCallback(async (values: EquipmentFormValues) => {
    const clamped = clampEquipmentPayload(values);
    const baseId = sanitizeId(clamped.idCodigo);
    setItems((prev) => {
      const exists = prev.some((i) => i.id === baseId);
      const newId = exists ? sanitizeId(`${baseId}_${Date.now()}`) : baseId;
      const newItem: EquipmentItem = {
        id: newId,
        ownerId: 'local',
        ...clamped,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      return [newItem, ...prev];
    });
  }, []);

  const updateItem = useCallback(
    async (itemId: string, values: EquipmentFormValues) => {
      const clamped = clampEquipmentPayload(values);
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, ...clamped, updatedAt: new Date() } : item
        )
      );
    },
    []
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

      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, saldo: nextSaldo, observacao: nextObs, updatedAt: new Date() }
            : it
        )
      );
    },
    []
  );

  const deleteItem = useCallback(async (itemId: string) => {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  }, []);

  const recordMovement = useCallback(
    async (params: {
      item: EquipmentItem;
      tipo: MovementType;
      quantidade: number;
      responsavel: string;
      motivo: string;
    }) => {
      const { item, tipo, quantidade, responsavel, motivo } = params;
      const qty = Math.max(
        0,
        Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(quantidade) || 0))
      );
      const saldoAnterior = Math.max(
        0,
        Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(item.saldo) || 0))
      );
      let saldoPosterior = saldoAnterior;

      if (tipo === 'ENTRADA' || tipo === 'DEVOLUCAO') {
        saldoPosterior = Math.min(FIELD_LIMITS.saldoMax, saldoAnterior + qty);
      } else if (tipo === 'SAIDA') {
        saldoPosterior = Math.max(0, saldoAnterior - qty);
      } else if (tipo === 'AJUSTE') {
        saldoPosterior = Math.max(0, Math.min(FIELD_LIMITS.saldoMax, qty));
      }

      const cleanResp =
        responsavel.trim().slice(0, FIELD_LIMITS.responsavelMax) || 'Almoxarifado';
      const cleanMotivo = motivo.trim().slice(0, FIELD_LIMITS.motivoMax);

      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, saldo: saldoPosterior, updatedAt: new Date() }
            : it
        )
      );
      const mov: StockMovement = {
        id: `MOV_${Date.now()}`,
        ownerId: 'local',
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
      setMovements((prev) => [mov, ...prev]);
    },
    []
  );

  const importItems = useCallback(async (parsedItems: EquipmentItem[]) => {
    setItems((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const nextItem of parsedItems) {
        map.set(nextItem.id, { ...nextItem, ownerId: 'local' });
      }
      return Array.from(map.values());
    });
  }, []);

  const createCollaborator = useCallback(async (values: CollaboratorFormValues) => {
    const clamped = clampCollaboratorPayload(values);
    const docId = sanitizeId(
      `COL_${clamped.matricula || Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    );
    const newCol: Collaborator = {
      id: docId,
      ownerId: 'local',
      ...clamped,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    setCollaborators((prev) =>
      [...prev, newCol].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    );
  }, []);

  const updateCollaborator = useCallback(
    async (collaboratorId: string, values: CollaboratorFormValues) => {
      const clamped = clampCollaboratorPayload(values);
      setCollaborators((prev) =>
        prev
          .map((c) =>
            c.id === collaboratorId
              ? { ...c, ...clamped, updatedAt: new Date() }
              : c
          )
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      );
    },
    []
  );

  const deleteCollaborator = useCallback(async (collaboratorId: string) => {
    setCollaborators((prev) => prev.filter((c) => c.id !== collaboratorId));
  }, []);

  const deleteCollaboratorsBatch = useCallback(
    async (
      collaboratorIds: string[],
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      const uniqueIds = Array.from(new Set(collaboratorIds.filter(Boolean)));
      const total = uniqueIds.length;
      if (total === 0) return { removed: 0, failed: 0, lastError: null };
      const idSet = new Set(uniqueIds);
      setCollaborators((prev) => prev.filter((c) => !idSet.has(c.id)));
      onProgress?.({ done: total, total, failed: 0 });
      return { removed: total, failed: 0, lastError: null };
    },
    []
  );

  const clearCorruptedCollaborators = useCallback(
    async (
      targetIds: string[],
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ) => deleteCollaboratorsBatch(targetIds, onProgress),
    [deleteCollaboratorsBatch]
  );

  const deleteAllCollaborators = useCallback(
    async (
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      const count = collaborators.length;
      setCollaborators([]);
      onProgress?.({ done: count, total: count, failed: 0 });
      return { removed: count, failed: 0, lastError: null };
    },
    [collaborators.length]
  );

  const importCollaborators = useCallback(async (entries: CollaboratorFormValues[]) => {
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
        return list.find(
          (c) => !c.matricula.trim() && c.nome.trim().toUpperCase() === nomeKey
        );
      }
      return list.find((c) => c.nome.trim().toUpperCase() === nomeKey);
    };

    setCollaborators((prev) => {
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
              ...clamped,
              matricula: existing.matricula.trim()
                ? existing.matricula.trim()
                : clamped.matricula,
              updatedAt: new Date(),
            };
          }
        } else {
          const docId = sanitizeId(
            `COL_${clamped.matricula || Date.now()}_${idx}_${Math.random()
              .toString(36)
              .slice(2, 5)}`
          );
          next.push({
            id: docId,
            ownerId: 'local',
            ...clamped,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      });
      return next.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    });
  }, []);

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
      const maxSeq = fichasEpi.reduce((acc, f) => {
        const match = f.numero.match(/(\d+)$/);
        const num = match ? Number(match[1]) : 0;
        return Number.isFinite(num) && num > acc ? num : acc;
      }, 0);
      const numero = String(maxSeq + 1).padStart(4, '0');
      const safeColId =
        input.collaboratorId && FIELD_LIMITS.idPattern.test(input.collaboratorId)
          ? input.collaboratorId.slice(0, 128)
          : '';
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
      const now = new Date();
      const createdFicha: FichaEpi = {
        id: fichaId,
        ownerId: 'local',
        numero,
        collaboratorId: safeColId,
        nome: input.nome.trim().slice(0, FIELD_LIMITS.nomeMax),
        matricula: input.matricula.trim().slice(0, FIELD_LIMITS.matriculaMax),
        funcao: input.funcao.trim().slice(0, FIELD_LIMITS.funcaoMax),
        numeroBotina: input.numeroBotina.trim().slice(0, FIELD_LIMITS.fichaExtraMax),
        numeroCalca: input.numeroCalca.trim().slice(0, FIELD_LIMITS.fichaExtraMax),
        dataAdmissao: input.dataAdmissao.trim().slice(0, FIELD_LIMITS.fichaExtraMax),
        dataDemissao: input.dataDemissao.trim().slice(0, FIELD_LIMITS.fichaExtraMax),
        itemCount: cleanEntries.length,
        createdAt: now,
      };
      const createdEntries: FichaEpiEntry[] = cleanEntries.map((entry, idx) => ({
        id: `ENT_${idx + 1}_${Date.now()}`,
        ownerId: 'local',
        fichaId,
        ...entry,
        createdAt: now,
      }));
      setFichasEpi((prev) => [createdFicha, ...prev]);
      setFichaEntries((prev) => ({ ...prev, [fichaId]: createdEntries }));
      return createdFicha;
    },
    [fichasEpi]
  );

  const getFichaEpiEntries = useCallback(
    async (fichaId: string): Promise<FichaEpiEntry[]> => fichaEntries[fichaId] || [],
    [fichaEntries]
  );

  const deleteAllMovements = useCallback(
    async (
      onProgress?: (progress: { done: number; total: number; failed: number }) => void
    ): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      const count = movements.length;
      setMovements([]);
      onProgress?.({ done: count, total: count, failed: 0 });
      return { removed: count, failed: 0, lastError: null };
    },
    [movements.length]
  );

  const deleteFichaEpi = useCallback(async (fichaId: string): Promise<void> => {
    setFichasEpi((prev) => prev.filter((f) => f.id !== fichaId));
    setFichaEntries((prev) => {
      const next = { ...prev };
      delete next[fichaId];
      return next;
    });
  }, []);

  const deleteAllFichasEpi = useCallback(
    async (): Promise<{ removed: number; failed: number; lastError: string | null }> => {
      const count = fichasEpi.length;
      setFichasEpi([]);
      setFichaEntries({});
      return { removed: count, failed: 0, lastError: null };
    },
    [fichasEpi.length]
  );

  return useMemo(
    () => ({
      syncingAction,
      driveConfigured,
      driveConnected,
      driveProfile,
      driveDbMeta,
      lastBackupAt,
      driveSyncState,
      driveError,
      clearDriveError,
      connectGoogleDriveDb,
      saveGoogleDriveDbNow,
      reloadFromGoogleDriveDb,
      disconnectGoogleDriveDb,
      exportLocalBackupJson,
      restoreLocalBackupSnapshot,
      items,
      movements,
      collaborators,
      fichasEpi,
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
      syncingAction,
      driveConfigured,
      driveConnected,
      driveProfile,
      driveDbMeta,
      lastBackupAt,
      driveSyncState,
      driveError,
      clearDriveError,
      connectGoogleDriveDb,
      saveGoogleDriveDbNow,
      reloadFromGoogleDriveDb,
      disconnectGoogleDriveDb,
      exportLocalBackupJson,
      restoreLocalBackupSnapshot,
      items,
      movements,
      collaborators,
      fichasEpi,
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
