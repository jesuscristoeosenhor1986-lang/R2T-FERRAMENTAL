import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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
import { buildStoreZip, escapeXml } from './xlsxExport';
import { ItemReplenishmentMetric } from './inventoryMetrics';

export interface DetailedExportRow {
  itemNum: number;
  idEquipamento: string;
  idCodigo: string;
  descricao: string;
  categoria: string;
  unidade: string;
  saldo: number;
  statusEstoque: string;
  ca: string;
  validadeCa: string;
  situacaoCa: string;
  prazoCaDias: string;
  patrimonio: string;
  fornecedor: string;
  imagem: string;
  observacao: string;
  giro: string;
  coberturaDias: string;
  estoqueSeguranca: string;
  pontoPedido: string;
}

export function buildDetailedExportRows(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): DetailedExportRow[] {
  return items.map((item, idx) => {
    const code = item.idCodigo || '';
    const desc = item.descricao || '';
    const valCa = item.validadeCa || '';
    const saldoNum = Number(item.saldo) || 0;
    const statusEstoque = getBalanceLabel(saldoNum, true);
    const caStatus = getCaStatus(valCa);
    const delta = getCaDaysDelta(valCa);
    const hasCa = (item.ca || '').trim() !== '';
    const situacaoCa =
      caStatus === 'expired'
        ? 'VENCIDO'
        : caStatus === 'expiring'
          ? 'A VENCER (<=90D)'
          : caStatus === 'valid'
            ? 'VIGENTE'
            : hasCa
              ? 'CA SEM DATA'
              : 'N/A';
    const m = metricsByItemId?.get(item.id);

    return {
      itemNum: idx + 1,
      idEquipamento: item.idEquipamento || '—',
      idCodigo: code || '—',
      descricao: desc || '—',
      categoria: CATEGORY_LABELS[getItemCategory(code, desc)],
      unidade: item.unidade || 'UN',
      saldo: saldoNum,
      statusEstoque,
      ca: item.ca || '—',
      validadeCa: valCa || '—',
      situacaoCa,
      prazoCaDias: delta !== null ? `${delta} d` : '—',
      patrimonio: item.patrimonio || '—',
      fornecedor: item.fornecedor || '—',
      imagem: item.imagem || '—',
      observacao: item.observacao || '—',
      giro: m ? `${m.giroItem.toFixed(2).replace('.', ',')}x` : '0,00x',
      coberturaDias: m && m.coberturaDias !== null ? `${Math.round(m.coberturaDias)}d` : '—',
      estoqueSeguranca: m ? String(m.estoqueSeguranca) : '3',
      pontoPedido: m
        ? m.sugestaoCompra > 0
          ? `${m.pontoPedido} (+${m.sugestaoCompra})`
          : String(m.pontoPedido)
        : '3',
    };
  });
}

function escapeHtml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCaSituationWithDays(row: DetailedExportRow): string {
  if (row.situacaoCa === 'N/A') return '—';
  if (row.situacaoCa === 'CA SEM DATA') return 'CA SEM DATA';
  return row.prazoCaDias !== '—' ? `${row.situacaoCa} (${row.prazoCaDias})` : row.situacaoCa;
}

