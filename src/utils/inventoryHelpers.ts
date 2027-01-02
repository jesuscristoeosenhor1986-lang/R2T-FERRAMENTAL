import {
  CaStatus,
  EquipmentFormValues,
  EquipmentItem,
  FIELD_LIMITS,
  InventoryCategory,
  StockStatus,
} from '../types/inventory';

export function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 128) || `ITEM_${Date.now()}`;
}

export function sanitizeCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, FIELD_LIMITS.idCodigoMax);
}

export function getItemCategory(idCodigo: string, descricao = ''): InventoryCategory {
  const code = idCodigo.toUpperCase();
  const desc = descricao.toUpperCase();

  if (code.startsWith('BOT') || code.startsWith('CAN') || desc.includes('BOTA')) {
    return 'CALCADOS';
  }
  if (code.startsWith('EPI')) {
    return 'EPI';
  }
  if (code.startsWith('EPC')) {
    return 'EPC';
  }
  if (code.startsWith('ECD') || code.startsWith('ESC') || desc.includes('ESCADA')) {
    return 'ESCADAS';
  }
  if (code.startsWith('LOG')) {
    return 'IDENTIFICACAO';
  }
  if (code.startsWith('FED')) {
    return 'FERRAMENTAL';
  }
  return 'FERRAMENTAL';
}

export type StockItemCategory = Exclude<InventoryCategory, 'TODOS'>;

export const CATEGORY_CODE_PREFIX: Record<StockItemCategory, string> = {
  EPI: 'EPI',
  EPC: 'EPC',
  CALCADOS: 'BOT',
  FERRAMENTAL: 'FED',
  ESCADAS: 'ECD',
  IDENTIFICACAO: 'LOG',
};

export const CATEGORY_PREFIX_OPTIONS: Array<{
  category: StockItemCategory;
  prefix: string;
  label: string;
}> = [
  { category: 'EPI', prefix: 'EPI', label: 'EPI (EPI)' },
  { category: 'EPC', prefix: 'EPC', label: 'EPC (EPC)' },
  { category: 'CALCADOS', prefix: 'BOT', label: 'Calçados (BOT)' },
  { category: 'FERRAMENTAL', prefix: 'FED', label: 'Ferramental (FED)' },
  { category: 'ESCADAS', prefix: 'ECD', label: 'Escadas (ECD)' },
  { category: 'IDENTIFICACAO', prefix: 'LOG', label: 'Identificação (LOG)' },
];

export const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  TODOS: 'Todos os Itens',
  EPI: 'EPIs (Proteção Individual)',
  EPC: 'EPCs (Proteção Coletiva)',
  CALCADOS: 'Calçados & Botas',
  FERRAMENTAL: 'Ferramental & Acessórios',
  ESCADAS: 'Escadas & Sinalização',
  IDENTIFICACAO: 'Logotipos & Identificação',
};

/**
 * Checks whether an internal item code (ID_CODIGO) already exists in the inventory
 * (case-insensitive), optionally ignoring the currently edited item.
 */
export function findDuplicateCodeItem(
  code: string,
  existingItems: EquipmentItem[],
  ignoreItemId?: string
): EquipmentItem | null {
  const normalized = sanitizeCode(code);
  if (!normalized) return null;
  return (
    existingItems.find(
      (item) =>
        item.id !== ignoreItemId &&
        sanitizeCode(item.idCodigo) === normalized
    ) || null
  );
}

/**
 * Generates the next sequential, guaranteed-unique internal code (ID_CODIGO)
 * for the target category using the R2T-AMOX.FSA prefix standard.
 */
export function suggestNextCodeForCategory(
  category: StockItemCategory,
  existingItems: EquipmentItem[],
  ignoreItemId?: string
): string {
  const prefix = CATEGORY_CODE_PREFIX[category] || 'FED';
  const usedCodes = new Set<string>();
  let maxNumber = 0;

  for (const item of existingItems) {
    if (ignoreItemId && item.id === ignoreItemId) continue;
    const code = sanitizeCode(item.idCodigo);
    if (!code) continue;
    usedCodes.add(code);
    if (!code.startsWith(prefix)) continue;
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(code);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNumber) {
        maxNumber = n;
      }
    }
  }

  let next = maxNumber + 1;
  let candidate = `${prefix}${String(next).padStart(3, '0')}`;
  while (usedCodes.has(candidate)) {
    next += 1;
    candidate = `${prefix}${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

export function parseBrDate(dateStr: string): Date | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  const year = Number(match[3]);
  const parsed = new Date(year, month, day, 23, 59, 59);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function getCaStatus(validadeCa: string, referenceDate: Date = new Date()): CaStatus {
  const parsed = parseBrDate(validadeCa);
  if (!parsed) return 'none';

  const diffMs = parsed.getTime() - referenceDate.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  if (diffDays < 0) return 'expired';
  if (diffDays <= 90) return 'expiring';
  return 'valid';
}

export function getCaDaysDelta(validadeCa: string, referenceDate: Date = new Date()): number | null {
  const parsed = parseBrDate(validadeCa);
  if (!parsed) return null;
  return Math.ceil((parsed.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24));
}

export function getStockStatus(saldo: number): StockStatus {
  if (saldo <= 0) return 'zero';
  if (saldo <= 3) return 'low';
  return 'ok';
}

export function getBalanceLabel(saldo: number, uppercase = true): string {
  const isOk = getStockStatus(saldo) === 'ok';
  if (uppercase) return isOk ? 'ESTOQUE BOM' : 'REPOR ESTOQUE';
  return isOk ? 'Estoque bom' : 'Repor estoque';
}

export function buildQrUrl(idCodigo: string): string {
  const code = encodeURIComponent(idCodigo.trim());
  return `https://quickchart.io/qr?text=${code}&size=300`;
}

