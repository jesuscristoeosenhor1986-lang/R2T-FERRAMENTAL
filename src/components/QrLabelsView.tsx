import React, { useMemo, useState } from 'react';
import { Printer, ScanBarcode, Search, X } from 'lucide-react';
import { EquipmentItem } from '../types/inventory';
import { getCaStatus } from '../utils/inventoryHelpers';
import { QrCodeGraphic } from './QrCodeGraphic';
import { DEFAULT_LABEL_CENTER, R2Logo } from './R2Logo';

interface QrLabelsViewProps {
  items: EquipmentItem[];
  onOpenQrModal: (item: EquipmentItem) => void;
  onPrintBatch: (items: EquipmentItem[]) => void;
  onOpenScanner: () => void;
}

export function QrLabelsView({
  items,
  onOpenQrModal,
  onPrintBatch,
  onOpenScanner,
}: QrLabelsViewProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toUpperCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.idCodigo.toUpperCase().includes(q) ||
        it.descricao.toUpperCase().includes(q) ||
        it.ca.toUpperCase().includes(q)
    );
  }, [items, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar etiqueta por ID_CODIGO, DESCRICAO ou CA..."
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

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap mr-1">
            {filtered.length} etiquetas
          </span>
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            <span>LER QR / BARRA</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => onPrintBatch(filtered)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>IMPRIMIR FOLHA DE ETIQUETAS</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const caStatus = getCaStatus(item.validadeCa || '');
          const caColorClass =
            caStatus === 'expired'
              ? 'text-red-700'
              : caStatus === 'expiring'
                ? 'text-amber-700'
                : 'text-black';

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenQrModal(item)}
              className="text-left bg-white border-2 border-black hover:shadow-md transition-shadow cursor-pointer block w-full overflow-hidden"
            >
              <table className="w-full border-collapse table-fixed">
                <tbody>
                  <tr>
                    <td className="w-[28%] border-b border-r border-black px-1.5 py-1 bg-white align-middle">
                      <R2Logo className="w-full max-w-[96px] h-auto mx-auto block" />
                    </td>
                    <td
                      colSpan={3}
                      className="border-b border-black px-2 py-1 text-center align-middle"
                    >
                      <span className="text-sm font-bold tracking-wide uppercase text-black">
                        FERRAMENTAL
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={4}
                      className="border-b border-black px-2 py-0.5 text-center align-middle"
                    >
                      <span className="text-[10px] font-bold tracking-wide uppercase text-black">
                        DESCRIÇÃO
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={4}
                      className="border-b border-black px-2 py-2.5 text-center align-middle h-12"
                    >
                      <span className="text-[11px] font-bold uppercase text-black leading-tight line-clamp-2">
                        {item.descricao}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <th className="w-[23%] border-b border-r border-black px-1 py-0.5 text-center text-[9px] font-bold uppercase text-black">
                      CODIGO
                    </th>
                    <th className="w-[18%] border-b border-r border-black px-1 py-0.5 text-center text-[9px] font-bold uppercase text-black">
                      CENTRO
                    </th>
                    <th className="w-[33%] border-b border-r border-black px-1 py-0.5 text-center text-[8.5px] font-bold uppercase text-black leading-tight">
                      CA / VALIDADE CA
                    </th>
                    <th className="w-[26%] border-b border-black px-1 py-0.5 text-center text-[9px] font-bold uppercase text-black">
                      QR CODE
                    </th>
                  </tr>
                  <tr>
                    <td className="border-r border-black px-1 py-2 text-center align-middle">
                      <span className="font-mono text-[11px] font-bold text-black uppercase">
                        {item.idCodigo}
                      </span>
                    </td>
                    <td className="border-r border-black px-1 py-2 text-center align-middle">
                      <span className="font-mono text-[11px] font-bold text-black uppercase">
                        {DEFAULT_LABEL_CENTER}
                      </span>
                    </td>
                    <td className="border-r border-black px-1 py-1.5 text-center align-middle">
                      {item.ca || item.validadeCa ? (
                        <div className="space-y-0.5 leading-tight">
                          <div className="font-mono text-[9.5px] font-bold text-black">
                            {item.ca ? `CA: ${item.ca}` : 'CA: —'}
                          </div>
                          <div className={`font-mono text-[9px] font-bold ${caColorClass}`}>
                            {item.validadeCa ? item.validadeCa : 'VAL: —'}
                          </div>
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          —
                        </span>
                      )}
                    </td>
                    <td className="px-1 py-1.5 text-center align-middle">
                      <div className="flex items-center justify-center">
                        <QrCodeGraphic value={item.idCodigo} size={52} />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </button>
          );
        })}
      </div>
    </div>
  );
}