// 1. PDF — SOMENTE PLANILHA COMPLETA DETALHADA (19 COLUNAS EM A4 PAISAGEM)
export function exportCompleteToPdfBlob(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const rows = buildDetailedExportRows(items, metricsByItemId);
  const dateTimeStr = new Date().toLocaleString('pt-BR');

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('R2T FERRAMENTAL — PLANILHA COMPLETA DETALHADA', 8, 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Almoxarifado Feira de Santana (R2T-AMOX.FSA)   |   ${rows.length} itens × 19 colunas   |   Emitido em: ${dateTimeStr}`,
    8,
    12.8
  );

  autoTable(doc, {
    startY: 20,
    margin: { left: 8, right: 8, bottom: 12 },
    theme: 'grid',
    styles: {
      fontSize: 5.0,
      cellPadding: 1.0,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 5.0,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 6, halign: 'center' },
      1: { cellWidth: 13 },
      2: { cellWidth: 13, fontStyle: 'bold' },
      3: { cellWidth: 39 },
      4: { cellWidth: 19 },
      5: { cellWidth: 7, halign: 'center' },
      6: { cellWidth: 9, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
      8: { cellWidth: 10, halign: 'right' },
      9: { cellWidth: 13, halign: 'center' },
      10: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
      11: { cellWidth: 9, halign: 'right' },
      12: { cellWidth: 9, halign: 'right' },
      13: { cellWidth: 10, halign: 'right' },
      14: { cellWidth: 9, halign: 'right', fontStyle: 'bold' },
      15: { cellWidth: 16 },
      16: { cellWidth: 16 },
      17: { cellWidth: 22 },
      18: { cellWidth: 29 },
    },
    head: [
      [
        '#',
        'ID_EQUIP.',
        'ID_CODIGO',
        'DESCRICAO',
        'CATEGORIA',
        'UN',
        'SALDO',
        'STATUS EST.',
        'CA',
        'VAL. CA',
        'SIT. CA',
        'GIRO',
        'COB.',
        'EST. SEG.',
        'PP',
        'PATRIMONIO',
        'FORNECEDOR',
        'IMAGEM',
        'OBSERVACAO',
      ],
    ],
    body: rows.map((r) => [
      r.itemNum,
      r.idEquipamento,
      r.idCodigo,
      r.descricao,
      r.categoria,
      r.unidade,
      r.saldo,
      r.statusEstoque,
      r.ca,
      r.validadeCa,
      formatCaSituationWithDays(r),
      r.giro,
      r.coberturaDias,
      r.estoqueSeguranca,
      r.pontoPedido,
      r.patrimonio,
      r.fornecedor,
      r.imagem,
      r.observacao,
    ]),
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const row = rows[data.row.index];
      if (!row) return;
      if (data.column.index === 6 || data.column.index === 7) {
        if (row.statusEstoque === 'REPOR ESTOQUE') {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fillColor = [254, 242, 242];
        } else {
          data.cell.styles.textColor = [4, 120, 87];
        }
      }
      if (data.column.index === 9 || data.column.index === 10) {
        if (row.situacaoCa === 'VENCIDO') {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fillColor = [254, 242, 242];
        } else if (row.situacaoCa.startsWith('A VENCER')) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fillColor = [255, 251, 235];
        } else if (row.situacaoCa === 'VIGENTE') {
          data.cell.styles.textColor = [4, 120, 87];
        } else if (row.situacaoCa === 'CA SEM DATA') {
          data.cell.styles.textColor = [180, 83, 9];
        }
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('R2T Ferramental · Almoxarifado Feira de Santana (R2T-AMOX.FSA)', 8, 205);
    doc.text(`Página ${p} de ${totalPages}`, 289, 205, { align: 'right' });
  }

  return doc.output('blob');
}

// 2. PDF VALIDADE CA
export function exportCaValidityToPdfBlob(items: EquipmentItem[]): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const kpis = computeKpis(items);
  const caRows = buildDetailedExportRows(items)
    .filter((r) => r.ca !== '—' || r.validadeCa !== '—')
    .sort((a, b) => {
      const da = parseInt(a.prazoCaDias, 10);
      const db = parseInt(b.prazoCaDias, 10);
      return (Number.isNaN(da) ? 999999 : da) - (Number.isNaN(db) ? 999999 : db);
    });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('R2T FERRAMENTAL — RELATÓRIO DE VALIDADE DE CA (NR-06)', 10, 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Almoxarifado Feira de Santana (R2T-AMOX.FSA)   |   Vencidos: ${kpis.expiredCa}   |   A Vencer (<=90d): ${kpis.expiringCa}   |   Emitido em: ${new Date().toLocaleString('pt-BR')}`,
    10,
    15.5
  );

  autoTable(doc, {
    startY: 25,
    margin: { left: 8, right: 8, bottom: 14 },
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 1.8, overflow: 'linebreak' },
    headStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    head: [['ID_CODIGO', 'DESCRICAO', 'UN', 'SALDO', 'CA', 'VALIDADE CA', 'SITUACAO CA', 'PRAZO', 'PATRIMONIO', 'OBSERVACAO']],
    body: caRows.map((r) => [
      r.idCodigo,
      r.descricao,
      r.unidade,
      r.saldo,
      r.ca,
      r.validadeCa,
      r.situacaoCa,
      r.prazoCaDias,
      r.patrimonio,
      r.observacao,
    ]),
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`R2T-AMOX.FSA · Conformidade de Certificados de Aprovação`, 8, 204);
    doc.text(`Página ${p} de ${totalPages}`, 289, 204, { align: 'right' });
  }

  return doc.output('blob');
}

