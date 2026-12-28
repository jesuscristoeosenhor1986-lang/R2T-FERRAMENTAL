import React, { useEffect, useState } from 'react';
import { ScanText, Sparkles, Trash2, X } from 'lucide-react';
import { EquipmentFormValues, EquipmentItem, FIELD_LIMITS } from '../types/inventory';
import { buildQrUrl, validateEquipmentForm } from '../utils/inventoryHelpers';
import { ProductOcrModal } from './ProductOcrModal';

interface EquipmentModalProps {
  isOpen: boolean;
  editingItem: EquipmentItem | null;
  items?: EquipmentItem[];
  initialPrefill?: Partial<EquipmentFormValues> | null;
  onClose: () => void;
  onSave: (values: EquipmentFormValues, existingId?: string) => Promise<void>;
  onDelete?: (itemId: string) => Promise<void>;
  onToast?: (msg: string) => void;
}

const EMPTY_FORM: EquipmentFormValues = {
  idEquipamento: '',
  idCodigo: '',
  descricao: '',
  unidade: 'PÇ',
  saldo: 0,
  ca: '',
  validadeCa: '',
  patrimonio: 'R2T-AMOX.FSA',
  fornecedor: 'R2T-AMOX.FSA',
  imagem: '',
  observacao: '',
};

export function EquipmentModal({
  isOpen,
  editingItem,
  items = [],
  initialPrefill = null,
  onClose,
  onSave,
  onDelete,
  onToast,
}: EquipmentModalProps) {
  const [form, setForm] = useState<EquipmentFormValues>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [ocrApplied, setOcrApplied] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setOcrOpen(false);
      setOcrApplied(false);
      return;
    }
    setError(null);
    setConfirmDelete(false);
    setOcrOpen(false);
    if (editingItem) {
      setForm({
        idEquipamento: editingItem.idEquipamento,
        idCodigo: editingItem.idCodigo,
        descricao: editingItem.descricao,
        unidade: editingItem.unidade,
        saldo: editingItem.saldo,
        ca: editingItem.ca,
        validadeCa: editingItem.validadeCa,
        patrimonio: editingItem.patrimonio,
        fornecedor: editingItem.fornecedor,
        imagem: editingItem.imagem,
        observacao: editingItem.observacao,
      });
      setOcrApplied(false);
    } else if (initialPrefill && Object.keys(initialPrefill).length > 0) {
      setForm({
        ...EMPTY_FORM,
        ...initialPrefill,
      });
      setOcrApplied(true);
    } else {
      setForm(EMPTY_FORM);
      setOcrApplied(false);
    }
  }, [isOpen, editingItem, initialPrefill]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateEquipmentForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...form,
        imagem: form.imagem.trim() || buildQrUrl(form.idCodigo),
      };
      await onSave(payload, editingItem?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar equipamento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingItem || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await onDelete(editingItem.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="equipment-modal-title"
    >
      <div className="bg-white border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="equipment-modal-title" className="text-base font-semibold text-slate-900 truncate">
              {editingItem
                ? `Editar Equipamento · ${editingItem.idCodigo}`
                : 'Novo Equipamento na Planilha'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Campos estruturados conforme o padrão R2T-AMOX.FSA
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOcrOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Ler rótulo ou embalagem com OCR para preencher automaticamente"
            >
              <ScanText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">LER RÓTULO (OCR)</span>
              <span className="sm:hidden">OCR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Fechar janela"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {ocrApplied && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Dados preenchidos automaticamente via OCR. Revise as informações antes de salvar.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ID_EQUIPAMENTO
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.idEquipamentoMax}
                value={form.idEquipamento}
                onChange={(e) => setForm({ ...form, idEquipamento: e.target.value })}
                placeholder="Opcional"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ID_CODIGO *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.idCodigoMax}
                value={form.idCodigo}
                onChange={(e) =>
                  setForm({ ...form, idCodigo: e.target.value.toUpperCase() })
                }
                placeholder="Ex: EPI108"
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  UNIDADE *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.unidadeMax}
                  value={form.unidade}
                  onChange={(e) =>
                    setForm({ ...form, unidade: e.target.value.toUpperCase() })
                  }
                  placeholder="PÇ, PR, UN"
                  className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  SALDO *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={FIELD_LIMITS.saldoMax}
                  value={form.saldo}
                  onChange={(e) =>
                    setForm({ ...form, saldo: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              DESCRICAO *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.descricaoMax}
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value.toUpperCase() })}
              placeholder="DESCRIÇÃO COMPLETA DO EQUIPAMENTO OU EPI"
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                CA (Certificado)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.caMax}
                value={form.ca}
                onChange={(e) => setForm({ ...form, ca: e.target.value })}
                placeholder="Ex: 38760"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                VALIDADE CA
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.validadeCaMax}
                value={form.validadeCa}
                onChange={(e) => setForm({ ...form, validadeCa: e.target.value })}
                placeholder="DD/MM/AAAA"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                PATRIMONIO
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.patrimonioMax}
                value={form.patrimonio}
                onChange={(e) => setForm({ ...form, patrimonio: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                FORNECEDOR
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.fornecedorMax}
                value={form.fornecedor}
                onChange={(e) => setForm({ ...form, fornecedor: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              IMAGEM (URL QR Code / Referência)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.imagemMax}
              value={form.imagem}
              onChange={(e) => setForm({ ...form, imagem: e.target.value })}
              placeholder="Gerado automaticamente pelo ID_CODIGO se vazio"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              OBSERVACAO
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.observacaoMax}
              value={form.observacao}
              onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              placeholder="Ex: DEVOLUÇÃO POR DESLIGAMENTO, restrições de unidade, etc."
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <div>
              {editingItem && onDelete && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDelete()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                    confirmDelete
                      ? 'bg-red-700 text-white border-red-700 hover:bg-red-800'
                      : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {confirmDelete ? 'Confirmar exclusão definitiva' : 'Excluir item'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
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
                {submitting ? 'Salvando...' : editingItem ? 'Salvar alterações' : 'Cadastrar item'}
              </button>
            </div>
          </div>
        </form>
      </div>

      <ProductOcrModal
        isOpen={ocrOpen}
        items={items}
        applyToCurrentForm
        onClose={() => setOcrOpen(false)}
        onApplyPrefill={(prefill) => {
          setForm((prev) => ({
            ...prev,
            ...prefill,
          }));
          setOcrApplied(true);
          onToast?.('Campos do formulário preenchidos automaticamente via OCR.');
        }}
        onToast={onToast}
      />
    </div>
  );
}
