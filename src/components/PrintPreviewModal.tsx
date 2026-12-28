import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { downloadPrintableHtml, printViaIframe } from '../utils/printHelper';

interface PrintPreviewModalProps {
  isOpen: boolean;
  title: string;
  htmlContent: string;
  filename: string;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export function PrintPreviewModal({
  isOpen,
  title,
  htmlContent,
  filename,
  onClose,
  onToast,
}: PrintPreviewModalProps) {
  if (!isOpen) return null;

  const handleDirectPrint = () => {
    const ok = printViaIframe(htmlContent);
    if (ok && onToast) {
      onToast('Comando de impressão enviado ao navegador.');
    }
  };

  const handleDownloadPrintable = () => {
    downloadPrintableHtml(htmlContent, filename);
    if (onToast) {
      onToast('Arquivo pronto para impressão baixado (.html).');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-preview-title"
    >
      <div className="bg-white border border-slate-300 w-full max-w-5xl h-[88vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="print-preview-title" className="text-sm font-semibold text-slate-900 truncate">
              Pré-visualização de Impressão · {title}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Caso o navegador bloqueie o diálogo de impressão na janela incorporada, baixe o arquivo HTML pronto para imprimir.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPrintable}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar p/ Imprimir (.html)</span>
            </button>
            <button
              type="button"
              onClick={handleDirectPrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Agora</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Fechar pré-visualização"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-200 p-4 overflow-hidden">
          <iframe
            title="Pré-visualização do documento"
            srcDoc={htmlContent}
            className="w-full h-full bg-white border border-slate-300 shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
