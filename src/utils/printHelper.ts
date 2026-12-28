import QRCode from 'qrcode';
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
import { DEFAULT_LABEL_CENTER, R2_LOGO_SRC } from '../components/R2Logo';

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function generateQrSvg(text: string, width = 120): Promise<string> {
  try {
    return await QRCode.toString(text.trim() || 'R2T-AMOX.FSA', {
      type: 'svg',
      width,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  } catch {
    return '';
  }
}

function wrapPrintDocument(title: string, bodyHtml: string, landscape = false): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4 ${landscape ? 'landscape' : 'portrait'};
      margin: 12mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 14px;
    }
    .doc-title { font-size: 15px; font-weight: 700; margin: 0; }
    .doc-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .doc-meta { font-size: 10px; color: #475569; text-align: right; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
      text-align: left;
      vertical-align: middle;
    }
    th {
      background: #f1f5f9;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .mono { font-family: "Courier New", monospace; }
    .right { text-align: right; }
    .center { text-align: center; }
    .qr-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 7mm;
    }
    .r2-label {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border: 2px solid #000000;
      background: #ffffff;
      color: #000000;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .r2-label th,
    .r2-label td {
      border: 1.5px solid #000000;
      padding: 4px 5px;
      text-align: center;
      vertical-align: middle;
      background: #ffffff;
      color: #000000;
    }
    .r2-label .logo-cell {
      padding: 4px 6px;
    }
    .r2-label .logo-cell img {
      width: 100%;
      max-width: 108px;
      max-height: 44px;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .r2-label .label-title {
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .r2-label .desc-hdr {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      padding: 3px 6px;
    }
    .r2-label .desc-val {
      font-size: 11.5px;
      font-weight: 800;
      text-transform: uppercase;
      line-height: 1.25;
      padding: 10px 8px;
      min-height: 40px;
    }
    .r2-label .col-hdr {
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      padding: 3px 3px;
      line-height: 1.15;
    }
    .r2-label .cell-val {
      font-family: "Courier New", monospace;
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
    }
    .r2-label .ca-val {
      font-family: "Courier New", monospace;
      font-size: 10px;
      font-weight: 800;
      line-height: 1.3;
    }
    .r2-label .qr-cell {
      padding: 3px;
    }
    .r2-label .qr-cell svg {
      width: 56px;
      height: 56px;
      display: block;
      margin: 0 auto;
    }
    .r2-label-single {
      max-width: 480px;
    }
    .r2-label-single .logo-cell img {
      max-width: 132px;
      max-height: 54px;
    }
    .r2-label-single .label-title {
      font-size: 20px;
    }
    .r2-label-single .desc-hdr {
      font-size: 13px;
      padding: 5px 8px;
    }
    .r2-label-single .desc-val {
      font-size: 14px;
      padding: 16px 10px;
    }
    .r2-label-single .col-hdr {
      font-size: 11px;
      padding: 5px 4px;
    }
    .r2-label-single .cell-val {
      font-size: 15px;
    }
    .r2-label-single .ca-val {
      font-size: 12px;
    }
    .r2-label-single .qr-cell svg {
      width: 80px;
      height: 80px;
    }
    .signatures {
      margin-top: 36px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
    }
    .sig-line {
      border-top: 1px solid #0f172a;
      padding-top: 6px;
      text-align: center;
      font-size: 10px;
    }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 14px;
      padding: 8px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
    }
    .info-label { font-size: 9px; color: #64748b; text-transform: uppercase; }
    .info-value { font-size: 11px; font-weight: 600; margin-top: 2px; }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

let cachedLogoDataUrl: string | null = null;

async function getR2LogoSrc(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch(R2_LOGO_SRC);
    if (!res.ok) return R2_LOGO_SRC;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : R2_LOGO_SRC);
      reader.onerror = () => resolve(R2_LOGO_SRC);
      reader.readAsDataURL(blob);
    });
    if (dataUrl.startsWith('data:')) {
      cachedLogoDataUrl = dataUrl;
    }
    return dataUrl;
  } catch {
    return R2_LOGO_SRC;
  }
}

