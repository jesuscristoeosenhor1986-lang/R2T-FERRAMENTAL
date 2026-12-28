import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  Collaborator,
  CollaboratorFormValues,
  CollaboratorStatus,
  FIELD_LIMITS,
} from '../types/inventory';

interface CollaboratorModalProps {
  isOpen: boolean;
  editingCollaborator: Collaborator | null;
  onClose: () => void;
  onSave: (values: CollaboratorFormValues, existingId?: string) => Promise<void>;
  onDelete?: (collaboratorId: string) => Promise<void>;
}

const EMPTY_FORM: CollaboratorFormValues = {
  nome: '',
  matricula: '',
  funcao: 'Técnico de Campo',
  equipe: 'Feira de Santana',
  telefone: '',
  status: 'ATIVO',
};

export function CollaboratorModal({
  isOpen,
  editingCollaborator,
  onClose,
  onSave,
  onDelete,
}: CollaboratorModalProps) {
  const [form, setForm] = useState<CollaboratorFormValues>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setConfirmDelete(false);
    if (editingCollaborator) {
      setForm({
        nome: editingCollaborator.nome,
        matricula: editingCollaborator.matricula,
        funcao: editingCollaborator.funcao,
        equipe: editingCollaborator.equipe,
        telefone: editingCollaborator.telefone,
        status: editingCollaborator.status,
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [isOpen, editingCollaborator]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.nome.trim().length < 2) {
      setError('Informe o nome completo do colaborador (mínimo 2 caracteres).');
      return;
    }
    if (!form.funcao.trim()) {
      setError('Informe a função ou cargo do colaborador.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSave(form, editingCollaborator?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar colaborador.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingCollaborator || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSubmitting(true);
    try {
      await onDelete(editingCollaborator.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir colaborador.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="collaborator-modal-title"
    >
      <div className="bg-white border border-slate-200 w-full max-w-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="collaborator-modal-title" className="text-base font-semibold text-slate-900">
              {editingCollaborator
                ? `Editar Colaborador · ${editingCollaborator.nome}`
                : 'Cadastrar Novo Colaborador'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registro de técnicos e colaboradores para retirada e devolução de EPIs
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nome Completo *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.nomeMax}
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex: JOÃO SILVA SANTOS"
              className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Matrícula / ID
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.matriculaMax}
                value={form.matricula}
                onChange={(e) =>
                  setForm({ ...form, matricula: e.target.value.toUpperCase() })
                }
                placeholder="Ex: R2T-0142"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as CollaboratorStatus })
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 bg-white focus:border-sky-700 focus:outline-none"
              >
                <option value="ATIVO">Ativo</option>
                <option value="AFASTADO">Afastado</option>
                <option value="DESLIGADO">Desligado</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Função / Cargo *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.funcaoMax}
                value={form.funcao}
                onChange={(e) => setForm({ ...form, funcao: e.target.value })}
                placeholder="Ex: Técnico de Telecomunicações"
                className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Equipe / Base
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.equipeMax}
                value={form.equipe}
                onChange={(e) => setForm({ ...form, equipe: e.target.value })}
                placeholder="Ex: Equipe Fibra FSA"
                className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Telefone / WhatsApp
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.telefoneMax}
              value={form.telefone}
              onChange={(e) => setForm({ ...form, telefone: e.target.value })}
              placeholder="(75) 99999-0000"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <div>
              {editingCollaborator && onDelete && (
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
                  <span>{confirmDelete ? 'Confirmar exclusão' : 'Excluir'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Salvando...'
                  : editingCollaborator
                    ? 'Salvar alterações'
                    : 'Cadastrar Colaborador'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
