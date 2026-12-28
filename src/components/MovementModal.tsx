import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  Collaborator,
  EquipmentItem,
  FIELD_LIMITS,
  MovementType,
} from '../types/inventory';

interface MovementModalProps {
  item: EquipmentItem | null;
  collaborators: Collaborator[];
  onClose: () => void;
  onSubmitMovement: (params: {
    item: EquipmentItem;
    tipo: MovementType;
    quantidade: number;
    responsavel: string;
    motivo: string;
  }) => Promise<void>;
}

export function MovementModal({
  item,
  collaborators,
  onClose,
  onSubmitMovement,
}: MovementModalProps) {
  const [tipo, setTipo] = useState<MovementType>('SAIDA');
  const [quantidade, setQuantidade] = useState<number>(1);
  const [responsavel, setResponsavel] = useState<string>('');
  const [motivo, setMotivo] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTipo(item.saldo > 0 ? 'SAIDA' : 'ENTRADA');
    setQuantidade(1);
    setResponsavel('');
    setMotivo('');
    setError(null);
  }, [item]);

  if (!item) return null;

  const projectedBalance =
    tipo === 'ENTRADA' || tipo === 'DEVOLUCAO'
      ? item.saldo + (Number(quantidade) || 0)
      : tipo === 'SAIDA'
        ? Math.max(0, item.saldo - (Number(quantidade) || 0))
        : Math.max(0, Number(quantidade) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responsavel.trim()) {
      setError('Informe o nome do técnico, colaborador ou responsável.');
      return;
    }
    if (!Number.isFinite(quantidade) || quantidade < 0 || quantidade > FIELD_LIMITS.saldoMax) {
      setError(`Informe um valor numérico válido entre 0 e ${FIELD_LIMITS.saldoMax.toLocaleString('pt-BR')}.`);
      return;
    }
    if (tipo === 'SAIDA' && quantidade > item.saldo) {
      setError(`Saldo insuficiente. Disponível em estoque: ${item.saldo} ${item.unidade}.`);
      return;
    }
    if (quantidade <= 0 && tipo !== 'AJUSTE') {
      setError('A quantidade deve ser maior que zero.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmitMovement({
        item,
        tipo,
        quantidade,
        responsavel: responsavel.trim(),
        motivo: motivo.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-modal-title"
    >
      <div className="bg-white border border-slate-200 w-full max-w-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="movement-modal-title" className="text-base font-semibold text-slate-900">
              Movimentação de Estoque
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {item.idCodigo} · {item.descricao}
            </p>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Segmented Operation Type */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Tipo de Operação
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 border border-slate-200">
              {(
                [
                  { id: 'SAIDA', label: 'Saída' },
                  { id: 'ENTRADA', label: 'Entrada' },
                  { id: 'DEVOLUCAO', label: 'Devolução' },
                  { id: 'AJUSTE', label: 'Ajuste' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTipo(opt.id)}
                  className={`py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    tipo === opt.id
                      ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {tipo === 'AJUSTE' ? `Novo Saldo (${item.unidade})` : `Quantidade (${item.unidade})`}
              </label>
              <input
                type="number"
                required
                min={tipo === 'AJUSTE' ? 0 : 1}
                max={FIELD_LIMITS.saldoMax}
                value={quantidade}
                onChange={(e) => setQuantidade(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 px-3 py-2 flex flex-col justify-center">
              <span className="text-[11px] text-slate-500">Projeção de Saldo</span>
              <div className="mt-0.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-xs text-slate-500">{item.saldo}</span>
                <span className="text-xs text-slate-400">→</span>
                <span className="text-sm font-semibold text-slate-900">
                  {projectedBalance} {item.unidade}
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">
                Técnico / Colaborador Responsável *
              </label>
              {collaborators.length > 0 && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {collaborators.filter((c) => c.status === 'ATIVO').length} ativos
                </span>
              )}
            </div>
            {collaborators.length > 0 && (
              <select
                value={
                  collaborators.some((c) => c.nome === responsavel) ? responsavel : ''
                }
                onChange={(e) => {
                  if (e.target.value) setResponsavel(e.target.value);
                }}
                className="w-full px-3 py-2 mb-2 text-xs border border-slate-300 bg-slate-50 focus:border-sky-700 focus:outline-none"
              >
                <option value="">Selecionar colaborador cadastrado...</option>
                {collaborators.map((c) => (
                  <option key={c.id} value={c.nome}>
                    {c.nome} {c.matricula ? `(${c.matricula})` : ''} — {c.funcao}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.responsavelMax}
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
              placeholder="Ou digite o nome completo do colaborador / equipe"
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Observação / Motivo
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.motivoMax}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={
                tipo === 'DEVOLUCAO'
                  ? 'Ex: DEVOLUÇÃO POR DESLIGAMENTO'
                  : 'Ex: Entrega periódica de EPI em campo / Reposição'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Registrando...' : 'Confirmar Movimentação'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