function buildR2LabelTableHtml(
  item: EquipmentItem,
  qrSvg: string,
  logoSrc: string,
  single = false
): string {
  const caStatus = getCaStatus(item.validadeCa || '');
  const caValColor =
    caStatus === 'expired'
      ? '#b91c1c'
      : caStatus === 'expiring'
        ? '#b45309'
        : '#000000';
  const caCellHtml =
    item.ca || item.validadeCa
      ? `<div class="ca-val">
          <div>${item.ca ? `CA: ${escapeHtml(item.ca)}` : 'CA: —'}</div>
          <div style="color:${caValColor};">${item.validadeCa ? escapeHtml(item.validadeCa) : 'VAL: —'}</div>
        </div>`
      : `<div class="ca-val" style="color:#64748b;">—</div>`;

  return `
    <table class="r2-label${single ? ' r2-label-single' : ''}">
      <tbody>
        <tr>
          <td class="logo-cell" style="width:28%;"><img src="${escapeHtml(logoSrc)}" alt="R2 Telecomunicações" /></td>
          <td colspan="3" class="label-title">FERRAMENTAL</td>
        </tr>
        <tr>
          <td colspan="4" class="desc-hdr">DESCRIÇÃO</td>
        </tr>
        <tr>
          <td colspan="4" class="desc-val">${escapeHtml(item.descricao)}</td>
        </tr>
        <tr>
          <th class="col-hdr" style="width:23%;">CODIGO</th>
          <th class="col-hdr" style="width:18%;">CENTRO</th>
          <th class="col-hdr" style="width:33%;">CA / VALIDADE CA</th>
          <th class="col-hdr" style="width:26%;">QR CODE</th>
        </tr>
        <tr>
          <td class="cell-val">${escapeHtml(item.idCodigo)}</td>
          <td class="cell-val">${escapeHtml(DEFAULT_LABEL_CENTER)}</td>
          <td>${caCellHtml}</td>
          <td class="qr-cell">${qrSvg}</td>
        </tr>
      </tbody>
    </table>
  `;
}

export async function buildSingleQrPrintHtml(item: EquipmentItem): Promise<string> {
  const [svg, logoSrc] = await Promise.all([
    generateQrSvg(item.idCodigo, 140),
    getR2LogoSrc(),
  ]);
  const body = `
    <div class="doc-header">
      <div>
        <h1 class="doc-title">R2 Telecomunicações — Etiqueta de Identificação</h1>
        <div class="doc-sub">Almoxarifado Feira de Santana · Centro ${escapeHtml(DEFAULT_LABEL_CENTER)}</div>
      </div>
      <div class="doc-meta">${new Date().toLocaleDateString('pt-BR')}</div>
    </div>
    ${buildR2LabelTableHtml(item, svg, logoSrc, true)}
  `;
  return wrapPrintDocument(`Etiqueta ${item.idCodigo}`, body, false);
}

export async function buildBatchQrPrintHtml(items: EquipmentItem[]): Promise<string> {
  const [svgs, logoSrc] = await Promise.all([
    Promise.all(items.map((it) => generateQrSvg(it.idCodigo, 96))),
    getR2LogoSrc(),
  ]);
  const cards = items
    .map((item, idx) => buildR2LabelTableHtml(item, svgs[idx], logoSrc, false))
    .join('');

  const body = `
    <div class="doc-header">
      <div>
        <h1 class="doc-title">R2 Telecomunicações — Folha de Etiquetas QR</h1>
        <div class="doc-sub">Almoxarifado Feira de Santana · R2T-AMOX.FSA · Centro ${escapeHtml(DEFAULT_LABEL_CENTER)}</div>
      </div>
      <div class="doc-meta">${items.length} etiquetas · ${new Date().toLocaleDateString('pt-BR')}</div>
    </div>
    <div class="qr-grid">${cards}</div>
  `;
  return wrapPrintDocument('Folha de Etiquetas QR - R2T', body, false);
}

