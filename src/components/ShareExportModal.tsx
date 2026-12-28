import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Mail, MessageCircle, X } from 'lucide-react';
import { EquipmentItem } from '../types/inventory';
import { buildDetailedExportRows } from '../utils/documentExport';
import { ItemReplenishmentMetric } from '../utils/inventoryMetrics';

export type ShareChannel = 'email' | 'whatsapp';
export type ShareDocumentFormat = 'pdf-completo' | 'docx-completo' | 'xlsx-completo';

interface ShareExportModalProps {
  isOpen: boolean;
  initialChannel: ShareChannel;
  allItems: EquipmentItem[];
  metricsByItemId?: Map<string, ItemReplenishmentMetric>;
  onClose: () => void;
  onDownloadDocument: (format: ShareDocumentFormat) => void;
  onToast?: (msg: string) => void;
}

function buildSpreadsheetText(
  allItems: EquipmentItem[],
  markdownBold: boolean,
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): string {
  const b = (s: string) => (markdownBold ? `*${s}*` : s);
  const dateStr = new Date().toLocaleDateString('pt-BR');
  const detailedRows = buildDetailedExportRows(allItems, metricsByItemId);

  const header = [
    b(`R2T FERRAMENTAL — PLANILHA COMPLETA DETALHADA (${detailedRows.length} itens · ${dateStr})`),
    'ITEM | ID_EQUIPAMENTO | ID_CODIGO | DESCRICAO | CATEGORIA | SALDO (STATUS) | GIRO | COB. | EST.SEG | PP | CA | VALIDADE CA (SITUACAO/PRAZO) | PATRIMONIO | FORNECEDOR | IMAGEM | OBSERVACAO',
    '',
  ];

  const rows = detailedRows.map((r) => {
    const caInfo =
      r.situacaoCa === 'N/A'
        ? 'N/A'
        : r.prazoCaDias !== '—'
          ? `${r.situacaoCa} / ${r.prazoCaDias}`
          : r.situacaoCa;
    return `${r.itemNum}. ${b(r.idCodigo)} — ${r.descricao} | Equip: ${r.idEquipamento} | Cat: ${r.categoria} | Saldo: ${r.saldo} ${r.unidade} (${r.statusEstoque}) | Giro: ${r.giro} | Cob: ${r.coberturaDias} | EstSeg: ${r.estoqueSeguranca} | PP: ${r.pontoPedido} | CA: ${r.ca} | Val. CA: ${r.validadeCa} (${caInfo}) | Patr: ${r.patrimonio} | Forn: ${r.fornecedor} | Img: ${r.imagem} | Obs: ${r.observacao}`;
  });

  return [...header, ...rows].join('\n');
}

export function ShareExportModal({
  isOpen,
  initialChannel,
  allItems,
  metricsByItemId,
  onClose,
  onDownloadDocument,
  onToast,
}: ShareExportModalProps) {
  const [channel, setChannel] = useState<ShareChannel>(initialChannel);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setChannel(initialChannel);
    setCopied(false);
  }, [isOpen, initialChannel]);

  useEffect(() => {
    if (!isOpen) return;
    const dateStr = new Date().toLocaleDateString('pt-BR');
    setEmailSubject(
      `R2T Ferramental (R2T-AMOX.FSA) — Planilha Completa (${allItems.length} itens · ${dateStr})`
    );
    setMessageBody(buildSpreadsheetText(allItems, channel === 'whatsapp', metricsByItemId));
  }, [isOpen, channel, allItems, metricsByItemId]);

  const truncateAtLineBoundary = (text: string, maxChars: number): string => {
    if (text.length <= maxChars) return text;
    const slice = text.slice(0, maxChars);
    const lastNewline = slice.lastIndexOf('\n');
    const cleanSlice = lastNewline > maxChars * 0.4 ? slice.slice(0, lastNewline) : slice;
    return `${cleanSlice}\n\n[Planilha completa: clique em "Copiar texto" ou anexe o arquivo .pdf / .docx / .xlsx]`;
  };

  const mailtoHref = useMemo(() => {
    const to = encodeURIComponent(recipientEmail.trim());
    const subject = encodeURIComponent(emailSubject);
    const safeBody = truncateAtLineBoundary(messageBody, 1600);
    const body = encodeURIComponent(safeBody);
    return `mailto:${to}?subject=${subject}&body=${body}`;
  }, [recipientEmail, emailSubject, messageBody]);

  const whatsappHref = useMemo(() => {
    const digits = whatsappPhone.replace(/\D/g, '');
    const normalizedPhone =
      digits.length > 0 && !digits.startsWith('55') && digits.length <= 11
        ? `55${digits}`
        : digits;
    const safeText = truncateAtLineBoundary(messageBody, 1800);
    const encodedText = encodeURIComponent(safeText);
    return normalizedPhone
      ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`;
  }, [whatsappPhone, messageBody]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageBody);
      setCopied(true);
      onToast?.('Planilha copiada para a área de transferência.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.('Não foi possível copiar automaticamente. Selecione o texto abaixo.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="bg-white border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="share-modal-title" className="text-base font-semibold text-slate-900">
              {channel === 'email' ? 'Exportar por E-mail' : 'Exportar por WhatsApp'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Envie somente a planilha completa ({allItems.length} linhas com todos os detalhes) ou baixe em PDF, DOCX ou Excel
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

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Channel Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setChannel('email')}
              className={`inline-flex items-center justify-center gap-2 py-2 text-xs font-medium transition-colors cursor-pointer ${
                channel === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Exportar por E-mail</span>
            </button>
            <button
              type="button"
              onClick={() => setChannel('whatsapp')}
              className={`inline-flex items-center justify-center gap-2 py-2 text-xs font-medium transition-colors cursor-pointer ${
                channel === 'whatsapp'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Exportar por WhatsApp</span>
            </button>
          </div>

          {channel === 'email' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-mail de Destino (opcional)
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="gestor@r2t.com.br"
                  className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assunto
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Número WhatsApp (opcional — deixe vazio para escolher o contato no WhatsApp)
              </label>
              <input
                type="tel"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                placeholder="Ex: (75) 99999-0000"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">
                Planilha Completa ({allItems.length} itens)
              </label>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copiado' : 'Copiar texto'}</span>
              </button>
            </div>
            <textarea
              rows={9}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 focus:border-sky-700 focus:outline-none"
            />
            {messageBody.length > 1600 && (
              <p className="mt-1 text-[11px] text-slate-500">
                Planilha extensa ({messageBody.length} caracteres): para enviar todos os {allItems.length} itens sem limite de link do navegador, use <strong>Copiar texto</strong> ou baixe o arquivo (.pdf, .docx ou .xlsx) abaixo para anexar.
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDownloadDocument('pdf-completo')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>PDF (.pdf)</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadDocument('docx-completo')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Word (.docx)</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadDocument('xlsx-completo')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Excel (.xlsx)</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Fechar
            </button>

            {channel === 'email' ? (
              <a
                href={mailtoHref}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Abrir no E-mail</span>
              </a>
            ) : (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-700 text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Enviar no WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
