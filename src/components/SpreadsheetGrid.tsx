import React, { useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUpDown,
  ArrowRightLeft,
  Minus,
  Pencil,
  Plus,
  QrCode,
  AlertTriangle,
  Check,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  EquipmentItem,
  FIELD_LIMITS,
  SortDirection,
  SortField,
} from '../types/inventory';
import {
  CATEGORY_LABELS,
  getCaDaysDelta,
  getCaStatus,
  getItemCategory,
  getStockStatus,
} from '../utils/inventoryHelpers';
import {
  InventoryIndicatorsSummary,
  InventoryPolicyConfig,
  ItemReplenishmentMetric,
} from '../utils/inventoryMetrics';
import { QrCodeGraphic } from './QrCodeGraphic';

interface SpreadsheetGridProps {
  items: EquipmentItem[];
  loading: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onQuickSaveCell: (
    item: EquipmentItem,
    patch: { saldo?: number; observacao?: string }
  ) => Promise<void>;
  onEditItem: (item: EquipmentItem) => void;
  onOpenMovement: (item: EquipmentItem) => void;
  onOpenQr: (item: EquipmentItem) => void;
  onResetFilters?: () => void;
  onSeedBase?: () => void;
  hasActiveFilters: boolean;
  isFullscreen?: boolean;
  indicators?: InventoryIndicatorsSummary;
  policy?: InventoryPolicyConfig;
}

interface EditingCellState {
  itemId: string;
  field: 'saldo' | 'observacao';
  value: string;
}

