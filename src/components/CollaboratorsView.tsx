import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRightLeft,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Collaborator,
  CollaboratorFormValues,
  CollaboratorStatus,
  SortDirection,
  StockMovement,
} from '../types/inventory';
import {
  buildCollaboratorCsvTemplate,
  exportCollaboratorsToCsv,
  exportCollaboratorsToXlsxBlob,
  isCorruptedCollaborator,
  parseCollaboratorsFileBuffer,
} from '../utils/collaboratorCsv';
import { FileDropZone } from './FileDropZone';

interface CollaboratorsViewProps {
  collaborators: Collaborator[];
  movements: StockMovement[];
  onNewCollaborator: () => void;
  onEditCollaborator: (collaborator: Collaborator) => void;
  onPrintFicha: (collaborator: Collaborator, colMovements: StockMovement[]) => void;
  onNewFichaEpi: () => void;
  onRegisterMovement: (collaborator: Collaborator | null) => void;
  onImportCollaborators: (entries: CollaboratorFormValues[]) => Promise<void>;
  onDeleteCollaborator: (collaboratorId: string) => Promise<void>;
  onClearCorruptedCollaborators: (
    targetIds: string[],
    onProgress?: (progress: { done: number; total: number; failed: number }) => void
  ) => Promise<{ removed: number; failed: number; lastError: string | null }>;
  onDeleteAllCollaborators: (
    onProgress?: (progress: { done: number; total: number; failed: number }) => void
  ) => Promise<{ removed: number; failed: number; lastError: string | null }>;
  onToast?: (message: string) => void;
}

type CollaboratorSortField =
  | 'matricula'
  | 'nome'
  | 'funcao'
  | 'equipe'
  | 'telefone'
  | 'status'
  | 'movimentacoes';

