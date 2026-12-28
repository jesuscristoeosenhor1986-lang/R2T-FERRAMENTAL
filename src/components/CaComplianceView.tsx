import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
} from 'lucide-react';
import { CaStatus, EquipmentItem, SortDirection } from '../types/inventory';
import {
  getCaDaysDelta,
  getCaStatus,
  parseBrDate,
} from '../utils/inventoryHelpers';

interface CaComplianceViewProps {
  items: EquipmentItem[];
  onEditItem: (item: EquipmentItem) => void;
  onExportCa: () => void;
}

type CaSortField =
  | 'idCodigo'
  | 'descricao'
  | 'saldo'
  | 'ca'
  | 'validadeCa'
  | 'situacao';

export function CaComplianceView({
  items,
  onEditItem,
  onExportCa,
}: CaComplianceViewProps) {
  const [filter, setFilter] = useState<'attention' | CaStatus | 'all'>('attention');
  const [sortField, setSortField] = useState<CaSortField>('situacao');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const handleSort = (field: CaSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const renderSortHeader = (
    label: string,
    field: CaSortField,
    align: 'left' | 'right' = 'left'
  ) => {
    const isActive = sortField === field;
    return (
      <th
        scope="col"
        className={`px-3 py-2.5 border-r border-slate-200 select-none whitespace-nowrap ${
          align === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSort(field)}
          className={`inline-flex items-center gap-1.5 hover:text-slate-950 transition-colors cursor-pointer ${
            align === 'right' ? 'flex-row-reverse' : ''
          }`}
        >
          <span>{label}</span>
          {isActive ? (
            <ArrowDownUp className="w-3 h-3 text-sky-700 shrink-0" />
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-300 shrink-0" />
          )}
        </button>
      </th>
    );
  };

  const itemsWithCa = useMemo(() => {
    return items
      .map((item) => ({
        item,
        caStatus: getCaStatus(item.validadeCa),
        daysDelta: getCaDaysDelta(item.validadeCa),
      }))
      .filter((entry) => {
        if (filter === 'all') return true;
        if (filter === 'attention') {
          return entry.caStatus === 'expired' || entry.caStatus === 'expiring';
        }
        return entry.caStatus === filter;
      })
      .sort((a, b) => {
        const dir = sortDirection === 'asc' ? 1 : -1;
        if (sortField === 'idCodigo') {
          return a.item.idCodigo.localeCompare(b.item.idCodigo, 'pt-BR') * dir;
        }
        if (sortField === 'descricao') {
          return a.item.descricao.localeCompare(b.item.descricao, 'pt-BR') * dir;
        }
        if (sortField === 'saldo') {
          return (a.item.saldo - b.item.saldo) * dir;
        }
        if (sortField === 'ca') {
          const caA = Number(a.item.ca) || 0;
          const caB = Number(b.item.ca) || 0;
          if (caA !== caB) return (caA - caB) * dir;
          return a.item.ca.localeCompare(b.item.ca, 'pt-BR') * dir;
        }
        if (sortField === 'validadeCa') {
          const ta = parseBrDate(a.item.validadeCa)?.getTime() ?? Number.MAX_SAFE_INTEGER;
          const tb = parseBrDate(b.item.validadeCa)?.getTime() ?? Number.MAX_SAFE_INTEGER;
          return (ta - tb) * dir;
        }
        const da = a.daysDelta ?? 999999;
        const db = b.daysDelta ?? 999999;
        return (da - db) * dir;
      });
  }, [items, filter, sortField, sortDirection]);

  const counts = useMemo(() => {
    let expired = 0;
    let expiring = 0;
    let valid = 0;
    let none = 0;
    for (const item of items) {
      const s = getCaStatus(item.validadeCa);
      if (s === 'expired') expired++;
      else if (s === 'expiring') expiring++;
      else if (s === 'valid') valid++;
      else none++;
    }
    return { expired, expiring, valid, none };
  }, [items]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 p-3.5 space-y-3">
        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-slate-900">Conformidade de CAs (NR-06):</span>
          <span className="font-mono text-red-700 font-medium">
            {counts.expired} vencidos
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-amber-700 font-medium">
            {counts.expiring} a vencer (≤90d)
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-emerald-700 font-medium">
            {counts.valid} vigentes
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-500">
            {counts.none} sem CA aplicável
          </span>
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 overflow-x-auto shrink-0">
            {(
              [
                { id: 'attention', label: 'ATENÇÃO / VENCIDOS' },
                { id: 'expired', label: 'VENCIDOS' },
                { id: 'valid', label: 'VIGENTES' },
                { id: 'all', label: 'TODOS' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExportCa}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:ml-auto"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORTAR VALIDADE CA</span>
          </button>
        </div>
      </div>

      {itemsWithCa.length === 0 ? (
        <div className="bg-white border border-slate-200 p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Nenhum item nesta faixa de validade de CA
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            Altere o filtro acima para visualizar outros Certificados de Aprovação.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
                {renderSortHeader('ID_CODIGO', 'idCodigo', 'left')}
                {renderSortHeader('DESCRICAO', 'descricao', 'left')}
                {renderSortHeader('SALDO', 'saldo', 'right')}
                {renderSortHeader('CA', 'ca', 'right')}
                {renderSortHeader('VALIDADE CA', 'validadeCa', 'left')}
                {renderSortHeader('SITUAÇÃO', 'situacao', 'left')}
                <th className="px-3 py-2.5 text-right">AÇÃO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {itemsWithCa.map(({ item, caStatus, daysDelta }) => (
                <tr key={item.id} className="hover:bg-slate-50 h-10">
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                    {item.idCodigo}
                  </td>
                  <td className="px-3 py-2 text-slate-800 border-r border-slate-200 max-w-[360px] truncate">
                    {item.descricao}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {item.saldo} {item.unidade}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {item.ca || '—'}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-700 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {item.validadeCa || '—'}
                  </td>
                  <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                    {caStatus === 'expired' && (
                      <span className="inline-flex items-center gap-1 font-medium text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Vencido há {Math.abs(daysDelta ?? 0)} dias
                        </span>
                      </span>
                    )}
                    {caStatus === 'expiring' && (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Vence em {daysDelta} dias</span>
                      </span>
                    )}
                    {caStatus === 'valid' && (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Vigente ({daysDelta} dias)</span>
                      </span>
                    )}
                    {caStatus === 'none' && (
                      <span className="text-slate-400">Não aplicável / Sem CA</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Atualizar CA</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
