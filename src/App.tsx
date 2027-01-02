import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderSync,
  HardDrive,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Maximize2,
  Menu,
  MessageCircle,
  Minimize2,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  ScanBarcode,
  ScanText,
  Search,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { CaComplianceView } from './components/CaComplianceView';
import { CollaboratorModal } from './components/CollaboratorModal';
import { CollaboratorMovementModal } from './components/CollaboratorMovementModal';
import { CollaboratorsView } from './components/CollaboratorsView';
import { NewFichaEpiModal } from './components/NewFichaEpiModal';
import { DashboardView } from './components/DashboardView';
import { EquipmentModal } from './components/EquipmentModal';
import { MovementModal } from './components/MovementModal';
import { MovementsView } from './components/MovementsView';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { QrLabelModal } from './components/QrLabelModal';
import { QrLabelsView } from './components/QrLabelsView';
import {
  ShareChannel,
  ShareDocumentFormat,
  ShareExportModal,
} from './components/ShareExportModal';
import { SpreadsheetGrid } from './components/SpreadsheetGrid';
import { FileDropZone } from './components/FileDropZone';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ScannerModal } from './components/ScannerModal';
import { ProductOcrModal } from './components/ProductOcrModal';
import { R2Logo } from './components/R2Logo';
import {
  LinkedDriveFile,
  listAppDriveFiles,
  loadSavedDriveLink,
  saveDriveLink,
} from './utils/googleDrive';
import {
  DriveDatabaseSnapshot,
  DriveProjectDeletedError,
  getActiveDriveToken,
  getCurrentHostname,
  getFirebaseAuthSettingsUrl,
  isDeletedProjectMessage,
  isUnauthorizedDomainMessage,
  parseDatabaseBackupJson,
} from './utils/googleDriveDb';
import {
  INITIAL_R2T_ITEMS,
  ORIGINAL_ROW_ORDER,
  parseSpreadsheetCsvToItems,
} from './data/seedCatalog';
import {
  exportCaValidityToPdfBlob,
  exportCompleteToDocxBlob,
  exportCompleteToPdfBlob,
} from './utils/documentExport';
import {
  FichaEpiPrintOptions,
  buildBatchQrPrintHtml,
  buildCollaboratorTermPrintHtml,
  buildSingleQrPrintHtml,
  buildSpreadsheetPrintHtml,
  printViaIframe,
} from './utils/printHelper';
import {
  exportCaValidityToXlsxBlob,
  exportDetailedSpreadsheetXlsxBlob,
} from './utils/xlsxExport';
import { useInventoryStore } from './hooks/useInventoryStore';
import {
  ActiveTab,
  Collaborator,
  CollaboratorFormValues,
  EquipmentFormValues,
  EquipmentItem,
  FichaEpi,
  InventoryCategory,
  SortDirection,
  SortField,
  StockMovement,
} from './types/inventory';
import {
  CATEGORY_LABELS,
  computeKpis,
  getCaStatus,
  getItemCategory,
  getStockStatus,
  parseBrDate,
} from './utils/inventoryHelpers';
import {
  InventoryPolicyConfig,
  ItemReplenishmentMetric,
  POLICY_STORAGE_KEY,
  computeInventoryIndicators,
  loadPolicyConfig,
} from './utils/inventoryMetrics';

type StatusFilter = 'ALL' | 'GOOD' | 'REORDER' | 'CA_EXPIRED';