export function validateEquipmentForm(values: EquipmentFormValues): string | null {
  const code = values.idCodigo.trim();
  if (!code) return 'O campo ID_CODIGO é obrigatório.';
  if (code.length > FIELD_LIMITS.idCodigoMax) {
    return `ID_CODIGO deve ter no máximo ${FIELD_LIMITS.idCodigoMax} caracteres.`;
  }
  if (!FIELD_LIMITS.idPattern.test(code)) {
    return 'ID_CODIGO deve conter apenas letras, números, hífen (-) ou underscore (_).';
  }
  if (!values.descricao.trim()) return 'O campo DESCRICAO é obrigatório.';
  if (values.descricao.trim().length > FIELD_LIMITS.descricaoMax) {
    return `DESCRICAO deve ter no máximo ${FIELD_LIMITS.descricaoMax} caracteres.`;
  }
  if (!values.unidade.trim()) return 'O campo UNIDADE é obrigatório.';
  if (values.unidade.trim().length > FIELD_LIMITS.unidadeMax) {
    return `UNIDADE deve ter no máximo ${FIELD_LIMITS.unidadeMax} caracteres.`;
  }
  if (Number.isNaN(values.saldo) || values.saldo < 0 || values.saldo > FIELD_LIMITS.saldoMax) {
    return 'SALDO deve ser um número entre 0 e 1.000.000.';
  }
  if (values.validadeCa.trim() && !parseBrDate(values.validadeCa.trim())) {
    return 'VALIDADE CA deve estar no formato DD/MM/AAAA (ex: 30/10/2030).';
  }
  return null;
}

export function clampEquipmentPayload(values: EquipmentFormValues): EquipmentFormValues {
  const cleanCode = sanitizeCode(values.idCodigo) || 'ITEM001';
  const cleanSaldo = Math.max(0, Math.min(FIELD_LIMITS.saldoMax, Math.round(Number(values.saldo) || 0)));
  return {
    idEquipamento: values.idEquipamento.trim().slice(0, FIELD_LIMITS.idEquipamentoMax),
    idCodigo: cleanCode,
    descricao: values.descricao.trim().slice(0, FIELD_LIMITS.descricaoMax) || 'ITEM SEM DESCRIÇÃO',
    unidade: values.unidade.trim().slice(0, FIELD_LIMITS.unidadeMax) || 'UN',
    saldo: cleanSaldo,
    ca: values.ca.trim().slice(0, FIELD_LIMITS.caMax),
    validadeCa: values.validadeCa.trim().slice(0, FIELD_LIMITS.validadeCaMax),
    patrimonio: values.patrimonio.trim().slice(0, FIELD_LIMITS.patrimonioMax) || 'R2T-AMOX.FSA',
    fornecedor: values.fornecedor.trim().slice(0, FIELD_LIMITS.fornecedorMax) || 'R2T-AMOX.FSA',
    imagem: values.imagem.trim().slice(0, FIELD_LIMITS.imagemMax) || buildQrUrl(cleanCode),
    observacao: values.observacao.trim().slice(0, FIELD_LIMITS.observacaoMax),
  };
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) date = d;
  }
  if (!date) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function computeKpis(items: EquipmentItem[]) {
  let totalUnits = 0;
  let zeroStock = 0;
  let lowStock = 0;
  let expiredCa = 0;
  let expiringCa = 0;

  for (const item of items) {
    totalUnits += Number(item.saldo) || 0;
    const stock = getStockStatus(item.saldo);
    if (stock === 'zero') zeroStock += 1;
    else if (stock === 'low') lowStock += 1;

    const caStatus = getCaStatus(item.validadeCa);
    if (caStatus === 'expired') expiredCa += 1;
    else if (caStatus === 'expiring') expiringCa += 1;
  }

  return {
    totalSkus: items.length,
    totalUnits,
    zeroStock,
    lowStock,
    expiredCa,
    expiringCa,
  };
}
