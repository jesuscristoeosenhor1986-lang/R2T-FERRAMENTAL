import React, { useEffect, useMemo, useState } from 'react';
import {
  Eraser,
  FileText,
  History,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Collaborator, EquipmentItem, FichaEpi } from '../types/inventory';
import { formatTimestamp } from '../utils/inventoryHelpers';
import {
  FichaEpiExtraRow,
  FichaEpiPrintOptions,
} from '../utils/printHelper';

interface NewFichaEpiModalProps {
  isOpen: boolean;
  collaborators: Collaborator[];
  items: EquipmentItem[];
  fichasEpi: FichaEpi[];
  onClose: () => void;
  onGenerate: (
    collaborator: Collaborator,
    options: FichaEpiPrintOptions
  ) => void | Promise<void>;
  onReprintFicha: (ficha: FichaEpi) => Promise<void>;
  onDeleteFicha: (fichaId: string) => Promise<void>;
  onDeleteAllFichas: () => Promise<{ removed: number; failed: number; lastError: string | null }>;
  onToast?: (message: string) => void;
}

function getTodayBr(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function NewFichaEpiModal({
  isOpen,
  collaborators,
  items,
  fichasEpi,
  onClose,
  onGenerate,
  onReprintFicha,
  onDeleteFicha,
  onDeleteAllFichas,
  onToast,
}: NewFichaEpiModalProps) {
  const [mode, setMode] = useState<'registered' | 'manual' | 'history'>('registered');
  const [colSearch, setColSearch] = useState('');
  const [selectedColId, setSelectedColId] = useState('');

  const [manualNome, setManualNome] = useState('');
  const [manualMatricula, setManualMatricula] = useState('');
  const [manualFuncao, setManualFuncao] = useState('');

  const [numeroBotina, setNumeroBotina] = useState('');
  const [numeroCalca, setNumeroCalca] = useState('');
  const [dataAdmissao, setDataAdmissao] = useState('');
  const [dataDemissao, setDataDemissao] = useState('');

  const [itemSearch, setItemSearch] = useState('');
  const [showItemPicker, setShowItemPicker] = useState(false);
  const [extraRows, setExtraRows] = useState<FichaEpiExtraRow[]>([]);
  const [generating, setGenerating] = useState(false);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode(collaborators.length > 0 ? 'registered' : 'manual');
    setColSearch('');
    setSelectedColId('');
    setManualNome('');
    setManualMatricula('');
    setManualFuncao('');
    setNumeroBotina('');
    setNumeroCalca('');
    setDataAdmissao('');
    setDataDemissao('');
    setItemSearch('');
    setShowItemPicker(false);
    setExtraRows([]);
    setGenerating(false);
    setReprintingId(null);
    setConfirmDeleteId(null);
    setDeletingId(null);
    setConfirmDeleteAll(false);
    setDeletingAll(false);
    setHistoryError(null);
  }, [isOpen, collaborators.length]);

  const nextFichaNumero = useMemo(() => {
    const maxSeq = fichasEpi.reduce((acc, f) => {
      const match = f.numero.match(/(\d+)$/);
      const num = match ? Number(match[1]) : 0;
      return Number.isFinite(num) && num > acc ? num : acc;
    }, 0);
    return String(maxSeq + 1).padStart(4, '0');
  }, [fichasEpi]);

  const selectedCol = useMemo(
    () => collaborators.find((c) => c.id === selectedColId) || null,
    [collaborators, selectedColId]
  );

  const selectedColIssuedCount = useMemo(() => {
    if (!selectedCol) return 0;
    const key = selectedCol.nome.trim().toUpperCase();
    return fichasEpi.filter(
      (f) => f.collaboratorId === selectedCol.id || (key && f.nome.trim().toUpperCase() === key)
    ).length;
  }, [selectedCol, fichasEpi]);

  const filteredCollaborators = useMemo(() => {
    const q = colSearch.trim().toUpperCase();
    const list = q
      ? collaborators.filter(
          (c) =>
            c.nome.toUpperCase().includes(q) ||
            c.matricula.toUpperCase().includes(q) ||
            c.funcao.toUpperCase().includes(q)
        )
      : collaborators;
    return list.slice(0, 35);
  }, [collaborators, colSearch]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toUpperCase();
    const list = q
      ? items.filter(
          (it) =>
            it.idCodigo.toUpperCase().includes(q) ||
            it.descricao.toUpperCase().includes(q) ||
            (it.ca || '').toUpperCase().includes(q)
        )
      : items;
    return list.slice(0, 30);
  }, [items, itemSearch]);

  if (!isOpen) return null;

  const hasFichaData = Boolean(
    colSearch ||
      selectedColId ||
      manualNome ||
      manualMatricula ||
      manualFuncao ||
      numeroBotina ||
      numeroCalca ||
      dataAdmissao ||
      dataDemissao ||
      itemSearch ||
      extraRows.length > 0
  );

  const handleClearFichaData = () => {
    setColSearch('');
    setSelectedColId('');
    setManualNome('');
    setManualMatricula('');
    setManualFuncao('');
    setNumeroBotina('');
    setNumeroCalca('');
    setDataAdmissao('');
    setDataDemissao('');
    setItemSearch('');
    setShowItemPicker(false);
    setExtraRows([]);
    onToast?.('Dados da ficha apagados.');
  };

  const handleAddItemRow = (item: EquipmentItem) => {
    setExtraRows((prev) => [
      ...prev,
      {
        quantidade: 1,
        descricao: item.descricao,
        ca: item.ca || '',
        validadeCa: item.validadeCa || '',
        dataEntrega: getTodayBr(),
      },
    ]);
    setItemSearch('');
    setShowItemPicker(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'history') return;
    setGenerating(true);
    try {
      const targetCollaborator: Collaborator =
        mode === 'registered' && selectedCol
          ? selectedCol
          : {
              id: '',
              ownerId: '',
              nome: manualNome.trim().toUpperCase(),
              matricula: manualMatricula.trim(),
              funcao: manualFuncao.trim().toUpperCase(),
              equipe: '',
              telefone: '',
              status: 'ATIVO',
              createdAt: null,
              updatedAt: null,
            };

      await onGenerate(targetCollaborator, {
        fichaNumero: nextFichaNumero,
        numeroBotina: numeroBotina.trim(),
        numeroCalca: numeroCalca.trim(),
        dataAdmissao: dataAdmissao.trim(),
        dataDemissao: dataDemissao.trim(),
        extraRows,
      });
      onClose();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-ficha-modal-title"
    >
      <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-sky-700 shrink-0" />
            <div className="min-w-0">
              <h2
                id="new-ficha-modal-title"
                className="text-sm font-bold text-slate-950 uppercase tracking-wide"
              >
                Gerar Nova Ficha de Controle de EPI
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Modelo oficial R2 Telecomunicações com C.A e VALIDADE CA em A4 paisagem
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Mode selector */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('registered')}
              className={`py-2 px-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                mode === 'registered'
                  ? 'bg-white text-slate-950 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              CADASTRADO
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`py-2 px-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                mode === 'manual'
                  ? 'bg-white text-slate-950 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              MANUAL / EM BRANCO
            </button>
            <button
              type="button"
              onClick={() => setMode('history')}
              className={`py-2 px-1 text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap truncate ${
                mode === 'history'
                  ? 'bg-white text-slate-950 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3 h-3 shrink-0" />
              <span>EMITIDAS ({fichasEpi.length})</span>
            </button>
          </div>

          {mode === 'history' ? (
            <div className="space-y-2.5">
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                Cada ficha emitida fica bloqueada e separada com seu próprio número e itens. Novos lançamentos nunca entram em uma ficha já emitida.
              </div>

              {historyError && (
                <div
                  role="alert"
                  className="px-3 py-2 bg-red-50 border border-red-200 text-[11px] text-red-800 flex items-center justify-between gap-2"
                >
                  <span className="break-words">{historyError}</span>
                  <button
                    type="button"
                    onClick={() => setHistoryError(null)}
                    className="text-red-700 font-semibold shrink-0 cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              )}

              {fichasEpi.length === 0 ? (
                <div className="border border-slate-200 p-8 text-center text-xs text-slate-500">
                  Nenhuma Ficha EPI emitida ainda.
                </div>
              ) : (
                <div className="border border-slate-200 divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                  {fichasEpi.map((ficha) => {
                    const isConfirming = confirmDeleteId === ficha.id;
                    const isDeleting = deletingId === ficha.id;
                    return (
                      <div
                        key={ficha.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-sky-800 shrink-0">
                              Nº {ficha.numero}
                            </span>
                            <span className="font-semibold text-slate-900 truncate">
                              {ficha.nome || 'FICHA EM BRANCO'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                            Emitida em {formatTimestamp(ficha.createdAt)} · {ficha.itemCount} EPI(s)
                            {ficha.matricula ? ` · Mat. ${ficha.matricula}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={reprintingId === ficha.id || isDeleting || deletingAll}
                            onClick={async () => {
                              setReprintingId(ficha.id);
                              try {
                                await onReprintFicha(ficha);
                              } finally {
                                setReprintingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{reprintingId === ficha.id ? 'ABRINDO...' : 'Reimprimir'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting || deletingAll}
                            onClick={async () => {
                              if (!isConfirming) {
                                setConfirmDeleteAll(false);
                                setConfirmDeleteId(ficha.id);
                                return;
                              }
                              setDeletingId(ficha.id);
                              setHistoryError(null);
                              try {
                                await onDeleteFicha(ficha.id);
                                setConfirmDeleteId(null);
                                onToast?.(`Ficha EPI Nº ${ficha.numero} apagada.`);
                              } catch (err) {
                                const msg =
                                  err instanceof Error ? err.message : 'Erro ao apagar ficha.';
                                setHistoryError(msg);
                                onToast?.('Não foi possível apagar a ficha.');
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            className={`inline-flex items-center gap-1 p-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${
                              isConfirming
                                ? 'bg-red-700 text-white border-red-700 px-2 text-[11px] font-medium'
                                : 'text-slate-400 hover:text-red-700 border-transparent hover:border-red-200 hover:bg-red-50'
                            }`}
                            title={
                              isConfirming
                                ? 'Clique novamente para confirmar exclusão'
                                : 'Apagar esta ficha emitida'
                            }
                            aria-label={`Apagar ficha Nº ${ficha.numero}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {isConfirming && <span>{isDeleting ? 'Apagando...' : 'Excluir?'}</span>}
                          </button>
                          {isConfirming && !isDeleting && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[11px] border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Não
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {confirmDeleteAll && fichasEpi.length > 0 && (
                <div className="px-3 py-2.5 bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2 text-xs text-red-900">
                  <span>
                    Apagar permanentemente todas as <strong>{fichasEpi.length}</strong> ficha(s) emitida(s)?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={() => setConfirmDeleteAll(false)}
                      className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      CANCELAR
                    </button>
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={async () => {
                        setDeletingAll(true);
                        setHistoryError(null);
                        try {
                          const res = await onDeleteAllFichas();
                          setConfirmDeleteAll(false);
                          setConfirmDeleteId(null);
                          if (res.failed > 0) {
                            setHistoryError(
                              `Apagada(s): ${res.removed} | Falha(s): ${res.failed}. ${res.lastError || ''}`
                            );
                            onToast?.(`${res.removed} apagada(s), mas ${res.failed} falharam.`);
                          } else {
                            onToast?.(
                              `Todas as ${res.removed} ficha(s) emitida(s) foram apagadas.`
                            );
                          }
                        } catch (err) {
                          setHistoryError(
                            err instanceof Error ? err.message : 'Erro ao apagar fichas.'
                          );
                          onToast?.('Não foi possível apagar as fichas emitidas.');
                        } finally {
                          setDeletingAll(false);
                        }
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer disabled:opacity-50"
                    >
                      {deletingAll ? 'APAGANDO...' : 'SIM, APAGAR TODAS'}
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                {fichasEpi.length > 0 ? (
                  <button
                    type="button"
                    disabled={deletingAll || Boolean(deletingId)}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      setConfirmDeleteAll(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:opacity-45 cursor-pointer uppercase"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>APAGAR TODAS ({fichasEpi.length})</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer uppercase"
                >
                  Fechar
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="px-3 py-2 bg-sky-50 border border-sky-200 text-[11px] text-sky-950 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Nova ficha separada — lançamentos e movimentações anteriores <strong>não</strong> são mesclados nesta ficha.
                </span>
                <span className="font-mono font-bold text-sky-900 shrink-0">
                  PRÓXIMO Nº {nextFichaNumero}
                </span>
              </div>

          {/* Collaborator selector or manual fields */}
          {mode === 'registered' ? (
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                Selecionar Colaborador
              </label>
              {selectedCol ? (
                <div className="px-3 py-2.5 bg-sky-50 border border-sky-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-950 truncate">
                      {selectedCol.nome}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600 truncate">
                      Matrícula: {selectedCol.matricula || '—'} ·{' '}
                      {selectedCol.funcao || '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedColId('')}
                    className="text-[11px] font-medium text-sky-800 hover:underline shrink-0 cursor-pointer"
                  >
                    Trocar
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={colSearch}
                      onChange={(e) => setColSearch(e.target.value)}
                      placeholder="Buscar por nome, matrícula ou função..."
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                    />
                  </div>
                  <div className="border border-slate-200 max-h-36 overflow-y-auto divide-y divide-slate-100">
                    {filteredCollaborators.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
                        Nenhum colaborador encontrado. Use a aba &quot;Manual / Ficha em Branco&quot;.
                      </div>
                    ) : (
                      filteredCollaborators.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedColId(c.id)}
                          className="w-full text-left px-3 py-2 hover:bg-sky-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <span className="font-medium text-slate-900 truncate">
                            {c.nome}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {c.matricula || '—'}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {selectedCol && selectedColIssuedCount > 0 && (
                <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  Este colaborador já possui <strong>{selectedColIssuedCount}</strong> ficha(s) emitida(s). Os novos dados abaixo sairão exclusivamente na nova ficha <strong>Nº {nextFichaNumero}</strong>.
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Nome (opcional)
                </label>
                <input
                  type="text"
                  value={manualNome}
                  onChange={(e) => setManualNome(e.target.value)}
                  placeholder="Deixe em branco para preencher à mão"
                  className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Matrícula (opcional)
                </label>
                <input
                  type="text"
                  value={manualMatricula}
                  onChange={(e) => setManualMatricula(e.target.value)}
                  placeholder="Ex: 524578"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                  Função (opcional)
                </label>
                <input
                  type="text"
                  value={manualFuncao}
                  onChange={(e) => setManualFuncao(e.target.value)}
                  placeholder="Ex: Técnico de Fibra Óptica"
                  className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Extra Header Fields */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                Nº. Botina
              </label>
              <input
                type="text"
                value={numeroBotina}
                onChange={(e) => setNumeroBotina(e.target.value)}
                placeholder="Ex: 42"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                Nº. Calça
              </label>
              <input
                type="text"
                value={numeroCalca}
                onChange={(e) => setNumeroCalca(e.target.value)}
                placeholder="Ex: 44 / M"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                Data Admissão
              </label>
              <input
                type="text"
                value={dataAdmissao}
                onChange={(e) => setDataAdmissao(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 uppercase mb-1">
                Data Demissão
              </label>
              <input
                type="text"
                value={dataDemissao}
                onChange={(e) => setDataDemissao(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
          </div>

          {/* Optional extra EPI rows for the printed sheet */}
          <div className="border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/50">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
                  EPIs adicionais na ficha impressa ({extraRows.length})
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Apenas para preencher a ficha impressa (não altera o saldo do estoque).
                </p>
              </div>
              <div className="flex items-center gap-2">
                {extraRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraRows([])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>LIMPAR ITENS</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowItemPicker((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-sky-700 bg-white text-sky-900 hover:bg-sky-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>ADICIONAR EPI</span>
                </button>
              </div>
            </div>

            {showItemPicker && (
              <div className="space-y-1.5 bg-white p-2 border border-slate-200">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Buscar equipamento por código, descrição ou CA..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-100">
                  {filteredItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => handleAddItemRow(it)}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-sky-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="truncate">
                        <strong className="font-mono text-slate-900 mr-1.5">
                          {it.idCodigo}
                        </strong>
                        {it.descricao}
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-500 shrink-0">
                        {it.ca ? `CA ${it.ca}` : 'S/ CA'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {extraRows.length > 0 && (
              <div className="space-y-1.5">
                {extraRows.map((row, idx) => (
                  <div
                    key={`${row.descricao}-${idx}`}
                    className="bg-white border border-slate-200 px-2.5 py-1.5 flex items-center gap-2 text-xs"
                  >
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={row.quantidade}
                      onChange={(e) => {
                        const qty = Math.max(1, Number(e.target.value) || 1);
                        setExtraRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantidade: qty } : r))
                        );
                      }}
                      className="w-12 px-1.5 py-1 text-xs font-mono text-center border border-slate-300"
                      aria-label="Quantidade"
                    />
                    <div className="min-w-0 flex-1 truncate">
                      <span className="font-medium text-slate-900">{row.descricao}</span>
                      <span className="ml-2 font-mono text-[10.5px] text-slate-500">
                        CA: {row.ca || '—'} · Val: {row.validadeCa || '—'}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={row.dataEntrega}
                      onChange={(e) => {
                        const val = e.target.value;
                        setExtraRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, dataEntrega: val } : r
                          )
                        );
                      }}
                      className="w-24 px-1.5 py-1 text-[11px] font-mono text-center border border-slate-300"
                      placeholder="DD/MM/AAAA"
                      aria-label="Data de entrega"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setExtraRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleClearFichaData}
              disabled={!hasFichaData || generating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-red-300 bg-white text-red-700 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer uppercase"
              title="Apagar todos os campos e EPIs preenchidos nesta ficha"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>APAGAR DADOS</span>
            </button>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer uppercase"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer uppercase"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{generating ? 'EMITINDO...' : `EMITIR FICHA Nº ${nextFichaNumero}`}</span>
              </button>
            </div>
          </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