// 3. WORD (.docx OOXML nativo) — SOMENTE PLANILHA COMPLETA DETALHADA (15 COLUNAS)
interface DocxCellStyle {
  bold?: boolean;
  bgHex?: string;
  colorHex?: string;
  align?: 'left' | 'center' | 'right';
  fontSizeHalfPt?: number;
}

function docxCell(text: string, widthDxa: number, style: DocxCellStyle = {}): string {
  const { bold = false, bgHex, colorHex, align = 'left', fontSizeHalfPt = 12 } = style;
  const shd = bgHex ? `<w:shd w:val="clear" w:color="auto" w:fill="${bgHex}"/>` : '';
  const colorTag = colorHex ? `<w:color w:val="${colorHex}"/>` : '';
  const boldTag = bold ? '<w:b/>' : '';
  const jcTag = align !== 'left' ? `<w:jc w:val="${align}"/>` : '';
  const rPr = `<w:rPr>${boldTag}${colorTag}<w:sz w:val="${fontSizeHalfPt}"/><w:szCs w:val="${fontSizeHalfPt}"/></w:rPr>`;
  return `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/>${shd}<w:tcBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tcBorders></w:tcPr><w:p><w:pPr>${jcTag}<w:spacing w:before="24" w:after="24"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p></w:tc>`;
}

