import { EquipmentItem, StockMovement } from '../types/inventory';

export interface InventoryPolicyConfig {
  periodDays: number;
  leadTimeDays: number;
  safetyDays: number;
  baselineMinStock: number;
}

export const DEFAULT_POLICY_CONFIG: InventoryPolicyConfig = {
  periodDays: 30,
  leadTimeDays: 15,
  safetyDays: 7,
  baselineMinStock: 3,
};

export const POLICY_STORAGE_KEY = 'r2t_inventory_policy_v1';

export function loadPolicyConfig(): InventoryPolicyConfig {
  try {
    const raw = window.localStorage.getItem(POLICY_STORAGE_KEY);
    if (!raw) return DEFAULT_POLICY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<InventoryPolicyConfig>;
    return {
      periodDays: Number(parsed.periodDays) || DEFAULT_POLICY_CONFIG.periodDays,
      leadTimeDays: Number(parsed.leadTimeDays) || DEFAULT_POLICY_CONFIG.leadTimeDays,
      safetyDays:
        typeof parsed.safetyDays === 'number' && Number.isFinite(parsed.safetyDays)
          ? parsed.safetyDays
          : DEFAULT_POLICY_CONFIG.safetyDays,
      baselineMinStock:
        typeof parsed.baselineMinStock === 'number' && Number.isFinite(parsed.baselineMinStock)
          ? parsed.baselineMinStock
          : DEFAULT_POLICY_CONFIG.baselineMinStock,
    };
  } catch {
    return DEFAULT_POLICY_CONFIG;
  }
}

export type ReorderStatus = 'RUPTURA' | 'REPOR' | 'ATENCAO' | 'OK';

export interface ItemReplenishmentMetric {
  item: EquipmentItem;
  saidasPeriodo: number;
  consumoMedioDiario: number;
  giroItem: number;
  estoqueSeguranca: number;
  pontoPedido: number;
  coberturaDias: number | null;
  sugestaoCompra: number;
  status: ReorderStatus;
  usaHistoricoReal: boolean;
}

export interface InventoryIndicatorsSummary {
  totalSkus: number;
  totalUnits: number;
  zeroStockCount: number;
  lowStockCount: number;
  taxaRupturaPct: number;
  totalSaidasPeriodo: number;
  consumoMedioDiarioTotal: number;
  giroEstoque: number;
  coberturaMediaDias: number | null;
  acuracidadePct: number;
  itensComDivergencia: number;
  totalAjustesPeriodo: number;
  tempoReposicaoDias: number;
  tempoReposicaoObservadoDias: number | null;
  estoqueSegurancaTotal: number;
  itensAbaixoSeguranca: number;
  itensAbaixoPontoPedido: number;
  pontoPedidoTotal: number;
  itemMetrics: ItemReplenishmentMetric[];
}

function toTimestampMs(ts: unknown): number | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return null;
}

