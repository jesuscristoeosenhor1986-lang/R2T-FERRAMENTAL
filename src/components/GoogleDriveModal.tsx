import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Unlink,
  X,
} from 'lucide-react';
import { EquipmentItem } from '../types/inventory';
import { ItemReplenishmentMetric } from '../utils/inventoryMetrics';
import {
  clearGoogleAccessToken,
  getCurrentHostname,
  getFirebaseAuthSettingsUrl,
  getGoogleAccessToken,
  isGoogleDriveConfigured,
  isUnauthorizedDomainMessage,
  requestDriveAccessToken,
} from '../utils/googleAuth';
import {
  DriveAuthError,
  DriveFileSummary,
  LinkedDriveFile,
  clearSavedDriveLink,
  createGoogleSheetInDrive,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  listAppDriveFiles,
  loadSavedDriveLink,
  readGoogleSheetAsCsv,
  saveDriveLink,
  syncToExistingGoogleSheet,
  uploadXlsxToDrive,
} from '../utils/googleDrive';
import { exportDetailedSpreadsheetXlsxBlob } from '../utils/xlsxExport';
import { parseSpreadsheetCsvToItems } from '../data/seedCatalog';

interface GoogleDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  userEmail?: string | null;
  items: EquipmentItem[];
  metricsByItemId: Map<string, ItemReplenishmentMetric>;
  onImportItems: (items: EquipmentItem[]) => Promise<void>;
  onLinkedChange?: (link: LinkedDriveFile | null) => void;
  onToast: (message: string) => void;
}

type ConfirmAction =
  | { type: 'sync-sheet'; file: LinkedDriveFile }
  | { type: 'replace-xlsx'; file: LinkedDriveFile }
  | { type: 'import-sheet'; file: LinkedDriveFile };