export function SpreadsheetGrid({
  items,
  loading,
  sortField,
  sortDirection,
  onSort,
  onQuickSaveCell,
  onEditItem,
  onOpenMovement,
  onOpenQr,
  onResetFilters,
  onSeedBase,
  hasActiveFilters,
  isFullscreen = false,
  indicators,
  policy,
}: SpreadsheetGridProps) {
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<EditingCellState | null>(null);
  const committingRef = useRef(false);

  const metricsByItemId = new Map<string, ItemReplenishmentMetric>();
  if (indicators) {
    for (const m of indicators.itemMetrics) {
      metricsByItemId.set(m.item.id, m);
    }
  }

  const formatPtNum = (val: number, decimals = 1) =>
    val.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  const selectedItem = items.find((i) => i.id === selectedRowId) || items[0] || null;

  const commitInlineEdit = async (item: EquipmentItem) => {
    if (committingRef.current || !editingCell || editingCell.itemId !== item.id) return;
    committingRef.current = true;
    const current = editingCell;
    setEditingCell(null);

    try {
      if (current.field === 'saldo') {
        const raw = Number(current.value.replace(',', '.'));
        const parsed = Math.max(
          0,
          Math.min(FIELD_LIMITS.saldoMax, Math.round(Number.isFinite(raw) ? raw : 0))
        );
        if (parsed !== item.saldo) {
          await onQuickSaveCell(item, { saldo: parsed });
        }
      } else if (current.field === 'observacao') {
        const trimmed = current.value.trim();
        if (trimmed !== item.observacao) {
          await onQuickSaveCell(item, { observacao: trimmed });
        }
      }
    } finally {
      committingRef.current = false;
    }
  };

  const renderSortHeader = (
    label: string,
    field: SortField,
    align: 'left' | 'right' | 'center' = 'left',
    extraClass = ''
  ) => {
    const isActive = sortField === field;
    return (
      <th
        scope="col"
        className={`border-b border-r border-slate-300 bg-slate-100 px-2.5 py-2 text-[11px] font-semibold text-slate-800 select-none whitespace-nowrap ${
          align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
        } ${extraClass}`}
      >
        <button
          type="button"
          onClick={() => onSort(field)}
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

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 overflow-hidden">
        <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-500">Carregando planilha de equipamentos...</span>
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="h-10 px-3 flex items-center gap-4 animate-pulse">
              <div className="w-8 h-3 bg-slate-200" />
              <div className="w-20 h-3 bg-slate-200" />
              <div className="flex-1 h-3 bg-slate-100" />
              <div className="w-12 h-3 bg-slate-200" />
              <div className="w-16 h-3 bg-slate-200" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 p-10 text-center">
        <h3 className="text-base font-semibold text-slate-900">
          {hasActiveFilters
            ? 'Nenhum equipamento corresponde aos filtros atuais'
            : 'Planilha vazia neste almoxarifado'}
        </h3>
        <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
          {hasActiveFilters
            ? 'Ajuste o termo de busca, categoria ou filtro de estoque para visualizar os itens.'
            : 'Importe a planilha base R2T Ferramental Feira de Santana (79 itens) ou cadastre um novo equipamento.'}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2 text-sm font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
          {!hasActiveFilters && onSeedBase && (
            <button
              type="button"
              onClick={onSeedBase}
              className="px-4 py-2 text-sm font-medium bg-sky-700 text-white hover:bg-sky-800 transition-colors cursor-pointer"
            >
              Carregar Planilha Base R2T (79 itens)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bg-white flex flex-col ${
        isFullscreen ? 'flex-1 min-h-0 border-0' : 'border border-slate-300'
      }`}
    >
      {/* Compact 7 Inventory Indicators Strip */}
      {!isFullscreen && indicators && (
        <div className="px-3 py-2 border-b border-slate-200 bg-white grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2 text-[11px]">
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Giro ({policy?.periodDays ?? 30}d)</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums">
              {formatPtNum(indicators.giroEstoque, 2)}x
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Cobertura</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums">
              {indicators.coberturaMediaDias !== null
                ? `${Math.round(indicators.coberturaMediaDias)}d`
                : '—'}
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Taxa de Ruptura</div>
            <div
              className={`font-mono font-bold tabular-nums ${
                indicators.taxaRupturaPct > 5
                  ? 'text-red-700'
                  : indicators.taxaRupturaPct > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {formatPtNum(indicators.taxaRupturaPct, 1)}% ({indicators.zeroStockCount})
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Acuracidade</div>
            <div
              className={`font-mono font-bold tabular-nums ${
                indicators.acuracidadePct >= 98
                  ? 'text-emerald-700'
                  : indicators.acuracidadePct >= 92
                    ? 'text-amber-700'
                    : 'text-red-700'
              }`}
            >
              {formatPtNum(indicators.acuracidadePct, 1)}%
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Tempo Reposição</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums">
              {indicators.tempoReposicaoDias}d
              {indicators.tempoReposicaoObservadoDias !== null && (
                <span className="font-normal text-slate-500">
                  {' '}
                  (obs. {formatPtNum(indicators.tempoReposicaoObservadoDias, 1)}d)
                </span>
              )}
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] text-slate-500">Est. Segurança</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums">
              {indicators.estoqueSegurancaTotal} un.{' '}
              <span
                className={
                  indicators.itensAbaixoSeguranca > 0 ? 'text-red-700' : 'text-emerald-700'
                }
              >
                ({indicators.itensAbaixoSeguranca}↓)
              </span>
            </div>
          </div>
          <div className="px-2.5 py-1.5 border border-slate-200 bg-slate-50/70 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-slate-500">Ponto de Pedido</div>
            <div
              className={`font-mono font-bold tabular-nums ${
                indicators.itensAbaixoPontoPedido > 0 ? 'text-sky-800' : 'text-emerald-700'
              }`}
            >
              {indicators.itensAbaixoPontoPedido} itens p/ repor
            </div>
          </div>
        </div>
      )}

      {/* Spreadsheet Active Row Complete Details Strip */}
      {!isFullscreen && (
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 space-y-1.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="font-mono text-[11px] font-semibold text-slate-900 bg-white border border-slate-300 px-2 py-0.5 shrink-0">
              {selectedItem ? selectedItem.idCodigo : '—'}
            </span>
            <span className="text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 shrink-0">
              {selectedItem
                ? CATEGORY_LABELS[getItemCategory(selectedItem.idCodigo, selectedItem.descricao)]
                : '—'}
            </span>
            <span className="text-slate-400 select-none shrink-0">fx</span>
            <span className="text-slate-800 font-medium break-words">
              {selectedItem ? selectedItem.descricao : 'Selecione uma linha para visualizar todos os detalhes'}
            </span>
          </div>
          <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
            <span>Clique em SALDO (- / + ou valor) ou OBSERVACAO para editar</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{items.length} linhas × 15 colunas</span>
          </div>
        </div>
        {selectedItem && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-0.5 border-t border-slate-200/80">
            <span>
              <strong className="text-slate-700">ID Equip.:</strong>{' '}
              <span className="font-mono">{selectedItem.idEquipamento || '—'}</span>
            </span>
            <span>
              <strong className="text-slate-700">Saldo:</strong>{' '}
              <span className="font-mono font-semibold text-slate-900">
                {selectedItem.saldo} {selectedItem.unidade}
              </span>
            </span>
            <span>
              <strong className="text-slate-700">CA:</strong>{' '}
              <span className="font-mono">{selectedItem.ca || '—'}</span>
            </span>
            <span>
              <strong className="text-slate-700">Validade CA:</strong>{' '}
              <span className="font-mono">
                {selectedItem.validadeCa || '—'}
                {(() => {
                  const d = getCaDaysDelta(selectedItem.validadeCa);
                  if (d === null) return '';
                  return d < 0 ? ` (vencido há ${Math.abs(d)}d)` : ` (${d}d restantes)`;
                })()}
              </span>
            </span>
            <span>
              <strong className="text-slate-700">Patrimônio:</strong>{' '}
              <span className="font-mono">{selectedItem.patrimonio || '—'}</span>
            </span>
            <span>
              <strong className="text-slate-700">Fornecedor:</strong>{' '}
              <span className="font-mono">{selectedItem.fornecedor || '—'}</span>
            </span>
            {(() => {
              const m = metricsByItemId.get(selectedItem.id);
              if (!m) return null;
              return (
                <>
                  <span>
                    <strong className="text-slate-700">Giro:</strong>{' '}
                    <span className="font-mono">{formatPtNum(m.giroItem, 2)}x</span>
                  </span>
                  <span>
                    <strong className="text-slate-700">Cobertura:</strong>{' '}
                    <span className="font-mono">
                      {m.coberturaDias !== null ? `${Math.round(m.coberturaDias)}d` : '—'}
                    </span>
                  </span>
                  <span>
                    <strong className="text-slate-700">Est. Seg.:</strong>{' '}
                    <span className="font-mono">{m.estoqueSeguranca}</span>
                  </span>
                  <span>
                    <strong className="text-slate-700">Ponto Pedido:</strong>{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {m.pontoPedido}
                      {m.sugestaoCompra > 0 ? ` (sug. +${m.sugestaoCompra})` : ''}
                    </span>
                  </span>
                </>
              );
            })()}
            {selectedItem.observacao && (
              <span>
                <strong className="text-slate-700">Obs.:</strong>{' '}
                <span>{selectedItem.observacao}</span>
              </span>
            )}
          </div>
        )}
      </div>
      )}

      {/* Main 11-column Spreadsheet Viewport */}
      <div
        className={`overflow-auto spreadsheet-scroll ${
          isFullscreen ? 'flex-1 min-h-0' : 'max-h-[calc(100vh-225px)] min-h-[420px]'
        }`}
      >
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-20 shadow-[0_1px_0_0_#cbd5e1]">
            {/* Excel-style Column Letter Bar (A..K) — solid bg so rows don't bleed through */}
            <tr className="bg-slate-200 text-[10px] font-mono text-slate-600 select-none">
              <th className="sticky left-0 z-30 border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium w-10">
                LIN
              </th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">A</th>
              <th className="sticky left-10 z-30 border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium shadow-[1px_0_0_0_#cbd5e1]">
                B
              </th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">C</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">D</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">E</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">F</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">G</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">H</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">I</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">J</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">K</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">L</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">M</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">N</th>
              <th className="border-b border-r border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">O</th>
              <th className="border-b border-slate-300 bg-slate-200 px-2 py-1 text-center font-medium">—</th>
            </tr>

            {/* Row 1: Spreadsheet Column Headers */}
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-30 border-b border-r border-slate-300 bg-slate-100 px-2 py-2 text-[11px] font-mono text-slate-600 text-center w-10"
              >
                <button
                  type="button"
                  onClick={() => onSort('rowNumber')}
                  title="Ordenar conforme planilha original"
                  className={`hover:text-slate-950 cursor-pointer ${
                    sortField === 'rowNumber' ? 'text-sky-700 font-bold' : ''
                  }`}
                >
                  1
                </button>
              </th>
              {renderSortHeader('ID_EQUIPAMENTO', 'idEquipamento', 'left', 'min-w-[116px]')}
              {renderSortHeader(
                'ID_CODIGO',
                'idCodigo',
                'left',
                'sticky left-10 z-30 min-w-[104px] shadow-[1px_0_0_0_#cbd5e1]'
              )}
              {renderSortHeader('DESCRICAO', 'descricao', 'left', 'min-w-[280px]')}
              {renderSortHeader('UNIDADE', 'unidade', 'center', 'w-[74px]')}
              {renderSortHeader('SALDO', 'saldo', 'right', 'min-w-[168px]')}
              {renderSortHeader('CA', 'ca', 'right', 'min-w-[82px]')}
              {renderSortHeader('VALIDADE CA', 'validadeCa', 'left', 'min-w-[172px]')}
              {renderSortHeader('PATRIMONIO', 'patrimonio', 'left', 'min-w-[116px]')}
              {renderSortHeader('FORNECEDOR', 'fornecedor', 'left', 'min-w-[116px]')}
              <th
                scope="col"
                className="border-b border-r border-slate-300 bg-slate-100 px-2.5 py-2 text-[11px] font-semibold text-slate-800 text-center whitespace-nowrap w-[72px]"
              >
                IMAGEM
              </th>
              <th
                scope="col"
                className="border-b border-r border-slate-300 bg-slate-100 px-2.5 py-2 text-[11px] font-semibold text-slate-800 text-left whitespace-nowrap min-w-[230px]"
              >
                OBSERVACAO
              </th>
              {renderSortHeader('GIRO', 'giro', 'right', 'min-w-[78px]')}
              {renderSortHeader('COBERTURA', 'cobertura', 'right', 'min-w-[94px]')}
              {renderSortHeader('EST. SEG.', 'estoqueSeguranca', 'right', 'min-w-[84px]')}
              {renderSortHeader('PONTO PEDIDO', 'pontoPedido', 'right', 'min-w-[132px]')}
              <th
                scope="col"
                className="border-b border-slate-300 bg-slate-100 px-2.5 py-2 text-[11px] font-semibold text-slate-800 text-right whitespace-nowrap min-w-[126px]"
              >
                AÇÕES
              </th>
            </tr>
          </thead>

          <tbody>
            {items.map((item, idx) => {
              const stockStatus = getStockStatus(item.saldo);
              const caStatus = getCaStatus(item.validadeCa);
              const isSelected = selectedRowId === item.id;
              const isEditingSaldo =
                editingCell?.itemId === item.id && editingCell.field === 'saldo';
              const isEditingObs =
                editingCell?.itemId === item.id && editingCell.field === 'observacao';

              const rowBg = isSelected
                ? 'bg-sky-50/70'
                : idx % 2 === 0
                  ? 'bg-white'
                  : 'bg-slate-50/50';

              return (
                <tr
                  key={item.id}
                  onClick={() => setSelectedRowId(item.id)}
                  onDoubleClick={() => onEditItem(item)}
                  className={`${rowBg} hover:bg-sky-50/40 transition-colors h-10`}
                >
                  {/* Row Number */}
                  <td
                    className={`sticky left-0 z-10 border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] text-slate-400 tabular-nums ${
                      isSelected ? 'bg-sky-100/80 text-sky-900 font-semibold' : 'bg-slate-50'
                    }`}
                  >
                    {idx + 2}
                  </td>

                  {/* A: ID_EQUIPAMENTO */}
                  <td className="border-b border-r border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {item.idEquipamento || '—'}
                  </td>

                  {/* B: ID_CODIGO (sticky) */}
                  <td
                    className={`sticky left-10 z-10 border-b border-r border-slate-200 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap shadow-[1px_0_0_0_#e2e8f0] ${
                      isSelected ? 'bg-sky-50' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                    }`}
                  >
                    {item.idCodigo}
                  </td>

                  {/* C: DESCRICAO + Categoria */}
                  <td
                    className="border-b border-r border-slate-200 px-2.5 py-1.5 text-slate-900 min-w-[280px] max-w-[380px]"
                    title={item.descricao}
                  >
                    <div className="font-medium leading-snug whitespace-normal break-words">
                      {item.descricao}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {CATEGORY_LABELS[getItemCategory(item.idCodigo, item.descricao)]}
                    </div>
                  </td>

                  {/* D: UNIDADE */}
                  <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {item.unidade}
                  </td>

                  {/* E: SALDO (aprimorado: ajuste rápido -/+, edição direta, unidade e status) */}
                  <td
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRowId(item.id);
                      if (!isEditingSaldo) {
                        setEditingCell({
                          itemId: item.id,
                          field: 'saldo',
                          value: String(item.saldo),
                        });
                      }
                    }}
                    className={`border-b border-r border-slate-200 px-2.5 py-1.5 text-right whitespace-nowrap cursor-text ${
                      stockStatus !== 'ok' ? 'bg-red-50/75' : ''
                    }`}
                    title="Clique para editar o saldo ou use - / +"
                  >
                    {isEditingSaldo ? (
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          autoFocus
                          value={editingCell.value}
                          onChange={(e) =>
                            setEditingCell({ ...editingCell, value: e.target.value })
                          }
                          onBlur={() => void commitInlineEdit(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitInlineEdit(item);
                            if (e.key === 'Escape') setEditingCell(null);
                          }}
                          className="w-16 px-1.5 py-0.5 text-right font-mono text-xs font-semibold bg-white border border-sky-600 focus:outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            void commitInlineEdit(item);
                          }}
                          className="p-0.5 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          aria-label="Salvar saldo"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-end gap-0.5">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={item.saldo <= 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              void onQuickSaveCell(item, { saldo: Math.max(0, item.saldo - 1) });
                            }}
                            className="w-5 h-5 inline-flex items-center justify-center border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            title="Diminuir 1 unidade"
                            aria-label={`Diminuir saldo de ${item.idCodigo}`}
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span
                            className={`min-w-[2.25rem] text-right font-mono text-xs font-bold tabular-nums ${
                              stockStatus !== 'ok' ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            {item.saldo}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onQuickSaveCell(item, { saldo: item.saldo + 1 });
                            }}
                            className="w-5 h-5 inline-flex items-center justify-center border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Adicionar 1 unidade"
                            aria-label={`Aumentar saldo de ${item.idCodigo}`}
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="text-[10px] font-semibold leading-none tracking-tight">
                          {stockStatus !== 'ok' ? (
                            <span className="text-red-700">REPOR ESTOQUE</span>
                          ) : (
                            <span className="text-emerald-700">ESTOQUE BOM</span>
                          )}
                        </div>
                      </div>
                    )}
                  </td>

                  {/* F: CA */}
                  <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                    {item.ca || '—'}
                  </td>

                  {/* G: VALIDADE CA (aprimorado: data + situação + dias exatos) */}
                  <td
                    className={`border-b border-r border-slate-200 px-2.5 py-1.5 whitespace-nowrap ${
                      caStatus === 'expired'
                        ? 'bg-red-50/75 text-red-700'
                        : caStatus === 'expiring'
                          ? 'bg-amber-50/75 text-amber-800'
                          : caStatus === 'valid'
                            ? 'bg-emerald-50/35 text-slate-800'
                            : 'text-slate-500'
                    }`}
                  >
                    {item.validadeCa ? (
                      (() => {
                        const caDelta = getCaDaysDelta(item.validadeCa);
                        return (
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-semibold tabular-nums">
                                {item.validadeCa}
                              </span>
                              {caStatus === 'expired' ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                              ) : caStatus === 'valid' ? (
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              ) : null}
                            </div>
                            <div className="text-[10px] font-medium leading-none">
                              {caStatus === 'expired' ? (
                                <span className="text-red-700 font-semibold">
                                  Vencido há {Math.abs(caDelta ?? 0)}d
                                </span>
                              ) : caStatus === 'expiring' ? (
                                <span className="text-amber-800 font-semibold">
                                  A vencer · {caDelta ?? 0}d
                                </span>
                              ) : (
                                <span className="text-emerald-700">
                                  Vigente · {caDelta ?? 0}d
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()
                    ) : item.ca ? (
                      <span className="text-[10px] text-slate-500">CA sem data</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>

                  {/* H: PATRIMONIO */}
                  <td className="border-b border-r border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {item.patrimonio || '—'}
                  </td>

                  {/* I: FORNECEDOR */}
                  <td className="border-b border-r border-slate-200 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {item.fornecedor || '—'}
                  </td>

                  {/* J: IMAGEM (Local QR Thumbnail) */}
                  <td className="border-b border-r border-slate-200 px-2 py-1 text-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenQr(item);
                      }}
                      className="inline-flex items-center justify-center hover:opacity-80 transition-opacity cursor-pointer"
                      title={`Visualizar etiqueta QR de ${item.idCodigo}`}
                    >
                      <QrCodeGraphic value={item.idCodigo} size={28} />
                    </button>
                  </td>

                  {/* K: OBSERVACAO (texto completo com quebra limpa e edição inline) */}
                  <td
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRowId(item.id);
                      if (!isEditingObs) {
                        setEditingCell({
                          itemId: item.id,
                          field: 'observacao',
                          value: item.observacao,
                        });
                      }
                    }}
                    className="border-b border-r border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-600 min-w-[230px] max-w-[300px] cursor-text"
                    title={item.observacao || 'Clique para adicionar observação'}
                  >
                    {isEditingObs ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          maxLength={500}
                          autoFocus
                          value={editingCell.value}
                          onChange={(e) =>
                            setEditingCell({ ...editingCell, value: e.target.value })
                          }
                          onBlur={() => void commitInlineEdit(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitInlineEdit(item);
                            if (e.key === 'Escape') setEditingCell(null);
                          }}
                          className="w-full px-1.5 py-0.5 text-[11px] bg-white border border-sky-600 focus:outline-none text-slate-900"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setEditingCell(null);
                          }}
                          className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                          aria-label="Cancelar"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="whitespace-normal break-words leading-snug">
                        {item.observacao ? (
                          <span className="text-slate-700">{item.observacao}</span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </div>
                    )}
                  </td>

                  {/* L..O: Indicadores por item */}
                  {(() => {
                    const m = metricsByItemId.get(item.id);
                    return (
                      <>
                        {/* L: GIRO */}
                        <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                          {m ? `${formatPtNum(m.giroItem, 2)}x` : '—'}
                        </td>
                        {/* M: COBERTURA */}
                        <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                          {m && m.coberturaDias !== null ? `${Math.round(m.coberturaDias)}d` : '—'}
                        </td>
                        {/* N: EST. SEGURANÇA */}
                        <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-right font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                          {m ? m.estoqueSeguranca : '—'}
                        </td>
                        {/* O: PONTO DE PEDIDO */}
                        <td
                          className={`border-b border-r border-slate-200 px-2.5 py-1.5 text-right whitespace-nowrap ${
                            m && m.status !== 'OK' ? 'bg-red-50/70' : ''
                          }`}
                        >
                          {m ? (
                            <div className="flex flex-col items-end gap-0.5">
                              <span className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums">
                                {m.pontoPedido}
                                {m.sugestaoCompra > 0 && (
                                  <span className="text-sky-800 font-bold">
                                    {' '}
                                    (+{m.sugestaoCompra})
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] font-semibold leading-none tracking-tight">
                                {m.status !== 'OK' ? (
                                  <span className="text-red-700">REPOR ESTOQUE</span>
                                ) : (
                                  <span className="text-emerald-700">ESTOQUE BOM</span>
                                )}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </>
                    );
                  })()}

                  {/* Row Actions */}
                  <td className="border-b border-slate-200 px-2 py-1 text-right whitespace-nowrap">
                    <div
                      className="inline-flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenMovement(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 transition-colors cursor-pointer"
                        title="Registrar entrada, saída ou devolução"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>Mov.</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditItem(item)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                        title="Editar linha completa"
                        aria-label={`Editar ${item.idCodigo}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenQr(item)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                        title="Etiqueta QR"
                        aria-label={`Etiqueta QR ${item.idCodigo}`}
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