export default function App() {
  const {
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
    deleteAllCollaborators,
    clearCorruptedCollaborators,
    importCollaborators,
    createFichaEpi,
    getFichaEpiEntries,
    deleteFichaEpi,
    deleteAllFichasEpi,
  } = useInventoryStore();

  const [activeTab, setActiveTab] = useState<ActiveTab>('planilha');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<InventoryCategory>('TODOS');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortField, setSortField] = useState<SortField>('rowNumber');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [groupsMenuOpen, setGroupsMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [isSpreadsheetFullscreen, setIsSpreadsheetFullscreen] = useState(false);

  const [equipmentModalOpen, setEquipmentModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [equipmentPrefill, setEquipmentPrefill] =
    useState<Partial<EquipmentFormValues> | null>(null);
  const [collaboratorModalOpen, setCollaboratorModalOpen] = useState(false);
  const [editingCollaborator, setEditingCollaborator] = useState<Collaborator | null>(null);
  const [colMovementModalOpen, setColMovementModalOpen] = useState(false);
  const [colMovementTarget, setColMovementTarget] = useState<Collaborator | null>(null);
  const [newFichaModalOpen, setNewFichaModalOpen] = useState(false);
  const [movementItem, setMovementItem] = useState<EquipmentItem | null>(null);
  const [qrItem, setQrItem] = useState<EquipmentItem | null>(null);
  const [printPreview, setPrintPreview] = useState<{
    title: string;
    html: string;
    filename: string;
  } | null>(null);
  const [shareModalChannel, setShareModalChannel] = useState<ShareChannel | null>(null);
  const [googleDriveModalOpen, setGoogleDriveModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [ocrInitialHint, setOcrInitialHint] = useState('');
  const [linkedDriveFile, setLinkedDriveFile] = useState<LinkedDriveFile | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmReloadDrive, setConfirmReloadDrive] = useState(false);
  const [originCopied, setOriginCopied] = useState(false);
  const [domainCopied, setDomainCopied] = useState(false);
  const [pendingBackupRestore, setPendingBackupRestore] = useState<{
    fileName: string;
    snapshot: DriveDatabaseSnapshot;
  } | null>(null);
  const [policy, setPolicy] = useState<InventoryPolicyConfig>(() => loadPolicyConfig());

  useEffect(() => {
    setLinkedDriveFile(loadSavedDriveLink('local-preview'));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(POLICY_STORAGE_KEY, JSON.stringify(policy));
    } catch {
      // ignore storage errors
    }
  }, [policy]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const formatDriveSyncTime = (iso?: string) => {
    if (!iso) return '';
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatBackupDateTime = (iso?: string | null) => {
    if (!iso) return '';
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const handleExportLocalBackup = () => {
    const info = exportLocalBackupJson();
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    showToast(
      `Backup salvo: ${info.fileName} (${info.itemsCount} equipamentos, ${info.collaboratorsCount} colaboradores).`
    );
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const snapshot = parseDatabaseBackupJson(text);
      setAccountMenuOpen(false);
      setMobileMenuOpen(false);
      setPendingBackupRestore({ fileName: file.name, snapshot });
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o arquivo de backup JSON.'
      );
    }
  };

  const handleConfirmRestoreBackup = () => {
    if (!pendingBackupRestore) return;
    const { snapshot, fileName } = pendingBackupRestore;
    restoreLocalBackupSnapshot(snapshot);
    setPendingBackupRestore(null);
    showToast(
      `Backup restaurado de ${fileName} (${snapshot.items.length} equipamentos carregados).`
    );
  };

  const handleConnectDriveDb = async () => {
    setConfirmReloadDrive(false);
    try {
      const result = await connectGoogleDriveDb();
      setAccountMenuOpen(false);
      setMobileMenuOpen(false);
      if (!linkedDriveFile) {
        const token = getActiveDriveToken();
        if (token) {
          try {
            const files = await listAppDriveFiles(token);
            const firstSheet =
              files.find((f) => f.kind === 'gsheet') || files[0] || null;
            if (firstSheet) {
              const autoLinked: LinkedDriveFile = {
                id: firstSheet.id,
                name: firstSheet.name,
                webViewLink: firstSheet.webViewLink,
                kind: firstSheet.kind,
                lastSyncedAt: firstSheet.modifiedTime,
              };
              setLinkedDriveFile(autoLinked);
              saveDriveLink('local-preview', autoLinked);
            }
          } catch {
            // non-fatal read-only lookup
          }
        }
      }
      if (result.created) {
        showToast(
          `Banco criado no Google Drive (${result.itemCount} itens salvos em r2t-almoxarifado-db.json).`
        );
      } else {
        showToast(
          `Google Drive conectado! ${result.itemCount} itens carregados do arquivo r2t-almoxarifado-db.json.`
        );
      }
    } catch (err) {
      if (
        err instanceof DriveProjectDeletedError ||
        (err instanceof Error && isDeletedProjectMessage(err.message))
      ) {
        showToast(
          'Projeto antigo do Google Cloud excluído. Use os botões de Backup Local (.json) no menu.'
        );
      }
    }
  };

  const handleSaveDriveDbNow = async () => {
    try {
      await saveGoogleDriveDbNow();
      showToast('Alterações salvas no Google Drive.');
    } catch (err) {
      if (
        err instanceof DriveProjectDeletedError ||
        (err instanceof Error && isDeletedProjectMessage(err.message))
      ) {
        showToast('Projeto antigo do Google Cloud excluído. Dados mantidos no salvamento local.');
      }
    }
  };

  const handleReloadDriveDb = async () => {
    setConfirmReloadDrive(false);
    try {
      const snap = await reloadFromGoogleDriveDb();
      showToast(`Dados recarregados do Google Drive (${snap.items.length} itens).`);
    } catch (err) {
      if (
        err instanceof DriveProjectDeletedError ||
        (err instanceof Error && isDeletedProjectMessage(err.message))
      ) {
        showToast('Projeto antigo do Google Cloud excluído. Dados mantidos no salvamento local.');
      }
    }
  };

  const handleDisconnectDriveDb = () => {
    setConfirmReloadDrive(false);
    disconnectGoogleDriveDb();
    setAccountMenuOpen(false);
    setMobileMenuOpen(false);
    showToast('Google Drive desconectado. Seus dados continuam salvos localmente neste navegador.');
  };

  useEffect(() => {
    if (activeTab !== 'planilha' && isSpreadsheetFullscreen) {
      setIsSpreadsheetFullscreen(false);
    }
  }, [activeTab, isSpreadsheetFullscreen]);

  useEffect(() => {
    if (!isSpreadsheetFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isSpreadsheetFullscreen]);

  useEffect(() => {
    if (!isSpreadsheetFullscreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        equipmentModalOpen ||
        collaboratorModalOpen ||
        colMovementModalOpen ||
        newFichaModalOpen ||
        movementItem ||
        qrItem ||
        printPreview ||
        shareModalChannel ||
        googleDriveModalOpen ||
        scannerModalOpen ||
        ocrModalOpen ||
        exportMenuOpen ||
        groupsMenuOpen ||
        accountMenuOpen
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      setIsSpreadsheetFullscreen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isSpreadsheetFullscreen,
    equipmentModalOpen,
    collaboratorModalOpen,
    colMovementModalOpen,
    newFichaModalOpen,
    movementItem,
    qrItem,
    printPreview,
    shareModalChannel,
    googleDriveModalOpen,
    scannerModalOpen,
    ocrModalOpen,
    exportMenuOpen,
    groupsMenuOpen,
    accountMenuOpen,
  ]);

  const kpis = useMemo(() => computeKpis(items), [items]);
  const indicators = useMemo(
    () => computeInventoryIndicators(items, movements, policy),
    [items, movements, policy]
  );
  const metricsByItemId = useMemo(() => {
    const map = new Map<string, ItemReplenishmentMetric>();
    for (const m of indicators.itemMetrics) {
      map.set(m.item.id, m);
    }
    return map;
  }, [indicators]);

  const categoryCounts = useMemo(() => {
    const counts: Record<InventoryCategory, number> = {
      TODOS: items.length,
      EPI: 0,
      EPC: 0,
      CALCADOS: 0,
      FERRAMENTAL: 0,
      ESCADAS: 0,
      IDENTIFICACAO: 0,
    };
    for (const item of items) {
      const cat = getItemCategory(item.idCodigo, item.descricao);
      counts[cat] += 1;
    }
    return counts;
  }, [items]);

  const filteredAndSortedItems = useMemo(() => {
    const q = searchTerm.trim().toUpperCase();

    const filtered = items.filter((item) => {
      if (categoryFilter !== 'TODOS') {
        const cat = getItemCategory(item.idCodigo, item.descricao);
        if (cat !== categoryFilter) return false;
      }

      if (statusFilter !== 'ALL') {
        const stock = getStockStatus(item.saldo);
        const ca = getCaStatus(item.validadeCa);
        if (statusFilter === 'GOOD' && stock !== 'ok') return false;
        if (statusFilter === 'REORDER' && stock === 'ok') return false;
        if (statusFilter === 'CA_EXPIRED' && ca !== 'expired' && ca !== 'expiring') {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.idCodigo.toUpperCase().includes(q) ||
        item.idEquipamento.toUpperCase().includes(q) ||
        item.descricao.toUpperCase().includes(q) ||
        item.ca.toUpperCase().includes(q) ||
        item.observacao.toUpperCase().includes(q) ||
        item.patrimonio.toUpperCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'rowNumber') {
        const orderA = ORIGINAL_ROW_ORDER[a.idCodigo] ?? 99999;
        const orderB = ORIGINAL_ROW_ORDER[b.idCodigo] ?? 99999;
        if (orderA !== orderB) return (orderA - orderB) * dir;
        return a.idCodigo.localeCompare(b.idCodigo, 'pt-BR') * dir;
      }
      if (sortField === 'saldo') {
        return (a.saldo - b.saldo) * dir;
      }
      if (sortField === 'validadeCa') {
        const da = parseBrDate(a.validadeCa)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const db = parseBrDate(b.validadeCa)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return (da - db) * dir;
      }
      if (sortField === 'ca') {
        const caA = Number(a.ca) || 0;
        const caB = Number(b.ca) || 0;
        return (caA - caB) * dir;
      }
      if (sortField === 'giro') {
        const ga = metricsByItemId.get(a.id)?.giroItem ?? 0;
        const gb = metricsByItemId.get(b.id)?.giroItem ?? 0;
        return (ga - gb) * dir;
      }
      if (sortField === 'cobertura') {
        const ca = metricsByItemId.get(a.id)?.coberturaDias ?? Number.MAX_SAFE_INTEGER;
        const cb = metricsByItemId.get(b.id)?.coberturaDias ?? Number.MAX_SAFE_INTEGER;
        return (ca - cb) * dir;
      }
      if (sortField === 'estoqueSeguranca') {
        const ea = metricsByItemId.get(a.id)?.estoqueSeguranca ?? 0;
        const eb = metricsByItemId.get(b.id)?.estoqueSeguranca ?? 0;
        return (ea - eb) * dir;
      }
      if (sortField === 'pontoPedido') {
        const pa = metricsByItemId.get(a.id)?.pontoPedido ?? 0;
        const pb = metricsByItemId.get(b.id)?.pontoPedido ?? 0;
        return (pa - pb) * dir;
      }
      const valA = String(a[sortField as keyof EquipmentItem] ?? '').toUpperCase();
      const valB = String(b[sortField as keyof EquipmentItem] ?? '').toUpperCase();
      return valA.localeCompare(valB, 'pt-BR') * dir;
    });

    return sorted;
  }, [items, searchTerm, categoryFilter, statusFilter, sortField, sortDirection, metricsByItemId]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 4000);
  };

  const getItemsInOriginalOrder = (source: EquipmentItem[]) =>
    [...source].sort((a, b) => {
      const orderA = ORIGINAL_ROW_ORDER[a.idCodigo] ?? 99999;
      const orderB = ORIGINAL_ROW_ORDER[b.idCodigo] ?? 99999;
      if (orderA !== orderB) return orderA - orderB;
      return a.idCodigo.localeCompare(b.idCodigo, 'pt-BR');
    });

  type ExportFormatMode = 'pdf-completo' | 'docx-completo' | 'xlsx-completo';

  const handleExport = (mode: ExportFormatMode) => {
    try {
      const dateSuffix = new Date().toISOString().slice(0, 10);
      const sourceAll = items.length > 0 ? items : INITIAL_R2T_ITEMS;
      const targetItems = getItemsInOriginalOrder(sourceAll);

      if (mode === 'pdf-completo') {
        const blob = exportCompleteToPdfBlob(targetItems, metricsByItemId);
        triggerDownload(blob, `R2T_PLANILHA_COMPLETA_${dateSuffix}.pdf`);
        showToast(`PDF da planilha completa exportado (${targetItems.length} itens).`);
      } else if (mode === 'docx-completo') {
        const blob = exportCompleteToDocxBlob(targetItems, metricsByItemId);
        triggerDownload(blob, `R2T_PLANILHA_COMPLETA_${dateSuffix}.docx`);
        showToast(`Word (.docx) da planilha completa exportado (${targetItems.length} itens).`);
      } else {
        const blob = exportDetailedSpreadsheetXlsxBlob(targetItems, metricsByItemId);
        triggerDownload(blob, `R2T_PLANILHA_COMPLETA_${dateSuffix}.xlsx`);
        showToast(`Excel (.xlsx) da planilha completa exportado (${targetItems.length} itens).`);
      }
    } catch (err) {
      console.error('Erro ao exportar documento:', err);
      showToast('Erro ao gerar o arquivo de exportação. Tente novamente.');
    } finally {
      setExportMenuOpen(false);
    }
  };

  const handleExportCaValidity = (format: 'xlsx' | 'pdf' = 'xlsx') => {
    try {
      const dateSuffix = new Date().toISOString().slice(0, 10);
      const sourceAll = items.length > 0 ? items : INITIAL_R2T_ITEMS;
      const ordered = getItemsInOriginalOrder(sourceAll);
      if (format === 'pdf') {
        const blob = exportCaValidityToPdfBlob(ordered);
        triggerDownload(blob, `R2T_VALIDADE_CA_FEIRA_DE_SANTANA_${dateSuffix}.pdf`);
        showToast('Relatório de Validade de CA (.pdf) exportado.');
      } else {
        const blob = exportCaValidityToXlsxBlob(ordered);
        triggerDownload(blob, `R2T_VALIDADE_CA_FEIRA_DE_SANTANA_${dateSuffix}.xlsx`);
        showToast('Planilha de Validade de CA (.xlsx) exportada.');
      }
    } catch (err) {
      console.error('Erro ao exportar validade CA:', err);
      showToast('Erro ao exportar relatório de Validade CA.');
    } finally {
      setExportMenuOpen(false);
    }
  };

  const processSpreadsheetFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const isPdf =
        bytes.length >= 5 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46 &&
        bytes[4] === 0x2d;
      const isZip =
        bytes.length >= 4 &&
        bytes[0] === 0x50 &&
        bytes[1] === 0x4b &&
        bytes[2] === 0x03 &&
        bytes[3] === 0x04;
      const isOle2 =
        bytes.length >= 4 &&
        bytes[0] === 0xd0 &&
        bytes[1] === 0xcf &&
        bytes[2] === 0x11 &&
        bytes[3] === 0xe0;

      if (isPdf || isZip || isOle2) {
        showToast('Selecione um arquivo CSV válido (.csv). PDF e Excel binário não são aceitos aqui.');
        return;
      }

      let text = new TextDecoder('utf-8').decode(buffer);
      if (text.includes('\uFFFD')) {
        text = new TextDecoder('windows-1252').decode(buffer);
      }
      if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text)) {
        showToast('Arquivo binário ou codificação inválida. Salve a planilha como CSV (UTF-8).');
        return;
      }
      const parsed = parseSpreadsheetCsvToItems(text, 'local-preview');
      if (parsed.length === 0) {
        showToast('Nenhum registro válido encontrado no arquivo CSV.');
        return;
      }
      await importItems(parsed);
      showToast(`${parsed.length} itens importados para a planilha.`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler ou importar o arquivo CSV selecionado.'
      );
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSpreadsheetFile(file);
    e.target.value = '';
  };

  const handleSaveEquipment = async (
    values: EquipmentFormValues,
    existingId?: string
  ) => {
    if (existingId) {
      await updateItem(existingId, values);
      showToast(`Equipamento ${values.idCodigo} atualizado.`);
    } else {
      await createItem(values);
      showToast(`Equipamento ${values.idCodigo} adicionado à planilha.`);
    }
  };

  const handleDeleteEquipment = async (itemId: string) => {
    await deleteItem(itemId);
    showToast('Equipamento removido da planilha.');
  };

  const handleSaveCollaborator = async (
    values: CollaboratorFormValues,
    existingId?: string
  ) => {
    if (existingId) {
      await updateCollaborator(existingId, values);
      showToast(`Colaborador ${values.nome} atualizado.`);
    } else {
      await createCollaborator(values);
      showToast(`Colaborador ${values.nome} cadastrado.`);
    }
  };

  const handleDeleteCollaborator = async (collaboratorId: string) => {
    await deleteCollaborator(collaboratorId);
    showToast('Colaborador removido.');
  };

  const openPrintDocument = (title: string, html: string, filename: string) => {
    setPrintPreview({ title, html, filename });
    printViaIframe(html);
  };

  const handlePrintSingleQr = async (item: EquipmentItem) => {
    try {
      const html = await buildSingleQrPrintHtml(item);
      openPrintDocument(`Etiqueta ${item.idCodigo}`, html, `ETIQUETA_${item.idCodigo}.html`);
    } catch {
      showToast('Não foi possível gerar a etiqueta QR para impressão.');
    }
  };

  const handlePrintBatchQr = async (targetItems: EquipmentItem[]) => {
    try {
      const html = await buildBatchQrPrintHtml(targetItems);
      openPrintDocument(
        `Folha de Etiquetas (${targetItems.length})`,
        html,
        `ETIQUETAS_R2T_${new Date().toISOString().slice(0, 10)}.html`
      );
    } catch {
      showToast('Não foi possível gerar a folha de etiquetas QR.');
    }
  };

  const handleSeedBaseCatalog = async () => {
    try {
      await seedBaseCatalog(INITIAL_R2T_ITEMS);
      showToast('79 itens da planilha R2T-AMOX.FSA salvos na nuvem.');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Erro ao sincronizar os 79 itens na nuvem.'
      );
    }
  };

  const handleQuickSaveCellSafe = async (
    item: EquipmentItem,
    patch: { saldo?: number; observacao?: string }
  ) => {
    try {
      await quickUpdateCell(item, patch);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Erro ao salvar alteração rápida na planilha.'
      );
    }
  };

  const handlePrintSpreadsheet = () => {
    const html = buildSpreadsheetPrintHtml(filteredAndSortedItems, metricsByItemId);
    openPrintDocument(
      `Planilha R2T (${filteredAndSortedItems.length} itens)`,
      html,
      `PLANILHA_R2T_${new Date().toISOString().slice(0, 10)}.html`
    );
  };

  const toTimestampMs = (ts: unknown): number => {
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

  const getNextFichaNumero = (): string => {
    const maxSeq = fichasEpi.reduce((acc, f) => {
      const match = f.numero.match(/(\d+)$/);
      const num = match ? Number(match[1]) : 0;
      return Number.isFinite(num) && num > acc ? num : acc;
    }, 0);
    return String(maxSeq + 1).padStart(4, '0');
  };

  const handlePrintCollaboratorFicha = async (
    collaborator: Collaborator,
    colMovements: StockMovement[],
    options?: FichaEpiPrintOptions
  ) => {
    try {
      const normName = collaborator.nome.trim().toUpperCase();
      const latestIssuedMs = fichasEpi
        .filter(
          (f) =>
            (collaborator.id && f.collaboratorId === collaborator.id) ||
            (normName && f.nome.trim().toUpperCase() === normName)
        )
        .reduce((max, f) => Math.max(max, toTimestampMs(f.createdAt)), 0);

      // Keep new entries strictly separated from previously issued Fichas EPI
      const scopedMovements =
        latestIssuedMs > 0
          ? colMovements.filter((m) => toTimestampMs(m.createdAt) > latestIssuedMs)
          : colMovements;
      const hiddenCount = colMovements.length - scopedMovements.length;

      const fichaNumero = options?.fichaNumero || getNextFichaNumero();
      const html = await buildCollaboratorTermPrintHtml(
        collaborator,
        scopedMovements,
        items,
        {
          ...options,
          fichaNumero,
        }
      );
      const labelName = collaborator.nome.trim() || 'EM_BRANCO';
      openPrintDocument(
        `Ficha EPI Nº ${fichaNumero} — ${labelName}`,
        html,
        `FICHA_EPI_${fichaNumero}_${labelName.replace(/\s+/g, '_')}.html`
      );
      if (hiddenCount > 0) {
        showToast(
          `Ficha Nº ${fichaNumero} separada (${hiddenCount} lançamento(s) anterior(es) não mesclado(s)).`
        );
      }
    } catch {
      showToast('Não foi possível gerar a Ficha de Controle de EPI.');
    }
  };

  const handleIssueNewFichaEpi = async (
    collaborator: Collaborator,
    options: FichaEpiPrintOptions
  ) => {
    try {
      const created = await createFichaEpi({
        collaboratorId: collaborator.id,
        nome: collaborator.nome,
        matricula: collaborator.matricula,
        funcao: collaborator.funcao,
        numeroBotina: options.numeroBotina || '',
        numeroCalca: options.numeroCalca || '',
        dataAdmissao: options.dataAdmissao || '',
        dataDemissao: options.dataDemissao || '',
        entries: options.extraRows || [],
      });
      const html = await buildCollaboratorTermPrintHtml(
        collaborator,
        [],
        items,
        {
          ...options,
          fichaNumero: created.numero,
        }
      );
      const labelName = created.nome.trim() || 'EM_BRANCO';
      openPrintDocument(
        `Ficha EPI Nº ${created.numero} — ${labelName}`,
        html,
        `FICHA_EPI_${created.numero}_${labelName.replace(/\s+/g, '_')}.html`
      );
      showToast(
        `Nova Ficha EPI Nº ${created.numero} emitida e bloqueada separadamente.`
      );
    } catch {
      showToast('Não foi possível emitir a nova Ficha de Controle de EPI.');
    }
  };

  const handleReprintFichaEpi = async (ficha: FichaEpi) => {
    try {
      const entries = await getFichaEpiEntries(ficha.id);
      const syntheticCol: Collaborator = {
        id: ficha.collaboratorId,
        ownerId: ficha.ownerId,
        nome: ficha.nome,
        matricula: ficha.matricula,
        funcao: ficha.funcao,
        equipe: '',
        telefone: '',
        status: 'ATIVO',
        createdAt: ficha.createdAt,
        updatedAt: ficha.createdAt,
      };
      const html = await buildCollaboratorTermPrintHtml(syntheticCol, [], items, {
        fichaNumero: ficha.numero,
        numeroBotina: ficha.numeroBotina,
        numeroCalca: ficha.numeroCalca,
        dataAdmissao: ficha.dataAdmissao,
        dataDemissao: ficha.dataDemissao,
        extraRows: entries.map((e) => ({
          quantidade: e.quantidade,
          descricao: e.descricao,
          ca: e.ca,
          validadeCa: e.validadeCa,
          dataEntrega: e.dataEntrega,
        })),
      });
      const labelName = ficha.nome.trim() || 'EM_BRANCO';
      openPrintDocument(
        `Ficha EPI Nº ${ficha.numero} — ${labelName}`,
        html,
        `FICHA_EPI_${ficha.numero}_${labelName.replace(/\s+/g, '_')}.html`
      );
    } catch {
      showToast('Não foi possível reimprimir a Ficha EPI selecionada.');
    }
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' || categoryFilter !== 'TODOS' || statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setCategoryFilter('TODOS');
    setStatusFilter('ALL');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between gap-4 xl:gap-6 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            aria-label="Menu lateral"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen((v) => !v);
                setGroupsMenuOpen(false);
              }}
              aria-expanded={accountMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 py-1 text-base font-bold tracking-tight text-slate-950 hover:text-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <R2Logo className="h-7 w-auto object-contain shrink-0" />
              <span>R2T FERRAMENTAL</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 transition-transform ${
                  accountMenuOpen ? 'rotate-180 text-sky-700' : ''
                }`}
              />
            </button>

            {accountMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setAccountMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute left-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-white border border-slate-300 shadow-lg z-40"
                >
                  {/* Primary Section: Local Auto-Save & JSON Backup */}
                  <div className="px-3.5 py-3 border-b border-slate-200 bg-slate-50/80 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                      <HardDrive className="w-3.5 h-3.5 shrink-0" />
                      <span>Salvamento local ativo</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Suas alterações são salvas automaticamente neste navegador.
                    </p>
                    {lastBackupAt && (
                      <div className="text-[10px] text-slate-500 pt-0.5">
                        Último backup: {formatBackupDateTime(lastBackupAt)}
                      </div>
                    )}
                  </div>

                  <div className="p-1.5 space-y-0.5 border-b border-slate-200">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportLocalBackup}
                      className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-sky-50 hover:text-sky-900 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0 text-sky-700" />
                      <span>BAIXAR BACKUP (.JSON)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => backupInputRef.current?.click()}
                      className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                      <span>RESTAURAR BACKUP (.JSON)</span>
                    </button>
                  </div>

                  {/* Secondary Section: Optional Google Drive */}
                  {driveConnected ? (
                    <div className="p-1.5 space-y-0.5 border-b border-slate-200 bg-slate-50/40">
                      <div className="px-3 py-1.5 space-y-0.5">
                        <div className="text-[11px] font-semibold text-slate-900 truncate">
                          {driveProfile?.name || 'Google Drive conectado'}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-emerald-700 font-medium">
                          {driveSyncState === 'saving' || driveSyncState === 'loading' ? (
                            <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3 shrink-0" />
                          )}
                          <span>
                            {driveSyncState === 'saving'
                              ? 'Salvando no Google Drive...'
                              : driveSyncState === 'loading'
                                ? 'Carregando do Drive...'
                                : driveDbMeta?.lastSyncedAt
                                  ? `Drive ativo · ${formatDriveSyncTime(driveDbMeta.lastSyncedAt)}`
                                  : 'Banco Google Drive ativo'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={driveSyncState === 'saving' || driveSyncState === 'loading'}
                        onClick={() => void handleSaveDriveDbNow()}
                        className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                        <span>SALVAR AGORA NO DRIVE</span>
                      </button>
                      {!confirmReloadDrive ? (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={driveSyncState === 'saving' || driveSyncState === 'loading'}
                          onClick={() => setConfirmReloadDrive(true)}
                          className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 shrink-0 text-sky-700" />
                          <span>RECARREGAR DO DRIVE</span>
                        </button>
                      ) : (
                        <div className="mx-1 my-1 p-2.5 bg-amber-50 border border-amber-300 space-y-2">
                          <p className="text-[11px] text-amber-950 leading-relaxed">
                            Substituir os dados atuais pelos do arquivo salvo no Google Drive?
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleReloadDriveDb()}
                              className="flex-1 px-2 py-1 text-[11px] font-semibold bg-amber-700 text-white hover:bg-amber-800 cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmReloadDrive(false)}
                              className="px-2 py-1 text-[11px] font-medium border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                      {linkedDriveFile?.webViewLink ? (
                        <a
                          href={linkedDriveFile.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                          <span>ABRIR PLANILHA NO DRIVE</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            setGoogleDriveModalOpen(true);
                          }}
                          className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                          <span>ABRIR PLANILHA NO DRIVE</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleDisconnectDriveDb}
                        className="w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span>DESCONECTAR DRIVE</span>
                      </button>
                    </div>
                  ) : driveConfigured ? (
                    <div className="px-3.5 py-2.5 border-b border-slate-200 space-y-2">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Banco Google Drive
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Sincronize automaticamente com{' '}
                        <span className="font-mono text-[10px] text-slate-700">
                          r2t-almoxarifado-db.json
                        </span>
                        .
                      </p>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={driveSyncState === 'connecting'}
                        onClick={() => void handleConnectDriveDb()}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-[11px] font-semibold bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {driveSyncState === 'connecting' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
                        ) : (
                          <svg
                            viewBox="0 0 48 48"
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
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
                          {driveSyncState === 'connecting'
                            ? 'CONECTANDO...'
                            : 'CONECTAR GOOGLE DRIVE'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="px-3.5 py-2.5 border-b border-slate-200 space-y-0.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Google Drive
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Indisponível no momento. Seus dados continuam salvos localmente.
                      </p>
                    </div>
                  )}

                  <div className="p-1.5">
                    <PWAInstallButton onAction={() => setAccountMenuOpen(false)} />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-3.5 xl:gap-5 text-xs font-medium tracking-wide text-slate-600"
        >
          {(
            [
              { id: 'dashboard', label: 'DASHBOARD' },
              { id: 'planilha', label: 'ESTOQUE' },
              { id: 'movimentacoes', label: 'MOVIMENTAÇÕES' },
              { id: 'validade-ca', label: 'VALIDADE CA' },
              { id: 'colaboradores', label: 'COLABORADORES' },
              { id: 'etiquetas-qr', label: 'ETIQUETAS QR' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                setActiveTab(nav.id);
                setGroupsMenuOpen(false);
                setAccountMenuOpen(false);
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === nav.id
                  ? 'text-slate-950 border-sky-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              {nav.label}
            </button>
          ))}

          {/* Grupos de Ferramental Dropdown Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setGroupsMenuOpen((v) => !v);
                setAccountMenuOpen(false);
              }}
              aria-expanded={groupsMenuOpen}
              aria-haspopup="menu"
              className={`py-1 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                groupsMenuOpen || (activeTab === 'planilha' && categoryFilter !== 'TODOS')
                  ? 'text-slate-950 border-sky-700 font-semibold'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              <span>GRUPOS</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  groupsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {groupsMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setGroupsMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-white border border-slate-300 shadow-lg z-40 py-1"
                >
                  <div className="px-3 py-1.5 border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-600 tracking-wide">
                    GRUPOS DE FERRAMENTAL
                  </div>
                  {(Object.keys(CATEGORY_LABELS) as InventoryCategory[]).map((cat) => {
                    const active = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCategoryFilter(cat);
                          setActiveTab('planilha');
                          setGroupsMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-50 text-sky-900 font-semibold'
                            : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950'
                        }`}
                      >
                        <span className="truncate uppercase">{CATEGORY_LABELS[cat]}</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums ml-3">
                          {categoryCounts[cat]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </nav>

        {isSpreadsheetFullscreen ? (
          <button
            type="button"
            onClick={() => setIsSpreadsheetFullscreen(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium tracking-wide bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Sair da tela cheia (Esc)"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">SAIR DA TELA CHEIA</span>
            <span className="sm:hidden">SAIR</span>
          </button>
        ) : (
          <div className="shrink-0 text-right leading-tight">
            <div className="hidden lg:block text-[10px] font-medium text-slate-500 tracking-wide whitespace-nowrap">
              UNIDADE OPERACIONAL ·{' '}
              <span className="font-mono text-slate-600">R2T-AMOX.FSA</span>
            </div>
            <div className="hidden lg:block text-xs font-semibold text-slate-900 whitespace-nowrap">
              Almoxarifado Feira de Santana
            </div>
            <div className="lg:hidden text-[11px] font-mono text-slate-600 whitespace-nowrap">
              R2T-AMOX.FSA
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 flex relative">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Mobile/Tablet Drawer Only (desktop uses top bar menus so main view spans 100% width) */}
        <aside
          className={`${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          } lg:hidden fixed top-14 z-40 w-64 h-[calc(100vh-3.5rem)] bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-150 no-print`}
        >
          <div className="p-4 overflow-y-auto space-y-6">
            <div className="lg:hidden">
              <div className="text-[11px] font-medium text-slate-500">
                UNIDADE OPERACIONAL
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-900">
                Almoxarifado Feira de Santana
              </div>
              <div className="mt-0.5 text-xs font-mono text-slate-500">
                R2T-AMOX.FSA
              </div>
            </div>

            <div className="md:hidden">
              <div className="text-[11px] font-medium text-slate-500 mb-2">
                MÓDULOS DO SISTEMA
              </div>
              <div className="space-y-0.5">
                {(
                  [
                    { id: 'dashboard', label: 'DASHBOARD', icon: LayoutDashboard },
                    { id: 'planilha', label: 'ESTOQUE', icon: FileSpreadsheet },
                    { id: 'movimentacoes', label: 'MOVIMENTAÇÕES', icon: ArrowRightLeft },
                    { id: 'validade-ca', label: 'CONTROLE DE CA', icon: ShieldCheck },
                    { id: 'colaboradores', label: 'COLABORADORES', icon: Users },
                    { id: 'etiquetas-qr', label: 'ETIQUETAS & QR', icon: QrCode },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-50 text-sky-900 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'validade-ca' && kpis.expiredCa > 0 && (
                        <span className="font-mono text-[11px] text-red-700 tabular-nums">
                          {kpis.expiredCa}
                        </span>
                      )}
                      {item.id === 'movimentacoes' && movements.length > 0 && (
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {movements.length}
                        </span>
                      )}
                      {item.id === 'colaboradores' && collaborators.length > 0 && (
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {collaborators.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:hidden">
              <div className="text-[11px] font-medium text-slate-500 mb-2">
                GRUPOS DE FERRAMENTAL
              </div>
              <div className="space-y-0.5">
                {(Object.keys(CATEGORY_LABELS) as InventoryCategory[]).map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        setActiveTab('planilha');
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 text-slate-950 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="truncate uppercase">{CATEGORY_LABELS[cat]}</span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums ml-2">
                        {categoryCounts[cat]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Local Backup & Optional Drive Footer */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              <span>Salvamento local ativo</span>
            </div>
            {lastBackupAt && (
              <div className="text-[10px] text-slate-500">
                Último backup: {formatBackupDateTime(lastBackupAt)}
              </div>
            )}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleExportLocalBackup}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-semibold bg-sky-700 text-white hover:bg-sky-800 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Baixar Backup (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                <span>Restaurar Backup (.json)</span>
              </button>
            </div>

            {driveConnected ? (
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-900 truncate">
                      {driveProfile?.name || 'Google Drive conectado'}
                    </div>
                    <div className="text-[10px] text-emerald-700 font-medium">
                      {driveSyncState === 'saving'
                        ? 'Salvando no Drive...'
                        : driveDbMeta?.lastSyncedAt
                          ? `Drive ativo · ${formatDriveSyncTime(driveDbMeta.lastSyncedAt)}`
                          : 'Banco Google Drive ativo'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnectDriveDb}
                    className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 bg-white cursor-pointer"
                    title="Desconectar Google Drive"
                    aria-label="Desconectar Google Drive"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={driveSyncState === 'saving' || driveSyncState === 'loading'}
                  onClick={() => void handleSaveDriveDbNow()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Salvar agora no Drive</span>
                </button>
              </div>
            ) : driveConfigured ? (
              <button
                type="button"
                disabled={driveSyncState === 'connecting'}
                onClick={() => void handleConnectDriveDb()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-[11px] font-semibold border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                {driveSyncState === 'connecting' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-700" />
                ) : (
                  <svg
                    viewBox="0 0 48 48"
                    className="w-3.5 h-3.5 shrink-0"
                    aria-hidden="true"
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
                  {driveSyncState === 'connecting'
                    ? 'Conectando...'
                    : 'Conectar Google Drive'}
                </span>
              </button>
            ) : (
              <p className="text-[10px] text-slate-500 pt-1 border-t border-slate-200 leading-relaxed">
                Google Drive indisponível no momento.
              </p>
            )}

            <div className="pt-1 border-t border-slate-200">
              <PWAInstallButton
                className="border border-sky-200 bg-sky-50/70 justify-center"
                onAction={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 p-4 lg:p-6 space-y-5">
          {/* Google Drive Error Banner (never shows stale deleted-project 403) */}
          {driveError && !isDeletedProjectMessage(driveError) && (
            <div
              role="alert"
              className="bg-red-50 border border-red-300 px-4 py-3 text-xs text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold">Erro ao conectar ou salvar no Google Drive</p>
                  <p className="mt-0.5 break-words text-red-800 leading-relaxed">
                    {driveError}
                  </p>
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-2 shrink-0">
                {isUnauthorizedDomainMessage(driveError) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const host = getCurrentHostname();
                        if (!host) return;
                        void navigator.clipboard?.writeText(host);
                        setDomainCopied(true);
                        showToast('Domínio copiado (sem https:// e sem /).');
                        setTimeout(() => setDomainCopied(false), 2500);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-red-300 bg-white text-red-900 hover:bg-red-100 cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
                    >
                      <span>Abrir Firebase</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
                {driveError.toLowerCase().includes('origin_mismatch') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const origin =
                          typeof window !== 'undefined' ? window.location.origin : '';
                        if (!origin) return;
                        void navigator.clipboard?.writeText(origin);
                        setOriginCopied(true);
                        showToast('Origem copiada para a área de transferência.');
                        setTimeout(() => setOriginCopied(false), 2500);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-red-300 bg-white text-red-900 hover:bg-red-100 cursor-pointer"
                    >
                      {originCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" />
                          <span>Origem copiada</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copiar origem</span>
                        </>
                      )}
                    </button>
                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
                    >
                      <span>Abrir Google Cloud</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void handleConnectDriveDb()}
                  className="px-3 py-1.5 text-[11px] font-medium border border-red-300 bg-white text-red-900 hover:bg-red-100 cursor-pointer"
                >
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearDriveError();
                    showToast('Modo local ativo — seus dados continuam salvos neste navegador.');
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium border border-red-300 bg-white text-red-800 hover:bg-red-100 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {/* Main Tab Content */}
          {activeTab === 'dashboard' && (
            <DashboardView
              items={items}
              movements={movements}
              collaborators={collaborators}
              kpis={kpis}
              policy={policy}
              onChangePolicy={setPolicy}
              indicators={indicators}
              categoryCounts={categoryCounts}
              onNavigateTab={setActiveTab}
              onFilterStock={(filter) => {
                setStatusFilter(filter === 'ALL' ? 'ALL' : 'REORDER');
                setActiveTab('planilha');
              }}
              onFilterCategory={(cat) => {
                setCategoryFilter(cat);
                setActiveTab('planilha');
              }}
              onEditItem={(item) => {
                setEditingItem(item);
                setEquipmentModalOpen(true);
              }}
            />
          )}

          {activeTab === 'planilha' && (
            <section
              aria-label="Estoque"
              className={
                isSpreadsheetFullscreen
                  ? 'fixed inset-x-0 top-14 bottom-0 z-20 bg-white flex flex-col overflow-hidden'
                  : 'space-y-3'
              }
            >
              {/* Workspace Toolbar */}
              {!isSpreadsheetFullscreen && (
              <div className="bg-white border border-slate-200 p-3.5 space-y-3 shrink-0">
                {/* Row 1: Extended Search + Status Filter Tabs */}
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  <div className="relative flex-1 min-w-[240px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar por ID_CODIGO, DESCRICAO, CA ou OBSERVACAO..."
                      className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Limpar busca"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setScannerModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Abrir leitor de QR Code e Código de Barras pela câmera"
                  >
                    <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
                    <span>LER QR / BARRA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOcrInitialHint('');
                      setOcrModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-emerald-700 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Ler rótulo/embalagem com OCR avançado e preencher o cadastro automaticamente"
                  >
                    <ScanText className="w-3.5 h-3.5 shrink-0" />
                    <span>LER PRODUTO (OCR)</span>
                  </button>

                  {/* Segmented Status Filter */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 overflow-x-auto shrink-0">
                    {(
                      [
                        { id: 'ALL', label: 'TODOS' },
                        { id: 'GOOD', label: 'ESTOQUE BOM' },
                        { id: 'REORDER', label: 'REPOR ESTOQUE' },
                        { id: 'CA_EXPIRED', label: 'CA ATENÇÃO' },
                      ] as const
                    ).map((seg) => (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() => setStatusFilter(seg.id)}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          statusFilter === seg.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {seg.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 2: CSV Import / Export & View Actions */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => void handleFileImport(e)}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setIsSpreadsheetFullscreen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSpreadsheetFullscreen
                          ? 'border-sky-700 bg-sky-700 text-white hover:bg-sky-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                      title={
                        isSpreadsheetFullscreen
                          ? 'Sair da tela cheia (Esc)'
                          : 'Abrir planilha em tela cheia'
                      }
                      aria-pressed={isSpreadsheetFullscreen}
                    >
                      {isSpreadsheetFullscreen ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span>SAIR DA TELA CHEIA</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>TELA CHEIA</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintSpreadsheet}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>IMPRIMIR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>IMPORTAR CSV</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setExportMenuOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>EXPORTAR PLANILHA</span>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                      </button>

                    {exportMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setExportMenuOpen(false)}
                        />
                        <div className="absolute right-0 mt-1 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-300 shadow-lg z-40">
                          <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                            Somente a Planilha Completa ({items.length > 0 ? items.length : INITIAL_R2T_ITEMS.length} linhas · todos os detalhes)
                          </div>

                          <button
                            type="button"
                            onClick={() => handleExport('pdf-completo')}
                            className="w-full text-left px-3 py-2.5 hover:bg-sky-50 transition-colors cursor-pointer flex items-start gap-2.5"
                          >
                            <FileText className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                EXPORTAR EM PDF (.pdf)
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Planilha completa (19 colunas, indicadores e CA) em A4 paisagem
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExport('docx-completo')}
                            className="w-full text-left px-3 py-2.5 hover:bg-sky-50 transition-colors cursor-pointer border-t border-slate-100 flex items-start gap-2.5"
                          >
                            <FileText className="w-4 h-4 text-sky-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                EXPORTAR EM WORD (.docx)
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Planilha completa (19 colunas com indicadores) editável no Word
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExport('xlsx-completo')}
                            className="w-full text-left px-3 py-2.5 hover:bg-sky-50 transition-colors cursor-pointer border-t border-slate-100 flex items-start gap-2.5"
                          >
                            <FileSpreadsheet className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                EXPORTAR EM EXCEL (.xlsx)
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Planilha completa (22 colunas: indicadores, saldo e CA)
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setExportMenuOpen(false);
                              setShareModalChannel('email');
                            }}
                            className="w-full text-left px-3 py-2.5 hover:bg-sky-50 transition-colors cursor-pointer border-t border-slate-200 flex items-start gap-2.5"
                          >
                            <Mail className="w-4 h-4 text-sky-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                EXPORTAR POR E-MAIL
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Enviar somente a planilha completa por e-mail
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setExportMenuOpen(false);
                              setShareModalChannel('whatsapp');
                            }}
                            className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 transition-colors cursor-pointer border-t border-slate-100 flex items-start gap-2.5"
                          >
                            <MessageCircle className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                EXPORTAR POR WHATSAPP
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Enviar somente a planilha completa no WhatsApp
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setExportMenuOpen(false);
                              setGoogleDriveModalOpen(true);
                            }}
                            className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 transition-colors cursor-pointer border-t border-slate-200 flex items-start gap-2.5"
                          >
                            <HardDrive className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                GOOGLE DRIVE / PLANILHAS GOOGLE
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Conectar, salvar, atualizar ou importar do Google Drive
                              </div>
                            </div>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                    <button
                      type="button"
                      onClick={() => setGoogleDriveModalOpen(true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        linkedDriveFile
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                      title={
                        linkedDriveFile
                          ? `Conectado a: ${linkedDriveFile.name}`
                          : 'Conectar a planilha ao Google Drive'
                      }
                    >
                      <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
                      <span>GOOGLE DRIVE</span>
                      {linkedDriveFile && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                          aria-label="Planilha vinculada"
                        />
                      )}
                    </button>
                    {items.length > 0 && items.length < 79 && (
                      <button
                        type="button"
                        disabled={syncingAction}
                        onClick={() => void handleSeedBaseCatalog()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderSync className="w-3.5 h-3.5" />
                        <span>RESTAURAR BASE (79)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setEquipmentPrefill(null);
                        setEquipmentModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium tracking-wide bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>NOVO EQUIPAMENTO</span>
                    </button>
                  </div>
                </div>
              </div>
              )}

              {!isSpreadsheetFullscreen && (
                <FileDropZone
                  compact
                  accept=".csv,text/csv"
                  title="ARRASTE E SOLTE UM ARQUIVO .CSV AQUI"
                  subtitle="ou clique para selecionar e importar para a planilha"
                  onFileSelect={(file) => void processSpreadsheetFile(file)}
                />
              )}

              <SpreadsheetGrid
                items={filteredAndSortedItems}
                loading={false}
                sortField={sortField}
                sortDirection={sortDirection}
                onSort={handleSort}
                onQuickSaveCell={handleQuickSaveCellSafe}
                onEditItem={(item) => {
                  setEditingItem(item);
                  setEquipmentModalOpen(true);
                }}
                onOpenMovement={(item) => setMovementItem(item)}
                onOpenQr={(item) => setQrItem(item)}
                onResetFilters={resetFilters}
                onSeedBase={() => void handleSeedBaseCatalog()}
                hasActiveFilters={hasActiveFilters}
                isFullscreen={isSpreadsheetFullscreen}
                indicators={indicators}
                policy={policy}
              />
            </section>
          )}

          {activeTab === 'movimentacoes' && (
            <MovementsView
              movements={movements}
              onGoToSpreadsheet={() => setActiveTab('planilha')}
              onClearAllMovements={deleteAllMovements}
              onToast={showToast}
            />
          )}

          {activeTab === 'validade-ca' && (
            <CaComplianceView
              items={items}
              onEditItem={(item) => {
                setEditingItem(item);
                setEquipmentModalOpen(true);
              }}
              onExportCa={() => handleExportCaValidity('xlsx')}
            />
          )}

          {activeTab === 'colaboradores' && (
            <CollaboratorsView
              collaborators={collaborators}
              movements={movements}
              onNewCollaborator={() => {
                setEditingCollaborator(null);
                setCollaboratorModalOpen(true);
              }}
              onEditCollaborator={(col) => {
                setEditingCollaborator(col);
                setCollaboratorModalOpen(true);
              }}
              onPrintFicha={handlePrintCollaboratorFicha}
              onNewFichaEpi={() => setNewFichaModalOpen(true)}
              onRegisterMovement={(col) => {
                setColMovementTarget(col);
                setColMovementModalOpen(true);
              }}
              onImportCollaborators={importCollaborators}
              onDeleteCollaborator={handleDeleteCollaborator}
              onClearCorruptedCollaborators={clearCorruptedCollaborators}
              onDeleteAllCollaborators={deleteAllCollaborators}
              onToast={showToast}
            />
          )}

          {activeTab === 'etiquetas-qr' && (
            <QrLabelsView
              items={items}
              onOpenQrModal={(item) => setQrItem(item)}
              onPrintBatch={(batchItems) => void handlePrintBatchQr(batchItems)}
              onOpenScanner={() => setScannerModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-4 py-2.5 text-xs font-medium shadow-md border border-slate-700 no-print"
        >
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      <EquipmentModal
        isOpen={equipmentModalOpen}
        editingItem={editingItem}
        items={items}
        initialPrefill={equipmentPrefill}
        onClose={() => {
          setEquipmentModalOpen(false);
          setEditingItem(null);
          setEquipmentPrefill(null);
        }}
        onSave={handleSaveEquipment}
        onDelete={handleDeleteEquipment}
        onToast={showToast}
      />

      <CollaboratorModal
        isOpen={collaboratorModalOpen}
        editingCollaborator={editingCollaborator}
        onClose={() => {
          setCollaboratorModalOpen(false);
          setEditingCollaborator(null);
        }}
        onSave={handleSaveCollaborator}
        onDelete={handleDeleteCollaborator}
      />

      <CollaboratorMovementModal
        isOpen={colMovementModalOpen}
        collaborator={colMovementTarget}
        collaborators={collaborators}
        items={getItemsInOriginalOrder(items)}
        onClose={() => {
          setColMovementModalOpen(false);
          setColMovementTarget(null);
        }}
        onSubmitMovement={async (params) => {
          await recordMovement(params);
          showToast(
            `${params.tipo} registrada para ${params.responsavel} — ${params.item.idCodigo} (${params.quantidade} ${params.item.unidade}).`
          );
        }}
      />

      <NewFichaEpiModal
        isOpen={newFichaModalOpen}
        collaborators={collaborators}
        items={getItemsInOriginalOrder(items)}
        fichasEpi={fichasEpi}
        onClose={() => setNewFichaModalOpen(false)}
        onGenerate={handleIssueNewFichaEpi}
        onReprintFicha={handleReprintFichaEpi}
        onDeleteFicha={deleteFichaEpi}
        onDeleteAllFichas={deleteAllFichasEpi}
        onToast={showToast}
      />

      <MovementModal
        item={movementItem}
        collaborators={collaborators}
        onClose={() => setMovementItem(null)}
        onSubmitMovement={async (params) => {
          await recordMovement(params);
          showToast(
            `${params.tipo} registrada para ${params.item.idCodigo} (${params.quantidade} ${params.item.unidade}).`
          );
        }}
      />

      <QrLabelModal
        item={qrItem}
        onClose={() => setQrItem(null)}
        onPrintItem={(item) => {
          setQrItem(null);
          void handlePrintSingleQr(item);
        }}
      />

      <PrintPreviewModal
        isOpen={Boolean(printPreview)}
        title={printPreview?.title || ''}
        htmlContent={printPreview?.html || ''}
        filename={printPreview?.filename || 'documento_r2t.html'}
        onClose={() => setPrintPreview(null)}
        onToast={showToast}
      />

      <ShareExportModal
        isOpen={Boolean(shareModalChannel)}
        initialChannel={shareModalChannel || 'email'}
        allItems={getItemsInOriginalOrder(items.length > 0 ? items : INITIAL_R2T_ITEMS)}
        metricsByItemId={metricsByItemId}
        onClose={() => setShareModalChannel(null)}
        onDownloadDocument={(format: ShareDocumentFormat) => {
          handleExport(format);
        }}
        onToast={showToast}
      />

      <GoogleDriveModal
        isOpen={googleDriveModalOpen}
        onClose={() => setGoogleDriveModalOpen(false)}
        userId="local-preview"
        userEmail={driveProfile?.email}
        items={getItemsInOriginalOrder(items.length > 0 ? items : INITIAL_R2T_ITEMS)}
        metricsByItemId={metricsByItemId}
        onImportItems={importItems}
        onLinkedChange={setLinkedDriveFile}
        onToast={showToast}
      />

      <ScannerModal
        isOpen={scannerModalOpen}
        items={items}
        onClose={() => setScannerModalOpen(false)}
        onFilterByCode={(code) => {
          setCategoryFilter('TODOS');
          setStatusFilter('ALL');
          setSearchTerm(code);
          setActiveTab('planilha');
        }}
        onOpenMovement={(item) => setMovementItem(item)}
        onEditItem={(item) => {
          setEditingItem(item);
          setEquipmentPrefill(null);
          setEquipmentModalOpen(true);
        }}
        onRegisterWithOcr={(code) => {
          setOcrInitialHint(`Código lido na etiqueta: ${code}`);
          setOcrModalOpen(true);
        }}
        onToast={showToast}
      />

      <ProductOcrModal
        isOpen={ocrModalOpen}
        items={items}
        initialHint={ocrInitialHint}
        onClose={() => {
          setOcrModalOpen(false);
          setOcrInitialHint('');
        }}
        onApplyPrefill={(prefill) => {
          setEditingItem(null);
          setEquipmentPrefill(prefill);
          setEquipmentModalOpen(true);
          showToast('Cadastro preenchido automaticamente via OCR. Revise e salve.');
        }}
        onEditExistingItem={(item) => {
          setEditingItem(item);
          setEquipmentPrefill(null);
          setEquipmentModalOpen(true);
        }}
        onToast={showToast}
      />

      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleSelectBackupFile(e)}
      />

      {pendingBackupRestore && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-backup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-300 shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
              <h2
                id="restore-backup-title"
                className="text-sm font-bold text-slate-950"
              >
                Confirmar restauração de backup
              </h2>
              <button
                type="button"
                onClick={() => setPendingBackupRestore(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed">
                Substituir os dados atuais pelos registros do arquivo{' '}
                <strong className="text-slate-950 break-all">
                  {pendingBackupRestore.fileName}
                </strong>
                ?
              </p>
              <div className="bg-slate-50 border border-slate-200 p-3 space-y-1 text-[11px] font-mono text-slate-800">
                <div>Equipamentos: {pendingBackupRestore.snapshot.items.length}</div>
                <div>Movimentações: {pendingBackupRestore.snapshot.movements.length}</div>
                <div>Colaboradores: {pendingBackupRestore.snapshot.collaborators.length}</div>
                <div>Fichas EPI: {pendingBackupRestore.snapshot.fichasEpi.length}</div>
                {pendingBackupRestore.snapshot.updatedAt && (
                  <div className="pt-1 text-slate-500 font-sans">
                    Data do arquivo:{' '}
                    {formatBackupDateTime(pendingBackupRestore.snapshot.updatedAt)}
                  </div>
                )}
              </div>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2">
                Dica: se quiser guardar uma cópia do estado atual antes, cancele e clique em{' '}
                <strong>Baixar Backup (.json)</strong>.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setPendingBackupRestore(null)}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRestoreBackup}
                className="px-4 py-2 text-xs font-semibold bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
              >
                Restaurar dados
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
