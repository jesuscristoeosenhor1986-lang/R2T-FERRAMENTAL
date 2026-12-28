import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { EquipmentItem } from '../types/inventory';
import { getCaStatus } from '../utils/inventoryHelpers';
import { downloadQrLabelPng } from '../utils/printHelper';
import { QrCodeGraphic } from './QrCodeGraphic';
import { DEFAULT_LABEL_CENTER, R2Logo } from './R2Logo';

interface QrLabelModalProps {
  item: EquipmentItem | null;
  onClose: () => void;
  onPrintItem: (item: EquipmentItem) => void;
}

export function QrLabelModal({ item, onClose, onPrintItem }: QrLabelModalProps) {
  if (!item) return null;

  const caStatus = getCaStatus(item.validadeCa || '');
  const caColorClass =
    caStatus === 'expired'
      ? 'text-red-700'
      : caStatus === 'expiring'
        ? 'text-amber-700'
        : 'text-slate-950';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="bg-white border border-slate-300 w-full max-w-xl shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2
            id="qr-modal-title"
            className="text-sm font-bold text-slate-900 uppercase tracking-wide"
          >
            Etiqueta de Identificação QR
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          {/* Official R2 Grid Label */}
          <div className="border-2 border-black bg-white text-black select-none">
            <table className="w-full border-collapse table-fixed">
              <tbody>
                {/* Row 1: Logo + FERRAMENTAL */}
                <tr>
                  <td className="w-[28%] border-b-2 border-r-2 border-black px-2 py-1.5 bg-white align-middle">
                    <R2Logo className="w-full max-w-[130px] h-auto mx-auto block" />
                  </td>
                  <td
                    colSpan={3}
                    className="border-b-2 border-black px-3 py-2 text-center align-middle"
                  >
                    <span className="text-xl sm:text-2xl font-bold tracking-wide uppercase">
                      FERRAMENTAL
                    </span>
                  </td>
                </tr>

                {/* Row 2: DESCRIÇÃO header */}
                <tr>
                  <td
                    colSpan={4}
                    className="border-b-2 border-black px-3 py-1.5 text-center align-middle"
                  >
                    <span className="text-sm sm:text-base font-bold tracking-wide uppercase">
                      DESCRIÇÃO
                    </span>
                  </td>
                </tr>

                {/* Row 3: Item Description */}
                <tr>
                  <td
                    colSpan={4}
                    className="border-b-2 border-black px-3 py-4 text-center align-middle"
                  >
                    <span className="text-sm sm:text-base font-bold uppercase leading-snug break-words">
                      {item.descricao}
                    </span>
                  </td>
                </tr>

                {/* Row 4: Column headers */}
                <tr>
                  <th className="w-[23%] border-b-2 border-r-2 border-black px-2 py-1.5 text-center text-xs font-bold uppercase">
                    CODIGO
                  </th>
                  <th className="w-[18%] border-b-2 border-r-2 border-black px-2 py-1.5 text-center text-xs font-bold uppercase">
                    CENTRO
                  </th>
                  <th className="w-[33%] border-b-2 border-r-2 border-black px-2 py-1.5 text-center text-[11px] font-bold uppercase leading-tight">
                    CA / VALIDADE CA
                  </th>
                  <th className="w-[26%] border-b-2 border-black px-2 py-1.5 text-center text-xs font-bold uppercase">
                    QR CODE
                  </th>
                </tr>

                {/* Row 5: Values */}
                <tr>
                  <td className="border-r-2 border-black px-2 py-3 text-center align-middle">
                    <span className="font-mono text-sm sm:text-base font-bold uppercase">
                      {item.idCodigo}
                    </span>
                  </td>
                  <td className="border-r-2 border-black px-2 py-3 text-center align-middle">
                    <span className="font-mono text-sm sm:text-base font-bold uppercase">
                      {DEFAULT_LABEL_CENTER}
                    </span>
                  </td>
                  <td className="border-r-2 border-black px-2 py-2.5 text-center align-middle">
                    {item.ca || item.validadeCa ? (
                      <div className="space-y-0.5 leading-tight">
                        <div className="font-mono text-xs font-bold">
                          {item.ca ? `CA: ${item.ca}` : 'CA: —'}
                        </div>
                        <div className={`font-mono text-[11px] font-bold ${caColorClass}`}>
                          {item.validadeCa ? item.validadeCa : 'VAL: —'}
                        </div>
                      </div>
                    ) : (
                      <span className="font-mono text-sm font-bold text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-center align-middle">
                    <div className="flex items-center justify-center">
                      <QrCodeGraphic value={item.idCodigo} size={76} />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="text-[11px] font-mono text-slate-500 break-all bg-slate-50 border border-slate-200 px-2.5 py-1.5">
            Código QR: {item.idCodigo} · Centro: {DEFAULT_LABEL_CENTER}
            {item.ca ? ` · CA: ${item.ca}` : ''}
            {item.validadeCa ? ` · Validade CA: ${item.validadeCa}` : ''}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void downloadQrLabelPng(item)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer uppercase"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar PNG</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer uppercase"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => onPrintItem(item)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer uppercase"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Etiqueta</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
