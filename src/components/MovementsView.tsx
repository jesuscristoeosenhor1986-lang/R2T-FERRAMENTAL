import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { MovementType, StockMovement } from '../types/inventory';
import { formatTimestamp } from '../utils/inventoryHelpers';

interface MovementsViewProps {
  movements: StockMovement[];
  onGoToSpreadsheet: () => void;
  onClearAllMovements: (
    onProgress?: (progress: { done: number; total: number; failed: number }) => void
  ) => Promise<{ removed: number; failed: number; lastError: string | null }>;
  onToast?: (message: string) => void;
}

export function MovementsView({
  movements,
  onGoToSpreadsheet,
  onClearAllMovements,
  onToast,
}: MovementsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | MovementType>('ALL');
  const [clearing, setClearing] = useState(false);
  const [clearProgress, setClearProgress] = useState<{
    done: number;
    total: number;
    failed: number;
  } | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAck, setConfirmAck] = useState(false);

  const handleConfirmClearAll = async () => {
    if (movements.length === 0) return;
    setClearing(true);
    setClearError(null);
    setClearProgress({ done: 0, total: movements.length, failed: 0 });
    try {
      const result = await onClearAllMovements((progress) => {
        setClearProgress(progress);
      });
      if (result.failed > 0) {
        const msg = result.lastError || 'Erro desconhecido ao zerar movimentações.';
        setClearError(
          `Removida(s): ${result.removed} | Falha(s): ${result.failed}. ${msg}`
        );
        onToast?.(
          result.removed > 0
            ? `${result.removed} removida(s), mas ${result.failed} falharam.`
            : 'Não foi possível zerar as movimentações. Veja o aviso na tela.'
        );
      } else {
        onToast?.(
          result.removed > 0
            ? `Movimentações zeradas (${result.removed} registro(s) removido(s)).`
            : 'Nenhuma movimentação encontrada para remover.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setClearError(msg);
      onToast?.('Erro ao zerar movimentações.');
    } finally {
      setClearing(false);
      setClearProgress(null);
    }
  };

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toUpperCase();
    return movements.filter((m) => {
      if (typeFilter !== 'ALL' && m.tipo !== typeFilter) return false;
      if (!q) return true;
      return (
        m.idCodigo.toUpperCase().includes(q) ||
        m.descricao.toUpperCase().includes(q) ||
        m.responsavel.toUpperCase().includes(q) ||
        m.motivo.toUpperCase().includes(q)
      );
    });
  }, [movements, searchTerm, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 p-3.5 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrar por código, técnico, item ou motivo..."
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
              { id: 'ALL', label: 'TODAS' },
              { id: 'SAIDA', label: 'SAÍDAS' },
              { id: 'ENTRADA', label: 'ENTRADAS' },
              { id: 'DEVOLUCAO', label: 'DEVOLUÇÕES' },
              { id: 'AJUSTE', label: 'AJUSTES' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {movements.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={() => {
              setConfirmAck(false);
              setConfirmOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-red-300 bg-white text-red-700 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            title="Apagar todo o histórico de movimentações (pede confirmação antes)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {clearing && clearProgress
                ? `ZERANDO ${clearProgress.done}/${clearProgress.total}...`
                : `ZERAR (${movements.length})`}
            </span>
          </button>
        )}
      </div>

      {clearError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-300 px-4 py-3 text-xs text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="font-semibold">Não foi possível zerar todas as movimentações</p>
            <p className="mt-0.5 break-words font-mono text-[11px] text-red-800">
              {clearError}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setClearError(null)}
            className="px-2.5 py-1 text-[11px] font-medium border border-red-300 bg-white text-red-800 hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Nenhuma movimentação registrada
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            Utilize o botão "Mov." em qualquer linha do estoque ou em Colaboradores para registrar entregas de EPI, reposições ou devoluções.
          </p>
          <button
            type="button"
            onClick={onGoToSpreadsheet}
            className="mt-5 px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 transition-colors cursor-pointer"
          >
            Voltar para o Estoque
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                <th className="px-3 py-2.5 text-left border-r border-slate-200">DATA / HORA</th>
                <th className="px-3 py-2.5 text-left border-r border-slate-200">OPERAÇÃO</th>
                <th className="px-3 py-2.5 text-left border-r border-slate-200">ID_CODIGO</th>
                <th className="px-3 py-2.5 text-left border-r border-slate-200">EQUIPAMENTO</th>
                <th className="px-3 py-2.5 text-right border-r border-slate-200">QTD</th>
                <th className="px-3 py-2.5 text-right border-r border-slate-200">SALDO ANTERIOR</th>
                <th className="px-3 py-2.5 text-right border-r border-slate-200">SALDO FINAL</th>
                <th className="px-3 py-2.5 text-left border-r border-slate-200">RESPONSÁVEL</th>
                <th className="px-3 py-2.5 text-left">MOTIVO / OBSERVAÇÃO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((mov) => (
                <tr key={mov.id} className="hover:bg-slate-50 h-10">
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500 border-r border-slate-200 whitespace-nowrap tabular-nums">
                    {formatTimestamp(mov.createdAt)}
                  </td>
                  <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                        mov.tipo === 'ENTRADA' || mov.tipo === 'DEVOLUCAO'
                          ? 'text-emerald-700'
                          : mov.tipo === 'SAIDA'
                            ? 'text-amber-700'
                            : 'text-sky-700'
                      }`}
                    >
                      {mov.tipo === 'SAIDA' ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : mov.tipo === 'AJUSTE' ? (
                        <RefreshCw className="w-3 h-3" />
                      ) : (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      )}
                      {mov.tipo}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                    {mov.idCodigo}
                  </td>
                  <td className="px-3 py-2 text-slate-800 border-r border-slate-200 max-w-[260px] truncate">
                    {mov.descricao}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 border-r border-slate-200 tabular-nums">
                    {mov.quantidade}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-500 border-r border-slate-200 tabular-nums">
                    {mov.saldoAnterior}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 border-r border-slate-200 tabular-nums">
                    {mov.saldoPosterior}
                  </td>
                  <td className="px-3 py-2 text-slate-800 border-r border-slate-200 whitespace-nowrap">
                    {mov.responsavel}
                  </td>
                  <td className="px-3 py-2 text-slate-600 max-w-[240px] truncate">
                    {mov.motivo || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-clear-movements-title"
          onClick={() => {
            if (!clearing) {
              setConfirmOpen(false);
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
                  id="confirm-clear-movements-title"
                  className="text-sm font-bold text-slate-950 uppercase"
                >
                  Confirmar zerar movimentações
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Esta ação apagará permanentemente todo o histórico de movimentações (
                  <strong>{movements.length}</strong> registro(s)). O saldo atual dos equipamentos no estoque e o cadastro de colaboradores <strong>não</strong> serão alterados.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-2.5 bg-red-50 border border-red-200 text-xs text-red-900 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmAck}
                onChange={(e) => setConfirmAck(e.target.checked)}
                className="mt-0.5 shrink-0 accent-red-700"
              />
              <span>
                Confirmo que desejo apagar permanentemente todas as movimentações registradas.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={clearing}
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmAck(false);
                }}
                className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                CANCELAR
              </button>
              <button
                type="button"
                disabled={clearing || !confirmAck}
                onClick={() => {
                  setConfirmOpen(false);
                  setConfirmAck(false);
                  void handleConfirmClearAll();
                }}
                className="px-3.5 py-2 text-xs font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                SIM, ZERAR MOVIMENTAÇÕES
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