export function GoogleDriveModal({
  isOpen,
  onClose,
  userId,
  userEmail,
  items,
  metricsByItemId,
  onImportItems,
  onLinkedChange,
  onToast,
}: GoogleDriveModalProps) {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleAccessToken()
  );
  const [linkedFile, setLinkedFile] = useState<LinkedDriveFile | null>(() =>
    loadSavedDriveLink(userId)
  );
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [newSheetTitle, setNewSheetTitle] = useState(
    'R2T_PLANILHA_COMPLETA_FEIRA_DE_SANTANA'
  );
  const [linkInput, setLinkInput] = useState('');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [domainCopied, setDomainCopied] = useState(false);

  useEffect(() => {
    setLinkedFile(loadSavedDriveLink(userId));
  }, [userId]);

  useEffect(() => {
    if (!isOpen) return;
    setAccessToken(getGoogleAccessToken());
    setErrorMessage(null);
    setConfirmAction(null);
  }, [isOpen]);

  const updateLinked = useCallback(
    (next: LinkedDriveFile | null) => {
      setLinkedFile(next);
      if (next) {
        saveDriveLink(userId, next);
      } else {
        clearSavedDriveLink(userId);
      }
      onLinkedChange?.(next);
    },
    [userId, onLinkedChange]
  );

  const handleDriveError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof DriveAuthError) {
      clearGoogleAccessToken();
      setAccessToken(null);
      setErrorMessage(err.message);
      return;
    }
    setErrorMessage(err instanceof Error ? err.message : fallback);
  }, []);

  const refreshFiles = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || accessToken || getGoogleAccessToken();
      if (!token) return;
      setLoadingFiles(true);
      try {
        const list = await listAppDriveFiles(token);
        setDriveFiles(list);
      } catch (err) {
        handleDriveError(err, 'Erro ao listar arquivos do Google Drive.');
      } finally {
        setLoadingFiles(false);
      }
    },
    [accessToken, handleDriveError]
  );

  useEffect(() => {
    if (isOpen && accessToken) {
      void refreshFiles(accessToken);
    }
  }, [isOpen, accessToken, refreshFiles]);

  const handleConnect = async () => {
    setBusyAction('auth');
    setErrorMessage(null);
    try {
      const token = await requestDriveAccessToken({ prompt: 'select_account' });
      setAccessToken(token);
      onToast('Google Drive conectado com sucesso.');
      await refreshFiles(token);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar ao Google Drive.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateGoogleSheet = async () => {
    const token = accessToken || getGoogleAccessToken();
    if (!token) {
      setErrorMessage('Conecte sua conta Google para criar a planilha no Drive.');
      return;
    }
    setBusyAction('create-sheet');
    setErrorMessage(null);
    try {
      const created = await createGoogleSheetInDrive(
        token,
        newSheetTitle,
        items,
        metricsByItemId
      );
      updateLinked(created);
      onToast(`Planilha Google "${created.name}" criada no Google Drive.`);
      await refreshFiles(token);
    } catch (err) {
      handleDriveError(err, 'Erro ao criar Planilha Google no Drive.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadNewXlsx = async () => {
    const token = accessToken || getGoogleAccessToken();
    if (!token) {
      setErrorMessage('Conecte sua conta Google para enviar o arquivo Excel.');
      return;
    }
    setBusyAction('upload-xlsx');
    setErrorMessage(null);
    try {
      const dateSuffix = new Date().toISOString().slice(0, 10);
      const baseTitle = newSheetTitle.trim() || `R2T_PLANILHA_COMPLETA_${dateSuffix}`;
      const blob = exportDetailedSpreadsheetXlsxBlob(items, metricsByItemId);
      const uploaded = await uploadXlsxToDrive(
        token,
        `${baseTitle}.xlsx`,
        blob,
        items.length
      );
      updateLinked(uploaded);
      onToast(`Backup Excel "${uploaded.name}" salvo no Google Drive.`);
      await refreshFiles(token);
    } catch (err) {
      handleDriveError(err, 'Erro ao enviar backup Excel para o Google Drive.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkByUrlOrId = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = accessToken || getGoogleAccessToken();
    if (!token) {
      setErrorMessage('Conecte sua conta Google antes de vincular uma planilha.');
      return;
    }
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setErrorMessage(
        'Cole uma URL válida do Planilhas Google (docs.google.com/spreadsheets/d/...) ou o ID do arquivo.'
      );
      return;
    }
    setBusyAction('link-url');
    setErrorMessage(null);
    try {
      const meta = await getSpreadsheetMetadata(token, id);
      const linked: LinkedDriveFile = {
        id: meta.spreadsheetId,
        name: meta.title,
        webViewLink: meta.spreadsheetUrl,
        kind: 'gsheet',
        sheetName: meta.sheetTitle,
      };
      updateLinked(linked);
      setLinkInput('');
      onToast(`Planilha "${meta.title}" vinculada com sucesso.`);
    } catch (err) {
      handleDriveError(err, 'Não foi possível vincular a planilha informada.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkListedFile = (file: DriveFileSummary) => {
    const linked: LinkedDriveFile = {
      id: file.id,
      name: file.name,
      webViewLink: file.webViewLink,
      kind: file.kind,
      lastSyncedAt: file.modifiedTime,
    };
    updateLinked(linked);
    onToast(`Arquivo "${file.name}" vinculado.`);
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const token = accessToken || getGoogleAccessToken();
    if (!token) {
      setConfirmAction(null);
      setErrorMessage('Conecte sua conta Google para executar esta operação.');
      return;
    }
    const action = confirmAction;
    setConfirmAction(null);
    setBusyAction(action.type);
    setErrorMessage(null);

    try {
      if (action.type === 'sync-sheet') {
        const synced = await syncToExistingGoogleSheet(
          token,
          action.file.id,
          items,
          metricsByItemId
        );
        updateLinked(synced);
        onToast(
          `Planilha "${synced.name}" atualizada no Google Drive (${synced.rowCount} itens).`
        );
        await refreshFiles(token);
      } else if (action.type === 'replace-xlsx') {
        const blob = exportDetailedSpreadsheetXlsxBlob(items, metricsByItemId);
        const updated = await uploadXlsxToDrive(
          token,
          action.file.name,
          blob,
          items.length,
          action.file.id
        );
        updateLinked(updated);
        onToast(`Arquivo "${updated.name}" atualizado no Google Drive.`);
        await refreshFiles(token);
      } else if (action.type === 'import-sheet') {
        const { csvText, meta } = await readGoogleSheetAsCsv(token, action.file.id);
        const parsed = parseSpreadsheetCsvToItems(csvText, userId);
        if (parsed.length === 0) {
          throw new Error('Nenhum equipamento válido foi encontrado na planilha do Drive.');
        }
        await onImportItems(parsed);
        updateLinked({
          ...action.file,
          name: meta.title,
          sheetName: meta.sheetTitle,
          lastSyncedAt: new Date().toISOString(),
          rowCount: parsed.length,
        });
        onToast(`${parsed.length} itens importados da planilha "${meta.title}".`);
      }
    } catch (err) {
      handleDriveError(err, 'Erro ao concluir operação no Google Drive.');
    } finally {
      setBusyAction(null);
    }
  };

  if (!isOpen) return null;

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
    >
      <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <h2
                id="gdrive-modal-title"
                className="text-sm font-bold text-slate-950 tracking-wide uppercase"
              >
                Google Drive &amp; Planilhas Google
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Conecte, salve, atualize e importe a planilha completa R2T-AMOX.FSA
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
            aria-label="Fechar janela Google Drive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {errorMessage && (
            <div
              role="alert"
              className="bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs text-red-900 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 break-words leading-relaxed">
                  {errorMessage}
                </div>
              </div>
              {isUnauthorizedDomainMessage(errorMessage) && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => {
                      const host = getCurrentHostname();
                      if (!host) return;
                      void navigator.clipboard?.writeText(host);
                      setDomainCopied(true);
                      onToast('Domínio copiado (sem https:// e sem /).');
                      setTimeout(() => setDomainCopied(false), 2500);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-red-300 bg-white text-red-900 hover:bg-red-100 cursor-pointer"
                  >
                    {domainCopied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-700" />
                        <span>Domínio copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copiar domínio</span>
                      </>
                    )}
                  </button>
                  <a
                    href={getFirebaseAuthSettingsUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
                  >
                    <span>Abrir Firebase</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Disconnected State: Official-style Sign in with Google button */}
          {!accessToken ? (
            <div className="border border-slate-200 bg-slate-50/70 p-6 text-center space-y-4">
              <div className="mx-auto w-12 h-12 bg-white border border-slate-200 flex items-center justify-center">
                <CloudUpload className="w-6 h-6 text-emerald-700" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-sm font-semibold text-slate-900">
                  Autorizar acesso ao Google Drive e Planilhas Google
                </h3>
                {isGoogleDriveConfigured() ? (
                  <>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Conecte sua conta Google{userEmail ? ` (${userEmail})` : ''} para criar,
                      atualizar e sincronizar a planilha completa do almoxarifado diretamente na
                      pasta <strong>R2T Ferramental - Almoxarifado</strong> no seu Google Drive.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      O aplicativo solicita acesso apenas aos arquivos de planilha usados com este
                      sistema. Nenhuma alteração é feita sem sua confirmação.
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    A sincronização com o Google Drive está temporariamente indisponível. Use{' '}
                    <strong>Baixar Backup (.json)</strong> e{' '}
                    <strong>Restaurar Backup (.json)</strong> no menu <strong>R2T FERRAMENTAL</strong>{' '}
                    para salvar ou restaurar seus dados localmente.
                  </p>
                )}
              </div>
              {isGoogleDriveConfigured() && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    disabled={busyAction === 'auth'}
                    onClick={() => void handleConnect()}
                    className="inline-flex items-center gap-3 px-5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 text-slate-800 text-xs font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'auth' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-sky-700" />
                    ) : (
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="w-4 h-4 shrink-0"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    )}
                    <span>
                      {busyAction === 'auth' ? 'Conectando...' : 'Conectar com Google'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Connection banner */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <span className="inline-flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Google Drive conectado{userEmail ? ` · ${userEmail}` : ''}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  className="text-[11px] font-medium text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Trocar conta
                </button>
              </div>

              {/* Currently Linked File */}
              {linkedFile && (
                <div className="border border-sky-300 bg-sky-50/40 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold text-sky-800 tracking-wide uppercase">
                        PLANILHA VINCULADA ·{' '}
                        {linkedFile.kind === 'gsheet' ? 'PLANILHAS GOOGLE' : 'EXCEL (.XLSX)'}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-slate-950 break-words">
                        {linkedFile.name}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                        {linkedFile.sheetName && <span>Aba: {linkedFile.sheetName}</span>}
                        {typeof linkedFile.rowCount === 'number' && (
                          <span>{linkedFile.rowCount} itens</span>
                        )}
                        {linkedFile.lastSyncedAt && (
                          <span>Sincronizado: {formatDate(linkedFile.lastSyncedAt)}</span>
                        )}
                      </div>
                    </div>
                    <a
                      href={linkedFile.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>ABRIR</span>
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-sky-200/80">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        setConfirmAction({
                          type:
                            linkedFile.kind === 'gsheet' ? 'sync-sheet' : 'replace-xlsx',
                          file: linkedFile,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      <span>
                        {busyAction === 'sync-sheet' || busyAction === 'replace-xlsx'
                          ? 'ATUALIZANDO...'
                          : `ATUALIZAR NO DRIVE (${items.length})`}
                      </span>
                    </button>

                    {linkedFile.kind === 'gsheet' && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          setConfirmAction({ type: 'import-sheet', file: linkedFile })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {busyAction === 'import-sheet'
                            ? 'IMPORTANDO...'
                            : 'IMPORTAR DO DRIVE'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => {
                        updateLinked(null);
                        onToast('Vínculo removido. O arquivo permanece salvo no Google Drive.');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 ml-auto cursor-pointer"
                      title="Apenas desvincula deste aplicativo (não apaga no Drive)"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>DESVINCULAR</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Create / Upload New */}
              <div className="border border-slate-200 p-4 space-y-3">
                <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                  Criar ou enviar nova planilha completa ({items.length} itens · 22 colunas)
                </div>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="Nome do arquivo no Google Drive"
                  className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleCreateGoogleSheet()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === 'create-sheet' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>CRIAR PLANILHA GOOGLE</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleUploadNewXlsx()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-emerald-700 bg-white text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === 'upload-xlsx' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>ENVIAR EXCEL (.xlsx)</span>
                  </button>
                </div>
              </div>

              {/* Link Existing by URL / ID */}
              <form
                onSubmit={(e) => void handleLinkByUrlOrId(e)}
                className="border border-slate-200 p-4 space-y-2.5"
              >
                <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                  Vincular Planilha Google existente por link ou ID
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/... ou ID da planilha"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction) || !linkInput.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{busyAction === 'link-url' ? 'BUSCANDO...' : 'VINCULAR'}</span>
                  </button>
                </div>
              </form>

              {/* App Drive Files List */}
              <div className="border border-slate-200">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                    <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                    <span>Arquivos no Drive vinculados ao app</span>
                  </span>
                  <button
                    type="button"
                    disabled={loadingFiles}
                    onClick={() => void refreshFiles()}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${loadingFiles ? 'animate-spin' : ''}`}
                    />
                    <span>Atualizar</span>
                  </button>
                </div>

                {loadingFiles ? (
                  <div className="p-4 space-y-2 animate-pulse">
                    <div className="h-8 bg-slate-100" />
                    <div className="h-8 bg-slate-100" />
                  </div>
                ) : driveFiles.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    Nenhuma planilha encontrada ainda no Google Drive para este aplicativo.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {driveFiles.map((file) => {
                      const isLinked = linkedFile?.id === file.id;
                      return (
                        <li
                          key={file.id}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${
                            isLinked ? 'bg-sky-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {file.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {file.kind === 'gsheet' ? 'Planilhas Google' : 'Excel (.xlsx)'} ·{' '}
                              {formatDate(file.modifiedTime)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 bg-white"
                              title="Abrir no Google Drive"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleLinkListedFile(file)}
                              className={`px-2.5 py-1 text-[11px] font-medium border cursor-pointer ${
                                isLinked
                                  ? 'border-sky-700 bg-sky-700 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {isLinked ? 'VINCULADO' : 'VINCULAR'}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            FECHAR
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Dialog for Mutating Drive/Sheet Operations */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/60 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-slate-950">
                  {confirmAction.type === 'import-sheet'
                    ? 'Confirmar importação do Google Drive?'
                    : 'Confirmar atualização no Google Drive?'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmAction.type === 'sync-sheet' && (
                    <>
                      Os dados atuais da planilha{' '}
                      <strong className="text-slate-900">"{confirmAction.file.name}"</strong>{' '}
                      serão substituídos pelos <strong>{items.length} itens</strong> atuais do
                      almoxarifado (22 colunas).
                    </>
                  )}
                  {confirmAction.type === 'replace-xlsx' && (
                    <>
                      O arquivo Excel{' '}
                      <strong className="text-slate-900">"{confirmAction.file.name}"</strong>{' '}
                      no Google Drive será substituído por uma nova versão com{' '}
                      <strong>{items.length} itens</strong>.
                    </>
                  )}
                  {confirmAction.type === 'import-sheet' && (
                    <>
                      Os registros lidos da planilha{' '}
                      <strong className="text-slate-900">"{confirmAction.file.name}"</strong>{' '}
                      serão importados para a planilha do sistema R2T.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                CANCELAR
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
              >
                CONFIRMAR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