export function buildSpreadsheetPrintHtml(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): string {
  const kpis = computeKpis(items);
  const rows = items
    .map((it, idx) => {
      const stockLabel = getBalanceLabel(it.saldo, true);
      const isReorder = stockLabel === 'REPOR ESTOQUE';
      const caStatus = getCaStatus(it.validadeCa);
      const caDelta = getCaDaysDelta(it.validadeCa);
      const caLabel =
        caStatus === 'expired'
          ? `VENCIDO (${Math.abs(caDelta ?? 0)}d)`
          : caStatus === 'expiring'
            ? `A VENCER (${caDelta}d)`
            : caStatus === 'valid'
              ? 'VIGENTE'
              : '—';
      const cat = CATEGORY_LABELS[getItemCategory(it.idCodigo, it.descricao)];
      const m = metricsByItemId?.get(it.id);

      return `
      <tr>
        <td class="mono center">${idx + 1}</td>
        <td class="mono">${escapeHtml(it.idEquipamento || '—')}</td>
        <td class="mono" style="font-weight:700;">${escapeHtml(it.idCodigo)}</td>
        <td>${escapeHtml(it.descricao)}</td>
        <td>${escapeHtml(cat)}</td>
        <td class="mono center">${escapeHtml(it.unidade)}</td>
        <td class="mono right" style="font-weight:700;color:${isReorder ? '#b91c1c' : '#0f172a'};">${it.saldo}</td>
        <td class="mono" style="font-weight:700;color:${isReorder ? '#b91c1c' : '#047857'};background:${isReorder ? '#fef2f2' : 'transparent'};">${stockLabel}</td>
        <td class="mono right">${escapeHtml(it.ca || '—')}</td>
        <td class="mono">${escapeHtml(it.validadeCa || '—')}</td>
        <td class="mono">${caLabel}</td>
        <td class="mono right">${m ? `${m.giroItem.toFixed(2).replace('.', ',')}x` : '—'}</td>
        <td class="mono right">${m && m.coberturaDias !== null ? `${Math.round(m.coberturaDias)}d` : '—'}</td>
        <td class="mono right">${m ? m.estoqueSeguranca : '—'}</td>
        <td class="mono right" style="font-weight:700;">${m ? m.pontoPedido : '—'}</td>
        <td class="mono">${escapeHtml(it.patrimonio || '—')}</td>
        <td class="mono">${escapeHtml(it.fornecedor || '—')}</td>
        <td>${escapeHtml(it.observacao || '')}</td>
      </tr>`;
    })
    .join('');

  const body = `
    <div class="doc-header">
      <div>
        <h1 class="doc-title">R2T Ferramental — Planilha Completa de Estoque</h1>
        <div class="doc-sub">Almoxarifado Feira de Santana · R2T-AMOX.FSA · Códigos: ${kpis.totalSkus} | Unidades: ${kpis.totalUnits} | Repor estoque: ${kpis.zeroStock + kpis.lowStock} | CAs Vencidos: ${kpis.expiredCa}</div>
      </div>
      <div class="doc-meta">${items.length} itens · Emitido em ${new Date().toLocaleString('pt-BR')}</div>
    </div>
    <table style="font-size:8.5px;">
      <thead>
        <tr>
          <th class="center">#</th>
          <th>ID_EQUIP.</th>
          <th>ID_CODIGO</th>
          <th>DESCRICAO</th>
          <th>CATEGORIA</th>
          <th class="center">UN</th>
          <th class="right">SALDO</th>
          <th>STATUS</th>
          <th class="right">CA</th>
          <th>VAL. CA</th>
          <th>SIT. CA</th>
          <th class="right">GIRO</th>
          <th class="right">COB.</th>
          <th class="right">EST. SEG.</th>
          <th class="right">PP</th>
          <th>PATRIMONIO</th>
          <th>FORNECEDOR</th>
          <th>OBSERVACAO</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
  return wrapPrintDocument('Planilha Completa R2T Ferramental', body, true);
}

function formatShortBrDate(value: unknown): string {
  const full = formatTimestamp(value);
  if (!full || full === '—') return '';
  const match = full.match(/^(\d{2}\/\d{2}\/\d{4})/);
  return match ? match[1] : full;
}

export interface FichaEpiExtraRow {
  quantidade: number;
  descricao: string;
  ca: string;
  validadeCa: string;
  dataEntrega: string;
}

export interface FichaEpiPrintOptions {
  fichaNumero?: string;
  numeroBotina?: string;
  numeroCalca?: string;
  dataAdmissao?: string;
  dataDemissao?: string;
  extraRows?: FichaEpiExtraRow[];
}

export async function buildCollaboratorTermPrintHtml(
  collaborator: Collaborator,
  movements: StockMovement[],
  items: EquipmentItem[] = [],
  options: FichaEpiPrintOptions = {}
): Promise<string> {
  const logoSrc = await getR2LogoSrc();
  const itemById = new Map<string, EquipmentItem>();
  const itemByCode = new Map<string, EquipmentItem>();
  for (const it of items) {
    itemById.set(it.id, it);
    const codeKey = (it.idCodigo || '').trim().toUpperCase();
    if (codeKey) itemByCode.set(codeKey, it);
  }

  const movementRowsHtml = movements.map((m) => {
    const eq =
      itemById.get(m.itemId) ||
      itemByCode.get((m.idCodigo || '').trim().toUpperCase());
    const caText = (eq?.ca || '').trim() || '—';
    const valCaText = (eq?.validadeCa || '').trim() || '—';
    const caStatus = eq?.validadeCa ? getCaStatus(eq.validadeCa) : 'none';
    const valColor =
      caStatus === 'expired'
        ? '#b91c1c'
        : caStatus === 'expiring'
          ? '#b45309'
          : '#0f172a';
    const valWeight =
      caStatus === 'expired' || caStatus === 'expiring' ? '700' : '400';

    const dateStr = formatShortBrDate(m.createdAt);
    const isReturn = m.tipo === 'DEVOLUCAO';
    const deliveryDate = isReturn ? '' : dateStr;
    const returnDate = isReturn ? dateStr : '';
    const reasonText = isReturn ? m.motivo || '' : '';

    return `
      <tr>
        <td class="epi-cell center mono">${m.quantidade}</td>
        <td class="epi-cell left" style="font-size:9px;">${escapeHtml(m.descricao)}</td>
        <td class="epi-cell center mono">${escapeHtml(caText)}</td>
        <td class="epi-cell center mono" style="color:${valColor};font-weight:${valWeight};">${escapeHtml(valCaText)}</td>
        <td class="epi-cell center mono">${escapeHtml(deliveryDate)}</td>
        <td class="epi-cell center mono">${escapeHtml(returnDate)}</td>
        <td class="epi-cell center" style="font-size:8.5px;">${escapeHtml(reasonText)}</td>
        <td class="epi-cell"></td>
      </tr>`;
  });

  const extraRowsHtml = (options.extraRows || []).map((row) => {
    const caStatus = row.validadeCa ? getCaStatus(row.validadeCa) : 'none';
    const valColor =
      caStatus === 'expired'
        ? '#b91c1c'
        : caStatus === 'expiring'
          ? '#b45309'
          : '#0f172a';
    const valWeight =
      caStatus === 'expired' || caStatus === 'expiring' ? '700' : '400';

    return `
      <tr>
        <td class="epi-cell center mono">${row.quantidade}</td>
        <td class="epi-cell left" style="font-size:9px;">${escapeHtml(row.descricao)}</td>
        <td class="epi-cell center mono">${escapeHtml(row.ca || '—')}</td>
        <td class="epi-cell center mono" style="color:${valColor};font-weight:${valWeight};">${escapeHtml(row.validadeCa || '—')}</td>
        <td class="epi-cell center mono">${escapeHtml(row.dataEntrega || '')}</td>
        <td class="epi-cell center mono"></td>
        <td class="epi-cell center"></td>
        <td class="epi-cell"></td>
      </tr>`;
  });

  const filledRowsHtml = [...movementRowsHtml, ...extraRowsHtml];

  const minTotalRows = 14;
  const blankCount = Math.max(0, minTotalRows - filledRowsHtml.length);
  const blankRowsHtml = Array.from({ length: blankCount })
    .map(
      () => `
      <tr>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
        <td class="epi-cell"></td>
      </tr>`
    )
    .join('');

  const body = `
    <style>
      .epi-page { font-family: Arial, Helvetica, sans-serif; color: #000000; }
      .epi-header {
        width: 100%;
        border-collapse: collapse;
        border: 1.5px solid #000000;
        table-layout: fixed;
      }
      .epi-header td {
        border: 1px solid #000000;
        padding: 4px 7px;
        font-size: 10px;
        vertical-align: middle;
        text-align: left;
        color: #000000;
      }
      .epi-logo-cell {
        text-align: center !important;
        padding: 6px !important;
        background: #ffffff;
      }
      .epi-logo-cell img {
        width: 100%;
        max-width: 112px;
        max-height: 68px;
        height: auto;
        object-fit: contain;
        display: block;
        margin: 0 auto;
      }
      .epi-title-cell {
        text-align: center !important;
        font-size: 13px !important;
        font-weight: 700;
        letter-spacing: 0.4px;
        text-transform: uppercase;
        padding: 5px 8px !important;
      }
      .epi-field-label { font-weight: 700; text-transform: uppercase; }
      .epi-field-val { font-weight: 600; text-transform: uppercase; margin-left: 4px; }
      .epi-term {
        margin: 8px 0 6px;
        padding: 0 2px;
        font-size: 9px;
        line-height: 1.38;
        color: #0f172a;
      }
      .epi-term-title {
        text-align: center;
        font-size: 10.5px;
        font-weight: 700;
        text-transform: uppercase;
        margin-bottom: 5px;
        letter-spacing: 0.3px;
      }
      .epi-term p { margin: 0 0 3px; }
      .epi-term ol { margin: 2px 0 4px 16px; padding: 0; }
      .epi-term li { margin-bottom: 1.5px; }
      .epi-sign-row {
        display: flex;
        align-items: baseline;
        gap: 28px;
        margin: 12px 2px 10px;
        font-size: 10px;
        font-weight: 700;
      }
      .epi-sign-line {
        display: inline-block;
        border-bottom: 1px solid #000000;
        height: 14px;
        vertical-align: bottom;
      }
      .epi-grid {
        width: 100%;
        border-collapse: collapse;
        border: 1.5px solid #000000;
        table-layout: fixed;
      }
      .epi-grid th {
        border: 1px solid #000000;
        background: #ffffff;
        color: #000000;
        padding: 5px 4px;
        font-size: 9px;
        font-weight: 700;
        text-transform: uppercase;
        text-align: center;
        vertical-align: middle;
        line-height: 1.2;
      }
      .epi-cell {
        border: 1px solid #000000;
        padding: 3px 5px;
        height: 22px;
        font-size: 9.5px;
        vertical-align: middle;
        color: #000000;
      }
      .epi-legend {
        border: 1px solid #000000;
        padding: 4px 8px;
        font-size: 9px;
        font-weight: 700;
        text-align: left;
        background: #ffffff;
        color: #000000;
      }
    </style>

    <div class="epi-page">
      <table class="epi-header">
        <tbody>
          <tr>
            <td rowspan="4" class="epi-logo-cell" style="width:14%;">
              <img src="${escapeHtml(logoSrc)}" alt="R2 Telecomunicações" />
            </td>
            <td colspan="3" class="epi-title-cell">
              FICHA DE CONTROLE DE EPI${
                options.fichaNumero
                  ? ` <span style="font-family:'Courier New',monospace;font-size:11px;font-weight:700;margin-left:10px;">— Nº ${escapeHtml(options.fichaNumero)}</span>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="width:43%;">
              <span class="epi-field-label">NOME:</span>
              <span class="epi-field-val">${escapeHtml(collaborator.nome)}</span>
            </td>
            <td style="width:25%;">
              <span class="epi-field-label">MATRICULA:</span>
              <span class="epi-field-val mono">${escapeHtml(collaborator.matricula || '')}</span>
            </td>
            <td style="width:18%;">
              <span class="epi-field-label">Nº. BOTINA:</span>
              <span class="epi-field-val mono">${escapeHtml(options.numeroBotina || '')}</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="epi-field-label">FUNÇÃO:</span>
              <span class="epi-field-val">${escapeHtml(collaborator.funcao || '')}</span>
            </td>
            <td>
              <span class="epi-field-label">DATA DE ADMISSÃO:</span>
              <span class="epi-field-val mono">${escapeHtml(options.dataAdmissao || '')}</span>
            </td>
            <td>
              <span class="epi-field-label">Nº. CALÇA:</span>
              <span class="epi-field-val mono">${escapeHtml(options.numeroCalca || '')}</span>
            </td>
          </tr>
          <tr>
            <td>
              <span class="epi-field-label">EMPRESA:</span>
              <span class="epi-field-val">R2 TELECOMUNICAÇÃO</span>
            </td>
            <td colspan="2">
              <span class="epi-field-label">DATA DEMISSÃO:</span>
              <span class="epi-field-val mono">${escapeHtml(options.dataDemissao || '')}</span>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="epi-term">
        <div class="epi-term-title">TERMO DE RESPONSABILIDADE</div>
        <p>
          Confirmo o recebimento dos Equipamentos de Proteção Individual listados nesta ficha (frente e verso) e estou informado sobre as responsabilidades previstas na NR-6 e na legislação trabalhista aplicável, comprometendo-me a:
        </p>
        <ol>
          <li>Utilizar cada equipamento exclusivamente para a finalidade indicada;</li>
          <li>Zelar pela guarda, conservação e higienização adequada dos itens sob minha posse;</li>
          <li>Comunicar imediatamente ao setor responsável qualquer dano, desgaste ou perda que torne o item impróprio para uso.</li>
        </ol>
        <p>
          Estou ciente de que os equipamentos foram entregues em condições regulares de uso, que a recusa injustificada ao uso constitui falta funcional conforme as normas de segurança do trabalho, e que eventual dano causado por mau uso poderá gerar ressarcimento proporcional nos termos previstos em lei. Confirmo também o recebimento das orientações necessárias para a utilização correta dos itens registrados.
        </p>
      </div>

      <div class="epi-sign-row">
        <div>DATA: _____/_____/_______</div>
        <div style="flex:1;display:flex;align-items:baseline;gap:8px;">
          <span>ASS. COLABORADOR:</span>
          <span class="epi-sign-line" style="flex:1;max-width:440px;"></span>
        </div>
      </div>

      <table class="epi-grid">
        <thead>
          <tr>
            <th style="width:5%;">QT</th>
            <th style="width:31%;">DESCRIÇÃO DO EPI</th>
            <th style="width:8%;">C.A</th>
            <th style="width:10%;">VALIDADE CA</th>
            <th style="width:9%;">DATA DE ENTREGA</th>
            <th style="width:8%;">DATA DE DEV.</th>
            <th style="width:10%;">MOTIVO DEVOLUÇÃO</th>
            <th style="width:19%;">ASS. DO FUNCIONÁRIO</th>
          </tr>
        </thead>
        <tbody>
          ${filledRowsHtml.join('')}
          ${blankRowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="8" class="epi-legend">
              MOTIVO DA DEVOLUÇÃO: SE- Saída da Empresa, MU- Danificação por mau uso, DN- Desgaste Natural, DF- Defeito de Fabricação
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;
  return wrapPrintDocument(`Ficha EPI - ${collaborator.nome}`, body, true);
}

export function printViaIframe(html: string): boolean {
  try {
    const existing = document.getElementById('r2t-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'r2t-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';

    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return false;
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
      setTimeout(() => {
        iframe.remove();
      }, 2000);
    }, 150);

    return true;
  } catch {
    try {
      window.print();
      return true;
    } catch {
      return false;
    }
  }
}

export function downloadPrintableHtml(html: string, filename: string) {
  const autoPrintHtml = html.replace(
    '</body>',
    '<script>window.addEventListener("load",function(){setTimeout(function(){window.print();},200);});</script></body>'
  );
  const blob = new Blob([autoPrintHtml], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

function loadImageFromSrc(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadQrLabelPng(item: EquipmentItem) {
  const W = 960;
  const H = 440;
  const M = 10;
  const innerW = W - M * 2;
  const y0 = M;
  const y1 = y0 + 84; // Row 1 bottom (Logo + FERRAMENTAL)
  const y2 = y1 + 48; // Row 2 bottom (DESCRIÇÃO)
  const y3 = y2 + 104; // Row 3 bottom (description text)
  const y4 = y3 + 48; // Row 4 bottom (column headers)
  const y5 = H - M; // Row 5 bottom (values)

  const col1 = M + Math.round(innerW * 0.23);
  const col2 = col1 + Math.round(innerW * 0.18);
  const col3 = col2 + Math.round(innerW * 0.33);
  const logoSplit = M + Math.round(innerW * 0.28);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 4;
  ctx.strokeRect(M, M, innerW, y5 - y0);

  const drawLine = (x1: number, py1: number, x2: number, py2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, py1);
    ctx.lineTo(x2, py2);
    ctx.stroke();
  };

  drawLine(M, y1, W - M, y1);
  drawLine(M, y2, W - M, y2);
  drawLine(M, y3, W - M, y3);
  drawLine(M, y4, W - M, y4);
  drawLine(logoSplit, y0, logoSplit, y1);
  drawLine(col1, y3, col1, y5);
  drawLine(col2, y3, col2, y5);
  drawLine(col3, y3, col3, y5);

  // R2 Logo (real uploaded image with preserved aspect ratio)
  const logoSrc = await getR2LogoSrc();
  const logoImg = await loadImageFromSrc(logoSrc);
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const pad = 10;
    const availW = logoSplit - M - pad * 2;
    const availH = y1 - y0 - pad * 2;
    const scale = Math.min(availW / logoImg.naturalWidth, availH / logoImg.naturalHeight);
    const drawW = logoImg.naturalWidth * scale;
    const drawH = logoImg.naturalHeight * scale;
    const drawX = M + (logoSplit - M - drawW) / 2;
    const drawY = y0 + (y1 - y0 - drawH) / 2;
    ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#8E1118';
    ctx.font = '900 44px Arial Black, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R2.', (M + logoSplit) / 2, (y0 + y1) / 2);
  }

  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Row 1 title
  ctx.font = 'bold 42px Arial, Helvetica, sans-serif';
  ctx.fillText('FERRAMENTAL', (logoSplit + (W - M)) / 2, (y0 + y1) / 2 + 2);

  // Row 2 DESCRIÇÃO
  ctx.font = 'bold 28px Arial, Helvetica, sans-serif';
  ctx.fillText('DESCRIÇÃO', W / 2, (y1 + y2) / 2 + 1);

  // Row 3 Description (auto-wrapped up to 2 lines)
  const desc = (item.descricao || '').toUpperCase();
  ctx.font = 'bold 28px Arial, Helvetica, sans-serif';
  const maxDescW = innerW - 48;
  const words = desc.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxDescW && current) {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  if (lines.length === 1) {
    ctx.fillText(lines[0], W / 2, (y2 + y3) / 2);
  } else if (lines.length >= 2) {
    ctx.font = 'bold 23px Arial, Helvetica, sans-serif';
    ctx.fillText(lines[0], W / 2, (y2 + y3) / 2 - 17);
    ctx.fillText(lines[1], W / 2, (y2 + y3) / 2 + 17);
  }

  // Row 4 Headers
  ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
  ctx.fillText('CODIGO', (M + col1) / 2, (y3 + y4) / 2 + 1);
  ctx.fillText('CENTRO', (col1 + col2) / 2, (y3 + y4) / 2 + 1);
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  ctx.fillText('CA / VALIDADE CA', (col2 + col3) / 2, (y3 + y4) / 2 + 1);
  ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
  ctx.fillText('QR CODE', (col3 + (W - M)) / 2, (y3 + y4) / 2 + 1);

  // Row 5 Values
  const row5MidY = (y4 + y5) / 2;
  ctx.font = 'bold 30px "Courier New", monospace';
  ctx.fillText(item.idCodigo.toUpperCase(), (M + col1) / 2, row5MidY);
  ctx.fillText(DEFAULT_LABEL_CENTER, (col1 + col2) / 2, row5MidY);

  const caStatus = getCaStatus(item.validadeCa || '');
  const caValColor =
    caStatus === 'expired'
      ? '#b91c1c'
      : caStatus === 'expiring'
        ? '#b45309'
        : '#000000';

  if (item.ca || item.validadeCa) {
    ctx.font = 'bold 23px "Courier New", monospace';
    ctx.fillStyle = '#000000';
    ctx.fillText(item.ca ? `CA: ${item.ca}` : 'CA: —', (col2 + col3) / 2, row5MidY - 19);
    ctx.fillStyle = caValColor;
    ctx.fillText(
      item.validadeCa ? item.validadeCa : 'VAL: —',
      (col2 + col3) / 2,
      row5MidY + 19
    );
  } else {
    ctx.font = 'bold 28px "Courier New", monospace';
    ctx.fillStyle = '#64748b';
    ctx.fillText('—', (col2 + col3) / 2, row5MidY);
  }

  // QR Code inside bottom-right cell
  const qrSize = Math.min((W - M) - col3 - 20, y5 - y4 - 16);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, item.idCodigo.trim() || 'R2T-AMOX.FSA', {
    width: qrSize,
    margin: 1,
    color: { dark: '#000000', light: '#ffffff' },
  });
  ctx.drawImage(
    qrCanvas,
    (col3 + (W - M) - qrSize) / 2,
    (y4 + y5 - qrSize) / 2,
    qrSize,
    qrSize
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ETIQUETA_${item.idCodigo}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 4000);
  }, 'image/png');
}