export function computeInventoryIndicators(
  items: EquipmentItem[],
  movements: StockMovement[],
  policy: InventoryPolicyConfig,
  nowMs: number = Date.now()
): InventoryIndicatorsSummary {
  const periodDays = Math.max(1, Math.min(365, Math.round(policy.periodDays) || 30));
  const leadTimeDays = Math.max(1, Math.min(180, Math.round(policy.leadTimeDays) || 15));
  const safetyDays = Math.max(0, Math.min(90, Math.round(policy.safetyDays) || 7));
  const baselineMinStock = Math.max(0, Math.min(1000, Math.round(policy.baselineMinStock) || 3));

  const cutoffMs = nowMs - periodDays * 24 * 60 * 60 * 1000;

  const recentMovements = movements.filter((m) => {
    const ms = toTimestampMs(m.createdAt);
    return ms === null ? true : ms >= cutoffMs;
  });

  const saidasByItemId = new Map<string, number>();
  const saidasByCodigo = new Map<string, number>();
  const divergedItems = new Set<string>();
  let totalSaidasPeriodo = 0;
  let totalAjustesPeriodo = 0;

  // Estimate observed lead time from timestamp gaps between SAIDA -> ENTRADA on the same item
  const lastExitByItem = new Map<string, number>();
  const leadTimeSamples: number[] = [];

  const chronological = [...movements]
    .map((m) => ({ m, ms: toTimestampMs(m.createdAt) ?? 0 }))
    .sort((a, b) => a.ms - b.ms);

  for (const { m, ms } of chronological) {
    if (ms <= 0) continue;
    const key = m.itemId || m.idCodigo;
    if (m.tipo === 'SAIDA') {
      if (!lastExitByItem.has(key)) lastExitByItem.set(key, ms);
    } else if (m.tipo === 'ENTRADA') {
      const exitMs = lastExitByItem.get(key);
      if (exitMs !== undefined && ms > exitMs) {
        const diffDays = (ms - exitMs) / (1000 * 60 * 60 * 24);
        if (diffDays >= 0.05 && diffDays <= 180) {
          leadTimeSamples.push(diffDays);
        }
        lastExitByItem.delete(key);
      }
    }
  }

  for (const m of recentMovements) {
    const qty = Math.max(0, Number(m.quantidade) || 0);
    if (m.tipo === 'SAIDA') {
      totalSaidasPeriodo += qty;
      if (m.itemId) {
        saidasByItemId.set(m.itemId, (saidasByItemId.get(m.itemId) ?? 0) + qty);
      }
      if (m.idCodigo) {
        saidasByCodigo.set(m.idCodigo, (saidasByCodigo.get(m.idCodigo) ?? 0) + qty);
      }
    } else if (m.tipo === 'AJUSTE') {
      totalAjustesPeriodo += 1;
      if (m.saldoAnterior !== m.saldoPosterior) {
        divergedItems.add(m.itemId || m.idCodigo);
      }
    }
  }

  const totalSkus = items.length;
  let totalUnits = 0;
  let zeroStockCount = 0;
  let lowStockCount = 0;
  let estoqueSegurancaTotal = 0;
  let pontoPedidoTotal = 0;
  let itensAbaixoSeguranca = 0;
  let itensAbaixoPontoPedido = 0;

  const itemMetrics: ItemReplenishmentMetric[] = items.map((item) => {
    const saldo = Math.max(0, Number(item.saldo) || 0);
    totalUnits += saldo;
    if (saldo === 0) zeroStockCount += 1;
    else if (saldo <= baselineMinStock) lowStockCount += 1;

    const saidasItem =
      saidasByItemId.get(item.id) ?? saidasByCodigo.get(item.idCodigo) ?? 0;
    const usaHistoricoReal = saidasItem > 0;
    const consumoMedioDiario = saidasItem / periodDays;

    const estoqueSeguranca = usaHistoricoReal
      ? Math.ceil(consumoMedioDiario * safetyDays)
      : baselineMinStock;

    const pontoPedido = usaHistoricoReal
      ? Math.ceil(consumoMedioDiario * leadTimeDays + estoqueSeguranca)
      : Math.max(baselineMinStock, baselineMinStock + Math.ceil((baselineMinStock * leadTimeDays) / 30));

    const coberturaDias = usaHistoricoReal ? saldo / consumoMedioDiario : null;
    const giroItem = saldo > 0 ? saidasItem / saldo : 0;

    estoqueSegurancaTotal += estoqueSeguranca;
    pontoPedidoTotal += pontoPedido;

    let status: ReorderStatus = 'OK';
    if (saldo === 0) {
      status = 'RUPTURA';
      itensAbaixoSeguranca += 1;
      itensAbaixoPontoPedido += 1;
    } else if (saldo <= estoqueSeguranca) {
      status = 'REPOR';
      itensAbaixoSeguranca += 1;
      itensAbaixoPontoPedido += 1;
    } else if (saldo <= pontoPedido) {
      status = 'ATENCAO';
      itensAbaixoPontoPedido += 1;
    }

    const sugestaoCompra = Math.max(0, pontoPedido - saldo);

    return {
      item,
      saidasPeriodo: saidasItem,
      consumoMedioDiario,
      giroItem,
      estoqueSeguranca,
      pontoPedido,
      coberturaDias,
      sugestaoCompra,
      status,
      usaHistoricoReal,
    };
  });

  const taxaRupturaPct = totalSkus > 0 ? (zeroStockCount / totalSkus) * 100 : 0;
  const consumoMedioDiarioTotal = totalSaidasPeriodo / periodDays;
  const giroEstoque = totalUnits > 0 ? totalSaidasPeriodo / totalUnits : 0;
  const coberturaMediaDias =
    consumoMedioDiarioTotal > 0 ? totalUnits / consumoMedioDiarioTotal : null;

  const itensComDivergencia = divergedItems.size;
  const acuracidadePct =
    totalSkus > 0 ? Math.max(0, ((totalSkus - itensComDivergencia) / totalSkus) * 100) : 100;

  const tempoReposicaoObservadoDias =
    leadTimeSamples.length > 0
      ? leadTimeSamples.reduce((sum, v) => sum + v, 0) / leadTimeSamples.length
      : null;

  const priorityRank: Record<ReorderStatus, number> = {
    RUPTURA: 0,
    REPOR: 1,
    ATENCAO: 2,
    OK: 3,
  };

  itemMetrics.sort((a, b) => {
    const rankDiff = priorityRank[a.status] - priorityRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (a.item.saldo !== b.item.saldo) return a.item.saldo - b.item.saldo;
    return a.item.idCodigo.localeCompare(b.item.idCodigo, 'pt-BR');
  });

  return {
    totalSkus,
    totalUnits,
    zeroStockCount,
    lowStockCount,
    taxaRupturaPct,
    totalSaidasPeriodo,
    consumoMedioDiarioTotal,
    giroEstoque,
    coberturaMediaDias,
    acuracidadePct,
    itensComDivergencia,
    totalAjustesPeriodo,
    tempoReposicaoDias: leadTimeDays,
    tempoReposicaoObservadoDias,
    estoqueSegurancaTotal,
    itensAbaixoSeguranca,
    itensAbaixoPontoPedido,
    pontoPedidoTotal,
    itemMetrics,
  };
}