export function CollaboratorsView({
  collaborators,
  movements,
  onNewCollaborator,
  onEditCollaborator,
  onPrintFicha,
  onNewFichaEpi,
  onRegisterMovement,
  onImportCollaborators,
  onDeleteCollaborator,
  onClearCorruptedCollaborators,
  onDeleteAllCollaborators,
  onToast,
}: CollaboratorsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CollaboratorStatus>('ALL');
  const [sortField, setSortField] = useState<CollaboratorSortField>('nome');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [importingFile, setImportingFile] = useState(false);
  const [cleaningCorrupted, setCleaningCorrupted] = useState(false);
  const [cleanProgress, setCleanProgress] = useState<{
    done: number;
    total: number;
    failed: number;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkAction, setConfirmBulkAction] = useState<'all' | 'corrupted' | null>(null);
  const [confirmAck, setConfirmAck] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerBlobDownload = (blob: Blob, filename: string) => {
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

  const handleDownloadCsv = () => {
    const dateSuffix = new Date().toISOString().slice(0, 10);
    if (collaborators.length > 0) {
      const cleanList = collaborators.filter((c) => !isCorruptedCollaborator(c));
      const skipped = collaborators.length - cleanList.length;
      const targetList = cleanList.length > 0 ? cleanList : collaborators;
      triggerBlobDownload(
        new Blob([exportCollaboratorsToCsv(targetList)], {
          type: 'text/csv;charset=utf-8;',
        }),
        `COLABORADORES_R2T_FSA_${dateSuffix}.csv`
      );
      if (cleanList.length === 0) {
        onToast?.(`Exportado com aviso: todos os ${targetList.length} registro(s) possuem caracteres inválidos.`);
      } else if (skipped > 0) {
        onToast?.(`${targetList.length} colaborador(es) exportado(s) em CSV (${skipped} corrompido(s) ignorado(s)).`);
      } else {
        onToast?.(`${targetList.length} colaborador(es) exportado(s) em CSV.`);
      }
    } else {
      triggerBlobDownload(
        new Blob([buildCollaboratorCsvTemplate()], {
          type: 'text/csv;charset=utf-8;',
        }),
        'MODELO_COLABORADORES_R2T.csv'
      );
      onToast?.('Modelo CSV de colaboradores baixado.');
    }
  };

  const handleDownloadExcel = () => {
    const dateSuffix = new Date().toISOString().slice(0, 10);
    const cleanList = collaborators.filter((c) => !isCorruptedCollaborator(c));
    const skipped = collaborators.length - cleanList.length;
    const targetList = cleanList.length > 0 ? cleanList : collaborators;
    const blob = exportCollaboratorsToXlsxBlob(targetList);
    triggerBlobDownload(blob, `COLABORADORES_R2T_FSA_${dateSuffix}.xlsx`);
    if (cleanList.length === 0) {
      onToast?.(`Exportado com aviso: todos os ${targetList.length} registro(s) possuem caracteres inválidos.`);
    } else if (skipped > 0) {
      onToast?.(`${targetList.length} colaborador(es) exportado(s) para Excel (${skipped} corrompido(s) ignorado(s)).`);
    } else {
      onToast?.(`${targetList.length} colaborador(es) exportado(s) para Excel (.xlsx).`);
    }
  };

  const processImportFile = async (file: File) => {
    setImportingFile(true);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseCollaboratorsFileBuffer(buffer, file.name);
      if (parsed.length === 0) {
        onToast?.(
          'Nenhum colaborador válido encontrado (verifique se há coluna NOME com texto legível).'
        );
        return;
      }
      await onImportCollaborators(parsed);
      onToast?.(`${parsed.length} colaborador(es) importado(s) corretamente nos campos.`);
    } catch (err) {
      console.error('Erro ao importar planilha de colaboradores:', err);
      onToast?.(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler ou importar o arquivo selecionado.'
      );
    } finally {
      setImportingFile(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processImportFile(file);
    e.target.value = '';
  };

  const corruptedIds = useMemo(
    () => collaborators.filter((c) => isCorruptedCollaborator(c)).map((c) => c.id),
    [collaborators]
  );

  const formatFriendlyDeleteError = (rawErr: string | null): string => {
    const text = rawErr || 'Erro desconhecido ao excluir registros.';
    const lower = text.toLowerCase();
    if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
      return `Limite diário gratuito do banco de dados atingido (Quota exceeded). A cota é renovada à meia-noite (horário do Pacífico). Detalhe: ${text}`;
    }
    if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
      return `Sem permissão para excluir neste banco. Saia e entre novamente com sua conta Google verificada. Detalhe: ${text}`;
    }
    if (lower.includes('offline') || lower.includes('unavailable')) {
      return `Sem conexão com o banco na nuvem no momento. Verifique sua internet e tente novamente. Detalhe: ${text}`;
    }
    return text;
  };

  const runBatchDelete = async (targetIds: string[], label: string) => {
    if (targetIds.length === 0) return;
    setCleaningCorrupted(true);
    setDeleteError(null);
    setCleanProgress({ done: 0, total: targetIds.length, failed: 0 });
    try {
      const result = await onClearCorruptedCollaborators(targetIds, (progress) => {
        setCleanProgress(progress);
      });
      if (result.failed > 0) {
        const friendly = formatFriendlyDeleteError(result.lastError);
        setDeleteError(
          `Removido(s): ${result.removed} | Falha(s): ${result.failed}. ${friendly}`
        );
        onToast?.(
          result.removed > 0
            ? `${result.removed} removido(s), mas ${result.failed} falharam.`
            : 'Falha ao remover registros. Veja o aviso na tela.'
        );
      } else {
        onToast?.(
          result.removed > 0
            ? `${result.removed} ${label} removido(s) com sucesso.`
            : 'Nenhum registro encontrado para remoção.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDeleteError(formatFriendlyDeleteError(msg));
      onToast?.('Erro ao remover registros. Veja o detalhe no aviso vermelho.');
    } finally {
      setCleaningCorrupted(false);
      setCleanProgress(null);
    }
  };

  const handleCleanCorrupted = async () => {
    await runBatchDelete(corruptedIds, 'registro(s) corrompido(s)');
  };

  const handleClearAllCollaborators = async () => {
    if (collaborators.length === 0) return;
    setCleaningCorrupted(true);
    setDeleteError(null);
    setCleanProgress({ done: 0, total: collaborators.length, failed: 0 });
    try {
      const result = await onDeleteAllCollaborators((progress) => {
        setCleanProgress(progress);
      });
      if (result.failed > 0) {
        const friendly = formatFriendlyDeleteError(result.lastError);
        setDeleteError(
          `Removido(s): ${result.removed} | Falha(s): ${result.failed}. ${friendly}`
        );
        onToast?.(
          result.removed > 0
            ? `${result.removed} removido(s), mas ${result.failed} falharam.`
            : 'Falha ao remover registros. Veja o aviso na tela.'
        );
      } else {
        onToast?.(
          result.removed > 0
            ? `Todos os ${result.removed} registro(s) de colaboradores foram removidos.`
            : 'Nenhum registro encontrado para remoção.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDeleteError(formatFriendlyDeleteError(msg));
      onToast?.('Erro ao remover registros. Veja o detalhe no aviso vermelho.');
    } finally {
      setCleaningCorrupted(false);
      setCleanProgress(null);
    }
  };

  const handleSort = (field: CollaboratorSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const renderSortHeader = (
    label: string,
    field: CollaboratorSortField,
    align: 'left' | 'right' = 'left'
  ) => {
    const isActive = sortField === field;
    return (
      <th
        scope="col"
        className={`px-3 py-2.5 border-r border-slate-200 select-none whitespace-nowrap ${
          align === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSort(field)}
          className={`inline-flex items-center gap-1.5 hover:text-slate-950 transition-colors cursor-pointer ${
            align === 'right' ? 'flex-row-reverse' : ''
          }`}
        >
          <span>{label}</span>
          {isActive ? (
            <ArrowDownUp className="w-3 h-3 text-sky-700 shrink-0" />
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-300 shrink-0" />
          )}
        </button>
      </th>
    );
  };

  const movementsByCollaborator = useMemo(() => {
    const map = new Map<string, StockMovement[]>();
    for (const col of collaborators) {
      const normalized = col.nome.trim().toUpperCase();
      const matched = movements.filter(
        (m) => m.responsavel.trim().toUpperCase() === normalized
      );
      map.set(col.id, matched);
    }
    return map;
  }, [collaborators, movements]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toUpperCase();
    const list = collaborators.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.nome.toUpperCase().includes(q) ||
        c.matricula.toUpperCase().includes(q) ||
        c.funcao.toUpperCase().includes(q) ||
        c.equipe.toUpperCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'movimentacoes') {
        const ma = movementsByCollaborator.get(a.id)?.length ?? 0;
        const mb = movementsByCollaborator.get(b.id)?.length ?? 0;
        if (ma !== mb) return (ma - mb) * dir;
        return a.nome.localeCompare(b.nome, 'pt-BR') * dir;
      }
      const valA = String(a[sortField] ?? '').trim();
      const valB = String(b[sortField] ?? '').trim();
      return valA.localeCompare(valB, 'pt-BR') * dir;
    });
  }, [
    collaborators,
    searchTerm,
    statusFilter,
    sortField,
    sortDirection,
    movementsByCollaborator,
  ]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 p-3.5 space-y-3">
        {/* Row 1: Extended Search + Status Filter Tabs */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar colaborador por nome, matrícula, função ou equipe..."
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

          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 overflow-x-auto shrink-0">
            {(
              [
                { id: 'ALL', label: 'TODOS' },
                { id: 'ATIVO', label: 'ATIVOS' },
                { id: 'AFASTADO', label: 'AFASTADOS' },
                { id: 'DESLIGADO', label: 'DESLIGADOS' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Organized Action Bar */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => void handleImportFileChange(e)}
            className="hidden"
          />

          <div className="flex items-center gap-2 flex-wrap">
            {collaborators.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Exportar lista de colaboradores para Excel (.xlsx)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>EXPORTAR EXCEL</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title={
                collaborators.length > 0
                  ? 'Exportar lista de colaboradores em CSV (UTF-8)'
                  : 'Baixar planilha modelo CSV para preenchimento'
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>{collaborators.length > 0 ? 'EXPORTAR CSV' : 'MODELO CSV'}</span>
            </button>
            <button
              type="button"
              disabled={importingFile}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Importar colaboradores via CSV ou Excel (.xlsx / .xls)"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{importingFile ? 'IMPORTANDO...' : 'IMPORTAR CSV / EXCEL'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
            <button
              type="button"
              onClick={onNewFichaEpi}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Gerar nova Ficha de Controle de EPI (em branco ou preenchida)"
            >
              <FileText className="w-3.5 h-3.5 text-sky-700" />
              <span>NOVA FICHA EPI</span>
            </button>
            <button
              type="button"
              onClick={() => onRegisterMovement(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Registrar entrada, saída ou devolução de EPI/equipamento"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>ENTRADA / SAÍDA / DEVOLUÇÃO</span>
            </button>
            <button
              type="button"
              onClick={onNewCollaborator}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>CADASTRAR COLABORADOR</span>
            </button>
            {collaborators.length > 0 && (
              <div className="pl-2 border-l border-slate-200">
                <button
                  type="button"
                  disabled={cleaningCorrupted}
                  onClick={() => {
                    setConfirmAck(false);
                    setConfirmBulkAction('all');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-red-300 bg-white text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  title="Apagar todos os registros de colaboradores (pede confirmação antes)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {cleaningCorrupted && cleanProgress
                      ? `APAGANDO ${cleanProgress.done}/${cleanProgress.total}...`
                      : `APAGAR TODOS (${collaborators.length})`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-300 px-4 py-3 text-xs text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="font-semibold">Não foi possível concluir a exclusão</p>
            <p className="mt-0.5 break-words font-mono text-[11px] text-red-800">
              {deleteError}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="px-2.5 py-1 text-[11px] font-medium border border-red-300 bg-white text-red-800 hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      <FileDropZone
        accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        title="ARRASTE E SOLTE O ARQUIVO AQUI (.CSV, .XLSX OU .XLS)"
        subtitle="ou clique para selecionar a planilha de colaboradores"
        loading={importingFile}
        loadingLabel="IMPORTANDO COLABORADORES..."
        onFileSelect={(file) => void processImportFile(file)}
      />

      {collaborators.length >= 1000 && (
        <div className="bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          Exibindo os primeiros 1.000 registros carregados da nuvem. Ao clicar em <strong>APAGAR TODOS</strong>, o sistema removerá automaticamente todos os lotes do banco de dados de uma única vez.
        </div>
      )}

      {corruptedIds.length > 0 && (
        <div className="bg-red-50 border border-red-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-900">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {corruptedIds.length} registro(s) com caracteres inválidos detectado(s)
              </p>
              <p className="text-red-800 mt-0.5">
                Esses registros foram gerados por uma leitura binária anterior. Remova-os e importe novamente seu arquivo CSV ou Excel (.xlsx / .xls).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={cleaningCorrupted}
              onClick={() => {
                setConfirmAck(false);
                setConfirmBulkAction('corrupted');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-red-700 text-white hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {cleaningCorrupted && cleanProgress
                  ? `Removendo ${cleanProgress.done}/${cleanProgress.total}...`
                  : cleaningCorrupted
                    ? 'Removendo...'
                    : `Limpar ${corruptedIds.length} corrompido(s)`}
              </span>
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            {collaborators.length === 0
              ? 'Nenhum colaborador cadastrado'
              : 'Nenhum colaborador encontrado'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            {collaborators.length === 0
              ? 'Cadastre técnicos e colaboradores da unidade Feira de Santana manualmente ou importe uma planilha CSV / Excel (.xlsx / .xls) para preencher os campos.'
              : 'Ajuste os filtros ou o termo de busca acima.'}
          </p>
          {collaborators.length === 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onNewCollaborator}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Cadastrar Primeiro Colaborador</span>
              </button>
              <button
                type="button"
                disabled={importingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{importingFile ? 'Importando...' : 'Importar CSV / Excel'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar Modelo CSV</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                {renderSortHeader('MATRÍCULA', 'matricula', 'left')}
                {renderSortHeader('NOME COMPLETO', 'nome', 'left')}
                {renderSortHeader('FUNÇÃO / CARGO', 'funcao', 'left')}
                {renderSortHeader('EQUIPE / BASE', 'equipe', 'left')}
                {renderSortHeader('TELEFONE', 'telefone', 'left')}
                {renderSortHeader('STATUS', 'status', 'left')}
                {renderSortHeader('MOVIMENTAÇÕES', 'movimentacoes', 'right')}
                <th className="px-3 py-2.5 text-right whitespace-nowrap">AÇÕES</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((col) => {
                const colMovs = movementsByCollaborator.get(col.id) || [];
                const corrupted = isCorruptedCollaborator(col);
                const confirmingDelete = confirmDeleteId === col.id;
                return (
                  <tr
                    key={col.id}
                    className={`hover:bg-slate-50 min-h-10 ${corrupted ? 'bg-red-50/50' : ''}`}
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 border-r border-slate-200 whitespace-nowrap">
                      {col.matricula || '—'}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900 border-r border-slate-200 min-w-[200px] max-w-[320px] whitespace-normal break-words">
                      {col.nome}
                    </td>
                    <td className="px-3 py-2 text-slate-700 border-r border-slate-200 min-w-[160px] max-w-[260px] whitespace-normal break-words">
                      {col.funcao}
                    </td>
                    <td className="px-3 py-2 text-slate-600 border-r border-slate-200 min-w-[140px] max-w-[220px] whitespace-normal break-words">
                      {col.equipe || '—'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 border-r border-slate-200 whitespace-nowrap">
                      {col.telefone || '—'}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          col.status === 'ATIVO'
                            ? 'text-emerald-700'
                            : col.status === 'AFASTADO'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {col.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 border-r border-slate-200">
                      {colMovs.length}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditCollaborator(col)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-transparent hover:border-slate-200 hover:bg-slate-100 cursor-pointer"
                          title="Editar colaborador"
                          aria-label={`Editar ${col.nome}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirmingDelete) {
                              setConfirmDeleteId(col.id);
                              return;
                            }
                            setConfirmDeleteId(null);
                            setDeleteError(null);
                            void onDeleteCollaborator(col.id).catch((err) => {
                              const msg = err instanceof Error ? err.message : String(err);
                              setDeleteError(formatFriendlyDeleteError(msg));
                              onToast?.('Erro ao excluir o colaborador selecionado.');
                            });
                          }}
                          className={`inline-flex items-center gap-1 p-1.5 border transition-colors cursor-pointer ${
                            confirmingDelete
                              ? 'bg-red-700 text-white border-red-700 px-2 text-[11px] font-medium'
                              : 'text-slate-400 hover:text-red-700 border-transparent hover:border-red-200 hover:bg-red-50'
                          }`}
                          title={
                            confirmingDelete
                              ? 'Clique novamente para confirmar exclusão'
                              : 'Excluir colaborador'
                          }
                          aria-label={`Excluir ${col.nome}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {confirmingDelete && <span>Excluir?</span>}
                        </button>
                        {confirmingDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 text-[11px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Não
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {confirmBulkAction && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-bulk-delete-title"
          onClick={() => {
            if (!cleaningCorrupted) {
              setConfirmBulkAction(null);
              setConfirmAck(false);
            }
          }}
        >
          <div
            className="bg-white border border-slate-300 shadow-xl w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3
                  id="confirm-bulk-delete-title"
                  className="text-sm font-bold text-slate-950 uppercase"
                >
                  {confirmBulkAction === 'all'
                    ? 'Confirmar exclusão de todos os colaboradores'
                    : 'Confirmar limpeza de registros corrompidos'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {confirmBulkAction === 'all'
                    ? `Esta ação apagará permanentemente todos os ${collaborators.length >= 1000 ? 'registros (1.000+)' : `${collaborators.length} registro(s)`} de colaboradores do sistema e do banco de dados na nuvem. Nenhum dado é apagado sem esta confirmação.`
                    : `Esta ação removerá permanentemente os ${corruptedIds.length} registro(s) com caracteres inválidos detectados.`}
                </p>
              </div>
            </div>

            {confirmBulkAction === 'all' && (
              <label className="flex items-start gap-2.5 p-2.5 bg-red-50 border border-red-200 text-xs text-red-900 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmAck}
                  onChange={(e) => setConfirmAck(e.target.checked)}
                  className="mt-0.5 shrink-0 accent-red-700"
                />
                <span>
                  Confirmo que desejo apagar permanentemente todos os colaboradores cadastrados.
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cleaningCorrupted}
                onClick={() => {
                  setConfirmBulkAction(null);
                  setConfirmAck(false);
                }}
                className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                CANCELAR
              </button>
              <button
                type="button"
                disabled={cleaningCorrupted || (confirmBulkAction === 'all' && !confirmAck)}
                onClick={() => {
                  const action = confirmBulkAction;
                  setConfirmBulkAction(null);
                  setConfirmAck(false);
                  if (action === 'all') {
                    void handleClearAllCollaborators();
                  } else if (action === 'corrupted') {
                    void handleCleanCorrupted();
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {confirmBulkAction === 'all' ? 'SIM, APAGAR TODOS' : 'SIM, LIMPAR CORROMPIDOS'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