export function exportCompleteToDocxBlob(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): Blob {
  const encoder = new TextEncoder();
  const rows = buildDetailedExportRows(items, metricsByItemId);
  const dateTimeStr = new Date().toLocaleString('pt-BR');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const headers: { label: string; w: number; align?: 'left' | 'center' | 'right' }[] = [
    { label: '#', w: 360, align: 'center' },
    { label: 'ID_EQUIP.', w: 820 },
    { label: 'ID_CODIGO', w: 820 },
    { label: 'DESCRICAO', w: 2260 },
    { label: 'CATEGORIA', w: 1100 },
    { label: 'UN', w: 400, align: 'center' },
    { label: 'SALDO', w: 560, align: 'right' },
    { label: 'STATUS EST.', w: 1040, align: 'center' },
    { label: 'CA', w: 600, align: 'right' },
    { label: 'VAL. CA', w: 800, align: 'center' },
    { label: 'SIT. CA', w: 920, align: 'center' },
    { label: 'GIRO', w: 540, align: 'right' },
    { label: 'COB.', w: 540, align: 'right' },
    { label: 'EST. SEG.', w: 600, align: 'right' },
    { label: 'PP', w: 540, align: 'right' },
    { label: 'PATRIMONIO', w: 920 },
    { label: 'FORNECEDOR', w: 920 },
    { label: 'IMAGEM', w: 1220 },
    { label: 'OBSERVACAO', w: 1440 },
  ];

  const headerRowXml = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
    .map((h) =>
      docxCell(h.label, h.w, {
        bold: true,
        bgHex: 'E2E8F0',
        colorHex: '0F172A',
        align: h.align || 'left',
        fontSizeHalfPt: 11,
      })
    )
    .join('')}</w:tr>`;

  const bodyRowsXml = rows
    .map((r, i) => {
      const rowBg = i % 2 === 1 ? 'F8FAFC' : undefined;
      const stockBg = r.statusEstoque === 'REPOR ESTOQUE' ? 'FEF2F2' : rowBg;
      const stockColor = r.statusEstoque === 'REPOR ESTOQUE' ? 'B91C1C' : '047857';

      const caBg =
        r.situacaoCa === 'VENCIDO'
          ? 'FEF2F2'
          : r.situacaoCa.startsWith('A VENCER')
            ? 'FFFBEB'
            : rowBg;
      const caColor =
        r.situacaoCa === 'VENCIDO'
          ? 'B91C1C'
          : r.situacaoCa.startsWith('A VENCER') || r.situacaoCa === 'CA SEM DATA'
            ? 'B45309'
            : r.situacaoCa === 'VIGENTE'
              ? '047857'
              : '475569';

      const cells = [
        docxCell(String(r.itemNum), headers[0].w, { bgHex: rowBg, align: 'center', fontSizeHalfPt: 10 }),
        docxCell(r.idEquipamento, headers[1].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.idCodigo, headers[2].w, { bold: true, bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.descricao, headers[3].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.categoria, headers[4].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.unidade, headers[5].w, { bgHex: rowBg, align: 'center', fontSizeHalfPt: 10 }),
        docxCell(String(r.saldo), headers[6].w, {
          bold: true,
          bgHex: stockBg,
          colorHex: stockColor,
          align: 'right',
          fontSizeHalfPt: 10,
        }),
        docxCell(r.statusEstoque, headers[7].w, {
          bold: true,
          bgHex: stockBg,
          colorHex: stockColor,
          align: 'center',
          fontSizeHalfPt: 10,
        }),
        docxCell(r.ca, headers[8].w, { bgHex: rowBg, align: 'right', fontSizeHalfPt: 10 }),
        docxCell(r.validadeCa, headers[9].w, {
          bgHex: caBg,
          colorHex: caColor,
          align: 'center',
          fontSizeHalfPt: 10,
        }),
        docxCell(formatCaSituationWithDays(r), headers[10].w, {
          bold: r.situacaoCa === 'VENCIDO' || r.situacaoCa.startsWith('A VENCER'),
          bgHex: caBg,
          colorHex: caColor,
          align: 'center',
          fontSizeHalfPt: 10,
        }),
        docxCell(r.giro, headers[11].w, { bgHex: rowBg, align: 'right', fontSizeHalfPt: 10 }),
        docxCell(r.coberturaDias, headers[12].w, { bgHex: rowBg, align: 'right', fontSizeHalfPt: 10 }),
        docxCell(r.estoqueSeguranca, headers[13].w, { bgHex: rowBg, align: 'right', fontSizeHalfPt: 10 }),
        docxCell(r.pontoPedido, headers[14].w, { bold: true, bgHex: rowBg, align: 'right', fontSizeHalfPt: 10 }),
        docxCell(r.patrimonio, headers[15].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.fornecedor, headers[16].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
        docxCell(r.imagem, headers[17].w, { bgHex: rowBg, fontSizeHalfPt: 9 }),
        docxCell(r.observacao, headers[18].w, { bgHex: rowBg, fontSizeHalfPt: 10 }),
      ].join('');
      return `<w:tr>${cells}</w:tr>`;
    })
    .join('');

  const mainGridXml = `<w:tblGrid>${headers
    .map((h) => `<w:gridCol w:w="${h.w}"/>`)
    .join('')}</w:tblGrid>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="40"/></w:pPr>
      <w:r><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="0F172A"/></w:rPr><w:t>R2T FERRAMENTAL — PLANILHA COMPLETA DETALHADA</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:spacing w:before="0" w:after="100"/></w:pPr>
      <w:r><w:rPr><w:sz w:val="17"/><w:color w:val="475569"/></w:rPr><w:t>${escapeXml(
        `Almoxarifado Feira de Santana (R2T-AMOX.FSA) | ${rows.length} itens × 19 colunas | Emitido em: ${dateTimeStr}`
      )}</w:t></w:r>
    </w:p>
    <w:tbl>
      <w:tblPr><w:tblW w:w="16400" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>
      ${mainGridXml}
      ${headerRowXml}
      ${bodyRowsXml}
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>
      <w:pgMar w:top="400" w:right="220" w:bottom="400" w:left="220" w:header="240" w:footer="240" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`;

  return buildStoreZip(
    [
      { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
      { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
      { name: 'word/_rels/document.xml.rels', data: encoder.encode(docRelsXml) },
      { name: 'word/document.xml', data: encoder.encode(documentXml) },
    ],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

// 4. HTML COMPLETO AUTOCONTIDO (.html)
export function exportCompleteToHtmlBlob(
  items: EquipmentItem[],
  movements: StockMovement[] = [],
  collaborators: Collaborator[] = []
): Blob {
  const kpis = computeKpis(items);
  const rows = buildDetailedExportRows(items);
  const dateTimeStr = new Date().toLocaleString('pt-BR');

  const tableRows = rows
    .map((r) => {
      const stockClass = r.statusEstoque === 'REPOR ESTOQUE' ? 'danger' : 'ok';
      const caClass =
        r.situacaoCa === 'VENCIDO'
          ? 'danger'
          : r.situacaoCa.startsWith('A VENCER')
            ? 'warn'
            : r.situacaoCa === 'VIGENTE'
              ? 'ok'
              : 'muted';
      const imgCell =
        r.imagem !== '—' && /^https?:\/\//i.test(r.imagem)
          ? `<a href="${escapeHtml(r.imagem)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.imagem)}</a>`
          : escapeHtml(r.imagem);

      return `<tr>
        <td class="mono center">${r.itemNum}</td>
        <td class="mono">${escapeHtml(r.idEquipamento)}</td>
        <td class="mono bold">${escapeHtml(r.idCodigo)}</td>
        <td>${escapeHtml(r.descricao)}</td>
        <td>${escapeHtml(r.categoria)}</td>
        <td class="mono center">${escapeHtml(r.unidade)}</td>
        <td class="mono right bold">${r.saldo}</td>
        <td class="mono ${stockClass}">${escapeHtml(r.statusEstoque)}</td>
        <td class="mono right">${escapeHtml(r.ca)}</td>
        <td class="mono">${escapeHtml(r.validadeCa)}</td>
        <td class="mono ${caClass}">${escapeHtml(r.situacaoCa === 'N/A' ? 'N/A' : `${r.situacaoCa} (${r.prazoCaDias})`)}</td>
        <td class="mono">${escapeHtml(r.patrimonio)}</td>
        <td class="mono">${escapeHtml(r.fornecedor)}</td>
        <td class="mono url">${imgCell}</td>
        <td>${escapeHtml(r.observacao)}</td>
      </tr>`;
    })
    .join('');

  const movHtml =
    movements.length === 0
      ? ''
      : `<h2>Movimentações (${movements.length})</h2>
      <table>
        <thead>
          <tr><th>Data / Hora</th><th>Tipo</th><th>ID_CODIGO</th><th>Descrição</th><th class="right">Qtd</th><th class="right">Ant.</th><th class="right">Post.</th><th>Responsável</th><th>Motivo</th></tr>
        </thead>
        <tbody>
          ${movements
            .map(
              (m) => `<tr>
            <td class="mono">${escapeHtml(formatTimestamp(m.createdAt))}</td>
            <td class="mono bold">${escapeHtml(m.tipo)}</td>
            <td class="mono bold">${escapeHtml(m.idCodigo)}</td>
            <td>${escapeHtml(m.descricao)}</td>
            <td class="mono right">${m.quantidade}</td>
            <td class="mono right">${m.saldoAnterior}</td>
            <td class="mono right">${m.saldoPosterior}</td>
            <td>${escapeHtml(m.responsavel || '—')}</td>
            <td>${escapeHtml(m.motivo || '—')}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

  const colHtml =
    collaborators.length === 0
      ? ''
      : `<h2>Colaboradores Cadastrados (${collaborators.length})</h2>
      <table>
        <thead>
          <tr><th>Nome</th><th>Matrícula</th><th>Função</th><th>Equipe / Base</th><th>Telefone</th><th>Status</th></tr>
        </thead>
        <tbody>
          ${collaborators
            .map(
              (c) => `<tr>
            <td class="bold">${escapeHtml(c.nome)}</td>
            <td class="mono">${escapeHtml(c.matricula || '—')}</td>
            <td>${escapeHtml(c.funcao)}</td>
            <td>${escapeHtml(c.equipe || '—')}</td>
            <td class="mono">${escapeHtml(c.telefone || '—')}</td>
            <td class="mono">${escapeHtml(c.status)}</td>
          </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>R2T Ferramental — Planilha Completa (${dateTimeStr})</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    h1 { margin: 0; font-size: 18px; }
    h2 { margin: 22px 0 8px; font-size: 13px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    .sub { font-size: 11px; color: #475569; margin-top: 3px; }
    .kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; background: #f8fafc; padding: 8px 10px; }
    .kpi-label { font-size: 9px; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 16px; font-weight: 700; font-family: monospace; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: middle; }
    th { background: #e2e8f0; font-size: 10px; font-weight: 700; white-space: nowrap; }
    tr:nth-child(even) td { background: #f8fafc; }
    .mono { font-family: "Courier New", monospace; }
    .bold { font-weight: 700; }
    .right { text-align: right; }
    .center { text-align: center; }
    .danger { color: #b91c1c; font-weight: 700; }
    .warn { color: #b45309; font-weight: 700; }
    .ok { color: #047857; font-weight: 600; }
    .muted { color: #64748b; }
    .url { max-width: 220px; word-break: break-all; font-size: 9.5px; }
    @media print { body { padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>R2T Ferramental — Planilha Completa de Estoque e Detalhes</h1>
      <div class="sub">Almoxarifado Feira de Santana (R2T-AMOX.FSA) · Emitido em ${escapeHtml(dateTimeStr)}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:7px 14px;background:#0369a1;color:#fff;border:0;cursor:pointer;font-weight:600;">Imprimir / Salvar PDF</button>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Códigos (SKUs)</div><div class="kpi-val">${kpis.totalSkus}</div></div>
    <div class="kpi"><div class="kpi-label">Unidades</div><div class="kpi-val">${kpis.totalUnits}</div></div>
    <div class="kpi"><div class="kpi-label">Estoque Zerado</div><div class="kpi-val danger">${kpis.zeroStock}</div></div>
    <div class="kpi"><div class="kpi-label">Estoque Baixo</div><div class="kpi-val warn">${kpis.lowStock}</div></div>
    <div class="kpi"><div class="kpi-label">CAs Vencidos</div><div class="kpi-val danger">${kpis.expiredCa}</div></div>
    <div class="kpi"><div class="kpi-label">CAs a Vencer</div><div class="kpi-val warn">${kpis.expiringCa}</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th class="center">#</th>
        <th>ID_EQUIPAMENTO</th>
        <th>ID_CODIGO</th>
        <th>DESCRICAO</th>
        <th>CATEGORIA</th>
        <th class="center">UNID</th>
        <th class="right">SALDO</th>
        <th>STATUS ESTOQUE</th>
        <th class="right">CA</th>
        <th>VALIDADE CA</th>
        <th>SITUACAO CA</th>
        <th>PATRIMONIO</th>
        <th>FORNECEDOR</th>
        <th>IMAGEM</th>
        <th>OBSERVACAO</th>
      </tr>
    </thead>
    <tbody>${tableRows}</tbody>
  </table>
  ${movHtml}
  ${colHtml}
</body>
</html>`;

  return new Blob([html], { type: 'text/html;charset=utf-8;' });
}

// 5. JSON ESTRUTURADO COMPLETO (.json)
export function exportCompleteToJsonBlob(
  items: EquipmentItem[],
  movements: StockMovement[] = [],
  collaborators: Collaborator[] = []
): Blob {
  const payload = {
    sistema: 'R2T Ferramental',
    unidade: 'Almoxarifado Feira de Santana (R2T-AMOX.FSA)',
    emitidoEm: new Date().toISOString(),
    indicadores: computeKpis(items),
    equipamentos: buildDetailedExportRows(items),
    movimentacoes: movements.map((m) => ({
      ...m,
      dataHoraFormatada: formatTimestamp(m.createdAt),
    })),
    colaboradores: collaborators,
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
}

// 6. RELATÓRIO EM TEXTO COMPLETO (.txt)
export function exportCompleteToTxtBlob(
  items: EquipmentItem[],
  movements: StockMovement[] = [],
  collaborators: Collaborator[] = []
): Blob {
  const kpis = computeKpis(items);
  const rows = buildDetailedExportRows(items);
  const lines: string[] = [
    '================================================================================',
    'R2T FERRAMENTAL — PLANILHA COMPLETA DE ALMOXARIFADO (TODOS OS DETALHES)',
    `Unidade: Almoxarifado Feira de Santana (R2T-AMOX.FSA)`,
    `Emitido em: ${new Date().toLocaleString('pt-BR')}`,
    `Resumo: ${kpis.totalSkus} códigos | ${kpis.totalUnits} unidades | ${kpis.zeroStock} zerados | ${kpis.lowStock} baixos | ${kpis.expiredCa} CAs vencidos | ${kpis.expiringCa} CAs a vencer`,
    '================================================================================',
    '',
  ];

  for (const r of rows) {
    lines.push(
      `[${String(r.itemNum).padStart(3, '0')}] ${r.idCodigo} — ${r.descricao}`,
      `      ID_EQUIPAMENTO: ${r.idEquipamento} | Categoria: ${r.categoria} | Unidade: ${r.unidade} | Saldo: ${r.saldo} (${r.statusEstoque})`,
      `      CA: ${r.ca} | Validade CA: ${r.validadeCa} (${r.situacaoCa}${r.prazoCaDias !== '—' ? ` / ${r.prazoCaDias}` : ''})`,
      `      Patrimônio: ${r.patrimonio} | Fornecedor: ${r.fornecedor}`,
      `      Imagem: ${r.imagem}`,
      `      Observação: ${r.observacao}`,
      '--------------------------------------------------------------------------------'
    );
  }

  if (movements.length > 0) {
    lines.push('', `MOVIMENTAÇÕES REGISTRADAS (${movements.length}):`);
    for (const m of movements) {
      lines.push(
        `- ${formatTimestamp(m.createdAt)} | ${m.tipo} | ${m.idCodigo} (${m.descricao}) | Qtd: ${m.quantidade} | ${m.saldoAnterior} -> ${m.saldoPosterior} | Resp: ${m.responsavel || '—'} | Motivo: ${m.motivo || '—'}`
      );
    }
  }

  if (collaborators.length > 0) {
    lines.push('', `COLABORADORES CADASTRADOS (${collaborators.length}):`);
    for (const c of collaborators) {
      lines.push(
        `- ${c.nome} | Matrícula: ${c.matricula || '—'} | Função: ${c.funcao} | Equipe: ${c.equipe || '—'} | Tel: ${c.telefone || '—'} | Status: ${c.status}`
      );
    }
  }

  return new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/plain;charset=utf-8;',
  });
}
