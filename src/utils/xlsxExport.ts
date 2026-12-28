import * as XLSX from 'xlsx';
import { Collaborator, EquipmentItem, StockMovement } from '../types/inventory';
import {
  CATEGORY_LABELS,
  computeKpis,
  formatTimestamp,
  getBalanceLabel,
  getCaDaysDelta,
  getCaStatus,
  getItemCategory,
} from './inventoryHelpers';
import { ItemReplenishmentMetric } from './inventoryMetrics';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export function buildStoreZip(
  entries: ZipEntryInput[],
  mimeType = 'application/octet-stream'
): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    localParts.push(new Uint8Array(localHeader), data);

    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += localHeader.byteLength + data.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(eocd),
  ];

  return new Blob(blobParts, {
    type: mimeType,
  });
}

type CellValue = string | number;

interface SheetInput {
  name: string;
  headers: readonly string[];
  columnWidths: number[];
  rows: CellValue[][];
  autoFilter?: boolean;
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[:\\/?*\[\]]/g, '').slice(0, 31) || 'Planilha';
}

function sanitizeExcelCell(val: CellValue): CellValue {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  return String(val ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function buildXlsxFromSheets(sheets: SheetInput[]): Blob {
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const aoa: CellValue[][] = [
      Array.from(sheet.headers).map(sanitizeExcelCell),
      ...sheet.rows.map((r) => r.map(sanitizeExcelCell)),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = sheet.columnWidths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name));
  }

  const out = XLSX.write(wb, {
    bookType: 'xlsx',
    type: 'array',
    compression: true,
  }) as ArrayBuffer;

  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

const HEADERS = [
  'ID_EQUIPAMENTO',
  'ID_CODIGO',
  'DESCRICAO',
  'UNIDADE',
  'SALDO',
  'CA',
  'VALIDADE CA',
  'PATRIMONIO',
  'FORNECEDOR',
  'IMAGEM',
  'OBSERVACAO',
] as const;

const COLUMN_WIDTHS = [18, 14, 58, 10, 10, 12, 15, 16, 16, 48, 42];

export function exportItemsToXlsxBlob(items: EquipmentItem[]): Blob {
  const rows: CellValue[][] = items.map((item) => [
    item.idEquipamento || '',
    item.idCodigo || '',
    item.descricao || '',
    item.unidade || '',
    Number(item.saldo) || 0,
    item.ca || '',
    item.validadeCa || '',
    item.patrimonio || '',
    item.fornecedor || '',
    item.imagem || '',
    item.observacao || '',
  ]);

  return buildXlsxFromSheets([
    {
      name: 'R2T_FERRAMENTAL',
      headers: HEADERS,
      columnWidths: COLUMN_WIDTHS,
      rows,
    },
  ]);
}

const CA_HEADERS = [
  'ID_CODIGO',
  'DESCRICAO',
  'UNIDADE',
  'SALDO',
  'CA',
  'VALIDADE CA',
  'SITUACAO_CA',
  'PRAZO_DIAS',
  'PATRIMONIO',
  'OBSERVACAO',
] as const;

const CA_WIDTHS = [14, 58, 10, 10, 12, 15, 20, 14, 16, 38];

export function exportCaValidityToXlsxBlob(items: EquipmentItem[]): Blob {
  const entries = items
    .map((item) => {
      const status = getCaStatus(item.validadeCa || '');
      const delta = getCaDaysDelta(item.validadeCa || '');
      return { item, status, delta };
    })
    .filter(
      (e) =>
        (e.item.ca || '').trim() !== '' || (e.item.validadeCa || '').trim() !== ''
    )
    .sort((a, b) => (a.delta ?? 999999) - (b.delta ?? 999999));

  const rows: CellValue[][] = entries.map(({ item, status, delta }) => {
    const label =
      status === 'expired'
        ? 'VENCIDO'
        : status === 'expiring'
          ? 'A VENCER (<=90D)'
          : status === 'valid'
            ? 'VIGENTE'
            : 'SEM VALIDADE';

    return [
      item.idCodigo || '',
      item.descricao || '',
      item.unidade || '',
      Number(item.saldo) || 0,
      item.ca || '',
      item.validadeCa || '',
      label,
      delta !== null ? delta : '—',
      item.patrimonio || '',
      item.observacao || '',
    ];
  });

  return buildXlsxFromSheets([
    {
      name: 'VALIDADE_CA_R2T',
      headers: CA_HEADERS,
      columnWidths: CA_WIDTHS,
      rows,
    },
  ]);
}

export const COMPLETE_HEADERS = [
  'ITEM',
  'ID_EQUIPAMENTO',
  'ID_CODIGO',
  'DESCRICAO',
  'CATEGORIA',
  'UNIDADE',
  'SALDO',
  'STATUS_ESTOQUE',
  'CA',
  'VALIDADE CA',
  'SITUACAO_CA',
  'PRAZO_CA_DIAS',
  'PATRIMONIO',
  'FORNECEDOR',
  'IMAGEM',
  'OBSERVACAO',
  'GIRO',
  'COBERTURA_DIAS',
  'ESTOQUE_SEGURANCA',
  'PONTO_PEDIDO',
  'SUGESTAO_COMPRA',
  'SITUACAO_REPOSICAO',
] as const;

const COMPLETE_WIDTHS = [8, 18, 14, 56, 26, 10, 10, 18, 12, 15, 18, 15, 16, 16, 46, 44, 12, 16, 18, 15, 17, 19];

export function buildDetailedSheetRows(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): CellValue[][] {
  return items.map((item, idx) => {
    const stockLabel = getBalanceLabel(item.saldo, true);
    const caStatus = getCaStatus(item.validadeCa || '');
    const caDelta = getCaDaysDelta(item.validadeCa || '');
    const hasCa = (item.ca || '').trim() !== '';
    const caLabel =
      caStatus === 'expired'
        ? 'VENCIDO'
        : caStatus === 'expiring'
          ? 'A VENCER (<=90D)'
          : caStatus === 'valid'
            ? 'VIGENTE'
            : hasCa
              ? 'CA SEM DATA'
              : 'N/A';
    const cat = CATEGORY_LABELS[getItemCategory(item.idCodigo || '', item.descricao || '')];
    const m = metricsByItemId?.get(item.id);
    const sitRep = m
      ? m.status === 'OK'
        ? 'ESTOQUE BOM'
        : 'REPOR ESTOQUE'
      : '—';

    return [
      idx + 1,
      item.idEquipamento || '',
      item.idCodigo || '',
      item.descricao || '',
      cat,
      item.unidade || '',
      Number(item.saldo) || 0,
      stockLabel,
      item.ca || '',
      item.validadeCa || '',
      caLabel,
      caDelta !== null ? caDelta : '—',
      item.patrimonio || '',
      item.fornecedor || '',
      item.imagem || '',
      item.observacao || '',
      m ? Number(m.giroItem.toFixed(2)) : 0,
      m && m.coberturaDias !== null ? Math.round(m.coberturaDias) : '—',
      m ? m.estoqueSeguranca : 3,
      m ? m.pontoPedido : 3,
      m ? m.sugestaoCompra : Math.max(0, 3 - (Number(item.saldo) || 0)),
      sitRep,
    ];
  });
}

export function exportDetailedSpreadsheetXlsxBlob(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): Blob {
  return buildXlsxFromSheets([
    {
      name: 'Planilha Completa',
      headers: COMPLETE_HEADERS,
      columnWidths: COMPLETE_WIDTHS,
      rows: buildDetailedSheetRows(items, metricsByItemId),
    },
  ]);
}

export function exportCompleteWorkbookXlsxBlob(
  items: EquipmentItem[],
  movements: StockMovement[] = [],
  collaborators: Collaborator[] = []
): Blob {
  const kpis = computeKpis(items);
  const completeRows = buildDetailedSheetRows(items);

  const summaryRows: CellValue[][] = [
    ['Unidade Operacional', 'Almoxarifado Feira de Santana (R2T-AMOX.FSA)'],
    ['Data / Hora de Emissão', new Date().toLocaleString('pt-BR')],
    ['Total de Códigos (SKUs)', kpis.totalSkus],
    ['Total de Unidades em Estoque', kpis.totalUnits],
    ['Itens com Estoque Zerado', kpis.zeroStock],
    ['Itens com Estoque Baixo (<=3)', kpis.lowStock],
    ['CAs Vencidos (NR-06)', kpis.expiredCa],
    ['CAs a Vencer (<=90 dias)', kpis.expiringCa],
    ['Movimentações Registradas', movements.length],
    ['Colaboradores Cadastrados', collaborators.length],
  ];

  const caEntries = items
    .map((item) => ({
      item,
      status: getCaStatus(item.validadeCa || ''),
      delta: getCaDaysDelta(item.validadeCa || ''),
    }))
    .filter(
      (e) =>
        (e.item.ca || '').trim() !== '' || (e.item.validadeCa || '').trim() !== ''
    )
    .sort((a, b) => (a.delta ?? 999999) - (b.delta ?? 999999));

  const caRows: CellValue[][] = caEntries.map(({ item, status, delta }) => [
    item.idCodigo || '',
    item.descricao || '',
    item.unidade || '',
    Number(item.saldo) || 0,
    item.ca || '',
    item.validadeCa || '',
    status === 'expired'
      ? 'VENCIDO'
      : status === 'expiring'
        ? 'A VENCER (<=90D)'
        : status === 'valid'
          ? 'VIGENTE'
          : 'SEM VALIDADE',
    delta !== null ? delta : '—',
    item.patrimonio || '',
    item.observacao || '',
  ]);

  const movRows: CellValue[][] = movements.map((m) => [
    formatTimestamp(m.createdAt),
    m.tipo || '',
    m.idCodigo || '',
    m.descricao || '',
    Number(m.quantidade) || 0,
    Number(m.saldoAnterior) || 0,
    Number(m.saldoPosterior) || 0,
    m.responsavel || '',
    m.motivo || '',
  ]);

  const colRows: CellValue[][] = collaborators.map((c) => [
    c.nome || '',
    c.matricula || '',
    c.funcao || '',
    c.equipe || '',
    c.telefone || '',
    c.status || '',
  ]);

  return buildXlsxFromSheets([
    {
      name: 'Planilha Completa',
      headers: COMPLETE_HEADERS,
      columnWidths: COMPLETE_WIDTHS,
      rows: completeRows,
    },
    {
      name: 'Resumo e Indicadores',
      headers: ['INDICADOR', 'VALOR'] as const,
      columnWidths: [34, 48],
      rows: summaryRows,
      autoFilter: false,
    },
    {
      name: 'Validade CA (NR-06)',
      headers: CA_HEADERS,
      columnWidths: CA_WIDTHS,
      rows: caRows,
    },
    {
      name: 'Movimentacoes',
      headers: [
        'DATA_HORA',
        'TIPO',
        'ID_CODIGO',
        'DESCRICAO',
        'QUANTIDADE',
        'SALDO_ANTERIOR',
        'SALDO_POSTERIOR',
        'RESPONSAVEL',
        'MOTIVO',
      ] as const,
      columnWidths: [20, 14, 14, 44, 12, 16, 16, 26, 36],
      rows: movRows,
    },
    {
      name: 'Colaboradores',
      headers: ['NOME', 'MATRICULA', 'FUNCAO', 'EQUIPE', 'TELEFONE', 'STATUS'] as const,
      columnWidths: [32, 16, 28, 22, 18, 14],
      rows: colRows,
    },
  ]);
}
