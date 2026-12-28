import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, ScanBarcode, Search, X } from 'lucide-react';
import {
  Collaborator,
  EquipmentItem,
  FIELD_LIMITS,
  MovementType,
} from '../types/inventory';
import { getCaStatus } from '../utils/inventoryHelpers';
import { ScannerModal } from './ScannerModal';

interface CollaboratorMovementModalProps {
  isOpen: boolean;
  collaborator: Collaborator | null;
  collaborators: Collaborator[];
  items: EquipmentItem[];
  onClose: () => void;
  onSubmitMovement: (params: {
    item: EquipmentItem;
    tipo: MovementType;
    quantidade: number;
    responsavel: string;
    motivo: string;
  }) => Promise<void>;
}

const RETURN_REASONS = [
  { code: 'SE', label: 'SE - Saída da Empresa' },
  { code: 'MU', label: 'MU - Danificação por mau uso' },
  { code: 'DN', label: 'DN - Desgaste Natural' },
  { code: 'DF', label: 'DF - Defeito de Fabricação' },
] as const;

type CollaboratorMovementType = 'SAIDA' | 'ENTRADA' | 'DEVOLUCAO';

export function CollaboratorMovementModal({
  isOpen,
  collaborator,
  collaborators,
  items,
  onClose,
  onSubmitMovement,
}: CollaboratorMovementModalProps) {
  const [tipo, setTipo] = useState<CollaboratorMovementType>('SAIDA');
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<string>('');
  const [collaboratorSearch, setCollaboratorSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [itemSearch, setItemSearch] = useState('');
  const [quantidade, setQuantidade] = useState<number>(1);
  const [motivo, setMotivo] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTipo('SAIDA');
    setSelectedCollaboratorId(collaborator?.id || '');
    setCollaboratorSearch('');
    setSelectedItemId('');
    setItemSearch('');
    setQuantidade(1);
    setMotivo('');
    setError(null);
    setScannerOpen(false);
  }, [isOpen, collaborator]);

  const activeCollaborator = useMemo(
    () =>
      collaborator && selectedCollaboratorId === collaborator.id
        ? collaborator
        : collaborators.find((c) => c.id === selectedCollaboratorId) || null,
    [collaborator, collaborators, selectedCollaboratorId]
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const filteredCollaborators = useMemo(() => {
    const q = collaboratorSearch.trim().toUpperCase();
    const list = q
      ? collaborators.filter(
          (c) =>
            c.nome.toUpperCase().includes(q) ||
            c.matricula.toUpperCase().includes(q) ||
            c.funcao.toUpperCase().includes(q)
        )
      : collaborators;
    return list.slice(0, 40);
  }, [collaborators, collaboratorSearch]);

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
    return list.slice(0, 40);
  }, [items, itemSearch]);

  if (!isOpen) return null;

  const projectedBalance = selectedItem
    ? tipo === 'ENTRADA' || tipo === 'DEVOLUCAO'
      ? selectedItem.saldo + (Number(quantidade) || 0)
      : Math.max(0, selectedItem.saldo - (Number(quantidade) || 0))
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollaborator) {
      setError('Selecione o colaborador responsável pela movimentação.');
      return;
    }
    if (!selectedItem) {
      setError('Selecione o equipamento ou EPI a ser movimentado.');
      return;
    }
    if (
      !Number.isFinite(quantidade) ||
      quantidade <= 0 ||
      quantidade > FIELD_LIMITS.saldoMax
    ) {
      setError(
        `Informe uma quantidade válida entre 1 e ${FIELD_LIMITS.saldoMax.toLocaleString('pt-BR')}.`
      );
      return;
    }
    if (tipo === 'SAIDA' && quantidade > selectedItem.saldo) {
      setError(
        `Saldo insuficiente para saída. Disponível em estoque: ${selectedItem.saldo} ${selectedItem.unidade}.`
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmitMovement({
        item: selectedItem,
        tipo,
        quantidade,
        responsavel: activeCollaborator.nome.trim(),
        motivo: motivo.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSubmitting(false);
    }
  };

  const caStatus = selectedItem?.validadeCa ? getCaStatus(selectedItem.validadeCa) : 'none';
  const submitLabel =
    tipo === 'ENTRADA'
      ? 'CONFIRMAR ENTRADA'
      : tipo === 'DEVOLUCAO'
        ? 'CONFIRMAR DEVOLUÇÃO'
        : 'CONFIRMAR SAÍDA';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="col-movement-modal-title"
    >
      <div className="bg-white border border-slate-300 shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-sky-700 shrink-0" />
            <div className="min-w-0">
              <h2
                id="col-movement-modal-title"
                className="text-sm font-bold text-slate-950 uppercase tracking-wide"
              >
                Registrar Movimentação do Colaborador
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Entrada, saída ou devolução vinculada à Ficha de Controle de EPI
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
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Operation Type */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
              Tipo de Operação
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200">
              {(
                [
                  {
                    id: 'SAIDA',
                    label: 'SAÍDA',
                    activeCls: 'bg-white text-red-700 border border-red-200 shadow-xs',
                  },
                  {
                    id: 'ENTRADA',
                    label: 'ENTRADA',
                    activeCls:
                      'bg-white text-emerald-700 border border-emerald-200 shadow-xs',
                  },
                  {
                    id: 'DEVOLUCAO',
                    label: 'DEVOLUÇÃO',
                    activeCls: 'bg-white text-sky-800 border border-sky-200 shadow-xs',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTipo(opt.id);
                    setError(null);
                  }}
                  className={`py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    tipo === opt.id
                      ? opt.activeCls
                      : 'text-slate-600 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Collaborator */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Colaborador *
            </label>
            {activeCollaborator && (
              <div className="px-3 py-2 bg-sky-50 border border-sky-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-950 truncate">
                    {activeCollaborator.nome}
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono truncate">
                    Matrícula: {activeCollaborator.matricula || '—'} ·{' '}
                    {activeCollaborator.funcao || '—'}
                  </div>
                </div>
                {!collaborator && (
                  <button
                    type="button"
                    onClick={() => setSelectedCollaboratorId('')}
                    className="text-[11px] font-medium text-sky-800 hover:underline shrink-0 cursor-pointer"
                  >
                    Trocar
                  </button>
                )}
              </div>
            )}
            {!activeCollaborator && (
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={collaboratorSearch}
                    onChange={(e) => setCollaboratorSearch(e.target.value)}
                    placeholder="Buscar colaborador por nome ou matrícula..."
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                  />
                </div>
                <div className="border border-slate-200 max-h-36 overflow-y-auto divide-y divide-slate-100">
                  {filteredCollaborators.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
                      Nenhum colaborador encontrado.
                    </div>
                  ) : (
                    filteredCollaborators.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCollaboratorId(c.id);
                          setError(null);
                        }}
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
          </div>

          {/* Equipment / EPI selector */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Equipamento / EPI *
            </label>
            {selectedItem ? (
              <div className="px-3 py-2 bg-slate-50 border border-slate-300 flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-slate-950">
                    <span className="font-mono text-sky-800 mr-1.5">
                      {selectedItem.idCodigo}
                    </span>
                    {selectedItem.descricao}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 flex flex-wrap gap-x-2">
                    <span>
                      Saldo: <strong>{selectedItem.saldo}</strong> {selectedItem.unidade}
                    </span>
                    {selectedItem.ca && <span>· CA: {selectedItem.ca}</span>}
                    {selectedItem.validadeCa && (
                      <span
                        className={
                          caStatus === 'expired'
                            ? 'text-red-700 font-bold'
                            : caStatus === 'expiring'
                              ? 'text-amber-700 font-bold'
                              : ''
                        }
                      >
                        · Validade: {selectedItem.validadeCa}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItemId('')}
                  className="text-[11px] font-medium text-sky-800 hover:underline shrink-0 cursor-pointer"
                >
                  Trocar
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Buscar equipamento por código, descrição ou CA..."
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 shrink-0 cursor-pointer whitespace-nowrap"
                    title="Ler QR Code ou Código de Barras do equipamento"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>Ler código</span>
                  </button>
                </div>
                <div className="border border-slate-200 max-h-40 overflow-y-auto divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
                      Nenhum equipamento encontrado.
                    </div>
                  ) : (
                    filteredItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          setSelectedItemId(it.id);
                          setError(null);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-sky-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-bold text-slate-900 mr-1.5">
                            {it.idCodigo}
                          </span>
                          <span className="text-slate-700">{it.descricao}</span>
                        </div>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            it.saldo === 0 ? 'text-red-700 font-bold' : 'text-slate-600'
                          }`}
                        >
                          {it.saldo} {it.unidade}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quantity & Projection */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide mb-1">
                Quantidade {selectedItem ? `(${selectedItem.unidade})` : ''}
              </label>
              <input
                type="number"
                required
                min={1}
                max={FIELD_LIMITS.saldoMax}
                value={quantidade}
                onChange={(e) => setQuantidade(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 px-3 py-2 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-slate-500 uppercase">
                Projeção de Saldo
              </span>
              {selectedItem ? (
                <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="text-xs text-slate-500">{selectedItem.saldo}</span>
                  <span className="text-xs text-slate-400">→</span>
                  <span className="text-sm font-bold text-slate-900">
                    {projectedBalance} {selectedItem.unidade}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-400 mt-0.5">
                  Selecione um equipamento
                </span>
              )}
            </div>
          </div>

          {/* Motivo / Return Reason Codes */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide">
              Motivo / Observação
            </label>
            {tipo === 'DEVOLUCAO' && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {RETURN_REASONS.map((r) => {
                  const selected = motivo.startsWith(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => setMotivo(r.label)}
                      className={`px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'border-sky-700 bg-sky-50 text-sky-900 font-semibold'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              type="text"
              maxLength={FIELD_LIMITS.motivoMax}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={
                tipo === 'DEVOLUCAO'
                  ? 'Ex: DN - Desgaste Natural'
                  : tipo === 'ENTRADA'
                    ? 'Ex: Reposição de estoque / Devolução de obra'
                    : 'Ex: Entrega periódica de EPI em campo'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer uppercase"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 transition-colors cursor-pointer uppercase ${
                tipo === 'SAIDA'
                  ? 'bg-red-700 hover:bg-red-800'
                  : tipo === 'ENTRADA'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-sky-700 hover:bg-sky-800'
              }`}
            >
              {submitting ? 'REGISTRANDO...' : submitLabel}
            </button>
          </div>
        </form>
      </div>

      <ScannerModal
        isOpen={scannerOpen}
        items={items}
        title="Selecionar EPI por QR Code ou Barra"
        selectOnly
        onClose={() => setScannerOpen(false)}
        onSelectItem={(item) => {
          setSelectedItemId(item.id);
          setError(null);
        }}
      />
    </div>
  );
}
