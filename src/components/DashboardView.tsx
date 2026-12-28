import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Boxes,
  CalendarClock,
  CheckCircle2,
  Clock,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import {
  ActiveTab,
  Collaborator,
  EquipmentItem,
  InventoryCategory,
  StockMovement,
} from '../types/inventory';
import {
  CATEGORY_LABELS,
  formatTimestamp,
  getCaDaysDelta,
  getCaStatus,
} from '../utils/inventoryHelpers';
import {
  InventoryIndicatorsSummary,
  InventoryPolicyConfig,
  ReorderStatus,
} from '../utils/inventoryMetrics';

interface DashboardViewProps {
  items: EquipmentItem[];
  movements: StockMovement[];
  collaborators: Collaborator[];
  kpis: {
    totalSkus: number;
    totalUnits: number;
    zeroStock: number;
    lowStock: number;
    expiredCa: number;
    expiringCa: number;
  };
  policy: InventoryPolicyConfig;
  onChangePolicy: React.Dispatch<React.SetStateAction<InventoryPolicyConfig>>;
  indicators: InventoryIndicatorsSummary;
  categoryCounts: Record<InventoryCategory, number>;
  onNavigateTab: (tab: ActiveTab) => void;
  onFilterStock: (filter: 'ALL' | 'ZERO' | 'LOW') => void;
  onFilterCategory: (category: InventoryCategory) => void;
  onEditItem: (item: EquipmentItem) => void;
}

export function DashboardView({
  items,
  movements,
  collaborators,
  kpis,
  policy,
  onChangePolicy: setPolicy,
  indicators,
  categoryCounts,
  onNavigateTab,
  onFilterStock,
  onFilterCategory,
  onEditItem,
}: DashboardViewProps) {
  const [reorderFilter, setReorderFilter] = useState<'ALL' | 'CRITICAL' | ReorderStatus>('CRITICAL');

  const filteredReplenishment = useMemo(() => {
    if (reorderFilter === 'ALL') return indicators.itemMetrics;
    if (reorderFilter === 'CRITICAL') {
      return indicators.itemMetrics.filter((m) => m.status !== 'OK');
    }
    return indicators.itemMetrics.filter((m) => m.status === reorderFilter);
  }, [indicators.itemMetrics, reorderFilter]);

  const criticalStockItems = useMemo(
    () =>
      items
        .filter((it) => it.saldo <= policy.baselineMinStock)
        .sort((a, b) => a.saldo - b.saldo)
        .slice(0, 8),
    [items, policy.baselineMinStock]
  );

  const attentionCaItems = useMemo(
    () =>
      items
        .map((item) => ({
          item,
          status: getCaStatus(item.validadeCa),
          delta: getCaDaysDelta(item.validadeCa),
        }))
        .filter((entry) => entry.status === 'expired' || entry.status === 'expiring')
        .sort((a, b) => (a.delta ?? 99999) - (b.delta ?? 99999))
        .slice(0, 8),
    [items]
  );

  const recentMovements = useMemo(() => movements.slice(0, 6), [movements]);

  const activeCollaborators = useMemo(
    () => collaborators.filter((c) => c.status === 'ATIVO').length,
    [collaborators]
  );

  const categoryEntries = (Object.keys(CATEGORY_LABELS) as InventoryCategory[]).filter(
    (cat) => cat !== 'TODOS'
  );

  const formatPtNum = (val: number, decimals = 1) =>
    val.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-base font-bold text-slate-950">
            Dashboard do Almoxarifado
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Indicadores de controle de estoque, validade de CA (NR-06), colaboradores e reposição · R2T-AMOX.FSA
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('planilha')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Abrir Planilha Completa</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4-Column Operational Summary Strip */}
      <section
        aria-label="Resumo operacional do almoxarifado"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        <button
          type="button"
          onClick={() => onFilterStock('ALL')}
          className="text-left bg-white border border-slate-200 p-4 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Catálogo da Planilha</span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
              {kpis.totalSkus}
            </span>
            <span className="text-xs text-slate-500">códigos</span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="text-sm font-semibold font-mono tabular-nums text-slate-700">
              {kpis.totalUnits}
            </span>
            <span className="text-xs text-slate-500">unid.</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onFilterStock('ZERO')}
          className="text-left bg-white border border-slate-200 p-4 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Estoque Zerado / Baixo</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                kpis.zeroStock > 0 ? 'text-red-700' : 'text-slate-950'
              }`}
            >
              {kpis.zeroStock}
            </span>
            <span className="text-xs text-slate-500">zerados</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-sm font-semibold font-mono tabular-nums text-amber-700">
              {kpis.lowStock}
            </span>
            <span className="text-xs text-slate-500">baixos (≤{policy.baselineMinStock})</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('validade-ca')}
          className="text-left bg-white border border-slate-200 p-4 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Validade de CA (NR-06)</span>
            <ShieldCheck className="w-4 h-4 text-sky-700" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                kpis.expiredCa > 0 ? 'text-red-700' : 'text-slate-950'
              }`}
            >
              {kpis.expiredCa}
            </span>
            <span className="text-xs text-slate-500">vencidos</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-sm font-semibold font-mono tabular-nums text-amber-700">
              {kpis.expiringCa}
            </span>
            <span className="text-xs text-slate-500">a vencer</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('movimentacoes')}
          className="text-left bg-white border border-slate-200 p-4 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Movimentações</span>
            <ArrowRightLeft className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
              {movements.length}
            </span>
            <span className="text-xs text-slate-500">registros</span>
          </div>
        </button>
      </section>

      {/* 7 Classic Inventory Control KPIs Section */}
      <section aria-label="Indicadores de controle de estoque" className="space-y-3">
        <div className="bg-white border border-slate-200 px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">
              Indicadores Essenciais de Controle de Estoque
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Cálculo automático com base nos itens e movimentações reais. Ajuste os parâmetros de planejamento ao lado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Período</span>
              <select
                value={policy.periodDays}
                onChange={(e) =>
                  setPolicy((prev) => ({ ...prev, periodDays: Number(e.target.value) }))
                }
                className="px-2 py-1 text-xs font-mono border border-slate-300 bg-white text-slate-900 focus:border-sky-700 focus:outline-none"
              >
                <option value={7}>7 dias</option>
                <option value={30}>30 dias</option>
                <option value={60}>60 dias</option>
                <option value={90}>90 dias</option>
                <option value={365}>365 dias</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Reposição (d)</span>
              <input
                type="number"
                min={1}
                max={180}
                value={policy.leadTimeDays}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    leadTimeDays: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                  }))
                }
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 bg-white text-slate-900 focus:border-sky-700 focus:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Segurança (d)</span>
              <input
                type="number"
                min={0}
                max={90}
                value={policy.safetyDays}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    safetyDays: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
                  }))
                }
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 bg-white text-slate-900 focus:border-sky-700 focus:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Piso mín.</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={policy.baselineMinStock}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    baselineMinStock: Math.max(0, Math.min(1000, Number(e.target.value) || 0)),
                  }))
                }
                className="w-16 px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 bg-white text-slate-900 focus:border-sky-700 focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* 1. Giro de Estoque */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Giro de Estoque</span>
                <RefreshCw className="w-4 h-4 text-sky-700" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                  {formatPtNum(indicators.giroEstoque, 2)}x
                </span>
                <span className="text-[11px] text-slate-500">
                  em {policy.periodDays}d
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              {indicators.totalSaidasPeriodo > 0
                ? `${indicators.totalSaidasPeriodo} unid. saídas ÷ ${indicators.totalUnits} unid. em saldo`
                : 'Registre saídas em Movimentações para calcular o giro real.'}
            </p>
          </div>

          {/* 2. Cobertura de Estoque */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Cobertura de Estoque</span>
                <CalendarClock className="w-4 h-4 text-sky-700" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                  {indicators.coberturaMediaDias !== null
                    ? `${Math.round(indicators.coberturaMediaDias)}`
                    : '—'}
                </span>
                <span className="text-xs text-slate-500">
                  {indicators.coberturaMediaDias !== null ? 'dias' : 'sem saídas'}
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              {indicators.consumoMedioDiarioTotal > 0
                ? `Consumo médio: ${formatPtNum(indicators.consumoMedioDiarioTotal, 2)} unid./dia`
                : 'Saldo atual ÷ consumo médio diário no período.'}
            </p>
          </div>

          {/* 3. Taxa de Ruptura */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Taxa de Ruptura</span>
                <ShieldAlert
                  className={`w-4 h-4 ${
                    indicators.taxaRupturaPct > 5
                      ? 'text-red-700'
                      : indicators.taxaRupturaPct > 0
                        ? 'text-amber-600'
                        : 'text-emerald-700'
                  }`}
                />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    indicators.taxaRupturaPct > 5
                      ? 'text-red-700'
                      : indicators.taxaRupturaPct > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {formatPtNum(indicators.taxaRupturaPct, 1)}%
                </span>
                <span className="text-[11px] text-slate-500">
                  {indicators.zeroStockCount}/{indicators.totalSkus} itens zerados
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              {indicators.taxaRupturaPct > 5
                ? 'Acima da meta (5%). Priorize reposição imediata.'
                : indicators.taxaRupturaPct > 0
                  ? 'Atenção: há itens sem saldo para atendimento.'
                  : 'Todos os códigos possuem saldo disponível.'}
            </p>
          </div>

          {/* 4. Acuracidade */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Acuracidade</span>
                <CheckCircle2
                  className={`w-4 h-4 ${
                    indicators.acuracidadePct >= 98
                      ? 'text-emerald-700'
                      : indicators.acuracidadePct >= 92
                        ? 'text-amber-600'
                        : 'text-red-700'
                  }`}
                />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    indicators.acuracidadePct >= 98
                      ? 'text-emerald-700'
                      : indicators.acuracidadePct >= 92
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {formatPtNum(indicators.acuracidadePct, 1)}%
                </span>
                <span className="text-[11px] text-slate-500">
                  {indicators.itensComDivergencia} diverg.
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              {indicators.totalAjustesPeriodo > 0
                ? `${indicators.totalAjustesPeriodo} ajuste(s) de inventário em ${policy.periodDays}d.`
                : 'Sem ajustes/divergências registrados no período.'}
            </p>
          </div>

          {/* 5. Tempo de Reposição (Lead Time) */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tempo de Reposição</span>
                <Clock className="w-4 h-4 text-slate-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                  {indicators.tempoReposicaoDias}
                </span>
                <span className="text-xs text-slate-500">dias (lead time)</span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              {indicators.tempoReposicaoObservadoDias !== null
                ? `Média observada em entradas: ${formatPtNum(indicators.tempoReposicaoObservadoDias, 1)}d`
                : 'Parâmetro configurável para cálculo do ponto de pedido.'}
            </p>
          </div>

          {/* 6. Estoque de Segurança */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Estoque de Segurança</span>
                <PackageCheck className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                  {indicators.estoqueSegurancaTotal}
                </span>
                <span className="text-xs text-slate-500">unid.</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span
                  className={`text-sm font-semibold font-mono tabular-nums ${
                    indicators.itensAbaixoSeguranca > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {indicators.itensAbaixoSeguranca} abaixo
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
              Reserva de proteção ({policy.safetyDays}d de consumo ou piso mín. de {policy.baselineMinStock} unid.).
            </p>
          </div>

          {/* 7. Ponto de Pedido */}
          <div className="bg-white border border-slate-200 p-4 flex flex-col justify-between sm:col-span-2">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Ponto de Pedido (PP)</span>
                <Target className="w-4 h-4 text-sky-700" />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
                  {indicators.itensAbaixoPontoPedido}
                </span>
                <span className="text-xs text-slate-600">
                  item(ns) no ponto de reposição ou em ruptura
                </span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">|</span>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  PP acumulado: {indicators.pontoPedidoTotal} unid.
                </span>
              </div>
            </div>
            <p className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
              <Activity className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>
                Fórmula: (Consumo Médio Diário × {policy.leadTimeDays}d) + Estoque de Segurança. Sem saídas no período, aplica-se o piso mínimo ({policy.baselineMinStock} unid.).
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Replenishment Table (Safety Stock & Reorder Point) */}
      <section className="bg-white border border-slate-200 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">
              Análise de Reposição — Estoque de Segurança & Ponto de Pedido
            </h2>
            <p className="text-[11px] text-slate-500">
              Clique em qualquer linha para abrir e ajustar o equipamento na planilha
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 overflow-x-auto">
            {(
              [
                { id: 'CRITICAL', label: `ATENÇÃO (${indicators.itensAbaixoPontoPedido})` },
                { id: 'RUPTURA', label: `RUPTURA (${indicators.zeroStockCount})` },
                { id: 'REPOR', label: 'ABAIXO SEG.' },
                { id: 'ALL', label: `TODOS (${indicators.totalSkus})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setReorderFilter(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  reorderFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredReplenishment.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 text-center">
            Nenhum item nesta faixa de reposição.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-80 spreadsheet-scroll">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left">CÓDIGO</th>
                  <th className="px-3 py-2 text-left">DESCRIÇÃO</th>
                  <th className="px-3 py-2 text-right">SALDO</th>
                  <th className="px-3 py-2 text-right">SAÍDAS ({policy.periodDays}D)</th>
                  <th className="px-3 py-2 text-right">EST. SEG.</th>
                  <th className="px-3 py-2 text-right">PONTO PEDIDO</th>
                  <th className="px-3 py-2 text-right">COBERTURA</th>
                  <th className="px-3 py-2 text-right">SUG. COMPRA</th>
                  <th className="px-3 py-2 text-left">SITUAÇÃO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReplenishment.map((m) => (
                  <tr
                    key={m.item.id}
                    onClick={() => onEditItem(m.item)}
                    className={`hover:bg-slate-50 cursor-pointer ${
                      m.status === 'RUPTURA'
                        ? 'bg-red-50/40'
                        : m.status === 'REPOR'
                          ? 'bg-amber-50/40'
                          : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {m.item.idCodigo}
                    </td>
                    <td className="px-3 py-2 text-slate-700 truncate max-w-[260px]">
                      {m.item.descricao}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {m.item.saldo} {m.item.unidade}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {m.saidasPeriodo}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {m.estoqueSeguranca}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {m.pontoPedido}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {m.coberturaDias !== null ? `${Math.round(m.coberturaDias)}d` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-sky-800 whitespace-nowrap">
                      {m.sugestaoCompra > 0 ? `+${m.sugestaoCompra}` : '—'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px] font-semibold">
                      {m.status === 'RUPTURA' ? (
                        <span className="text-red-700">RUPTURA</span>
                      ) : m.status === 'REPOR' ? (
                        <span className="text-amber-700">ABAIXO SEG.</span>
                      ) : m.status === 'ATENCAO' ? (
                        <span className="text-sky-700">PONTO PED.</span>
                      ) : (
                        <span className="text-emerald-700">OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Secondary Row: Stock Alerts & CA Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Estoque Crítico (Zerado / Baixo)
              </h2>
              <p className="text-[11px] text-slate-500">
                Itens com saldo igual a zero ou até {policy.baselineMinStock} unidades
              </p>
            </div>
            <button
              type="button"
              onClick={() => onFilterStock('LOW')}
              className="text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer whitespace-nowrap"
            >
              Ver na planilha
            </button>
          </div>
          {criticalStockItems.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Nenhum item com estoque zerado ou baixo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2 text-left">CÓDIGO</th>
                    <th className="px-3 py-2 text-left">DESCRIÇÃO</th>
                    <th className="px-3 py-2 text-right">SALDO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {criticalStockItems.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => onEditItem(item)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {item.idCodigo}
                      </td>
                      <td className="px-3 py-2 text-slate-700 truncate max-w-[260px]">
                        {item.descricao}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          item.saldo <= 0 ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {item.saldo} {item.unidade}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Atenção de Validade CA
              </h2>
              <p className="text-[11px] text-slate-500">
                Certificados vencidos ou a vencer nos próximos 90 dias
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('validade-ca')}
              className="text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer whitespace-nowrap"
            >
              Abrir Controle de CA
            </button>
          </div>
          {attentionCaItems.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Todos os CAs com data registrada estão vigentes.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2 text-left">CÓDIGO</th>
                    <th className="px-3 py-2 text-left">EQUIPAMENTO</th>
                    <th className="px-3 py-2 text-right">VALIDADE</th>
                    <th className="px-3 py-2 text-right">PRAZO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attentionCaItems.map(({ item, status, delta }) => (
                    <tr
                      key={item.id}
                      onClick={() => onEditItem(item)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {item.idCodigo}
                      </td>
                      <td className="px-3 py-2 text-slate-700 truncate max-w-[200px]">
                        {item.descricao}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 whitespace-nowrap">
                        {item.validadeCa}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          status === 'expired' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {delta !== null
                          ? delta < 0
                            ? `-${Math.abs(delta)}d`
                            : `${delta}d`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Third Row: Categories Distribution + Collaborators & Recent Movements */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Distribuição por Grupo
            </h2>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {items.length} itens
            </span>
          </div>
          <div className="space-y-2.5">
            {categoryEntries.map((cat) => {
              const count = categoryCounts[cat] || 0;
              const pct = items.length > 0 ? Math.round((count / items.length) * 100) : 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onFilterCategory(cat)}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-700 group-hover:text-slate-950 truncate pr-2">
                      {CATEGORY_LABELS[cat]}
                    </span>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100">
                    <div
                      className="h-full bg-sky-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-2 bg-white border border-slate-200 flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Movimentações Recentes
              </h2>
              <p className="text-[11px] text-slate-500">
                Últimas entradas, saídas, devoluções e ajustes registrados
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('colaboradores')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-slate-500" />
              <span className="font-mono tabular-nums">
                {activeCollaborators}/{collaborators.length} colaboradores ativos
              </span>
            </button>
          </div>
          {recentMovements.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">
              Nenhuma movimentação registrada ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2 text-left">DATA</th>
                    <th className="px-3 py-2 text-left">TIPO</th>
                    <th className="px-3 py-2 text-left">CÓDIGO</th>
                    <th className="px-3 py-2 text-right">QTD</th>
                    <th className="px-3 py-2 text-left">RESPONSÁVEL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentMovements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {formatTimestamp(mov.createdAt)}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                        {mov.tipo}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {mov.idCodigo}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                        {mov.quantidade}
                      </td>
                      <td className="px-3 py-2 text-slate-700 truncate max-w-[200px]">
                        {mov.responsavel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
