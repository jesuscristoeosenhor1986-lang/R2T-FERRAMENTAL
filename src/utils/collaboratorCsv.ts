import * as XLSX from 'xlsx';
import {
  Collaborator,
  CollaboratorFormValues,
  CollaboratorStatus,
  FIELD_LIMITS,
} from '../types/inventory';

function normalizeHeader(raw: string): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function hasBinaryNoise(raw: string): boolean {
  if (!raw) return false;
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD\uFFFE\uFFFF]/.test(raw)) return true;
  if (raw.includes('de yyy') && raw.includes('[$')) return true;
  return false;
}

export function sanitizeCollaboratorText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\x00-\x1F\x7F-\x9F\uFFFD\uFFFE\uFFFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCorruptedCollaboratorField(val: string): boolean {
  if (!val) return false;
  if (hasBinaryNoise(val)) return true;
  if (/(?:\[\$|\byyyy\b|de yyy|yì™ÿ)/i.test(val)) return true;
  return false;
}

export function isCorruptedCollaborator(
  c: Pick<Collaborator, 'nome' | 'matricula' | 'funcao' | 'equipe' | 'telefone'>
): boolean {
  return (
    isCorruptedCollaboratorField(c.nome) ||
    isCorruptedCollaboratorField(c.matricula) ||
    isCorruptedCollaboratorField(c.funcao) ||
    isCorruptedCollaboratorField(c.equipe) ||
    isCorruptedCollaboratorField(c.telefone)
  );
}

function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
  const semi = (firstLines.match(/;/g) || []).length;
  const comma = (firstLines.match(/,/g) || []).length;
  const tab = (firstLines.match(/\t/g) || []).length;
  if (tab > semi && tab > comma) return '\t';
  return semi >= comma && semi > 0 ? ';' : ',';
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function normalizeStatus(raw: string): CollaboratorStatus {
  const upper = normalizeHeader(raw);
  if (upper.includes('AFAST')) return 'AFASTADO';
  if (upper.includes('DESLIG') || upper.includes('INATIV')) return 'DESLIGADO';
  return 'ATIVO';
}

const NOME_ALIASES = ['NOME COMPLETO', 'NOME', 'COLABORADOR', 'TECNICO', 'FUNCIONARIO'];
const MAT_ALIASES = [
  'MATRICULA',
  'MATRICULA / ID',
  'N MATRICULA',
  'NUM MATRICULA',
  'NO MATRICULA',
  'MATR',
  'MAT',
  'REGISTRO',
  'CHAPA',
  'RE',
  'CODIGO',
  'ID',
];
const FUNC_ALIASES = ['FUNCAO', 'CARGO', 'ATIVIDADE', 'OCUPACAO'];
const EQ_ALIASES = ['EQUIPE', 'BASE', 'SETOR', 'AREA', 'UNIDADE', 'DEPARTAMENTO'];
const TEL_ALIASES = ['TELEFONE', 'CELULAR', 'WHATSAPP', 'CONTATO', 'FONE'];
const STATUS_ALIASES = ['STATUS', 'SITUACAO'];

function matchesAliasWholeWord(header: string, alias: string): boolean {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:$|[^A-Z0-9])`).test(header);
}

function findColIdx(normalizedRow: string[], aliases: string[]): number {
  // 1) Exact match in alias priority order (so MATRICULA always beats ID/CODIGO/RE)
  for (const alias of aliases) {
    const idx = normalizedRow.findIndex((h) => h === alias);
    if (idx >= 0) return idx;
  }
  // 2) Whole-word match in alias priority order (prevents 'RE' matching ENDERECO or 'ID' matching UNIDADE/CIDADE)
  for (const alias of aliases) {
    const idx = normalizedRow.findIndex((h) => matchesAliasWholeWord(h, alias));
    if (idx >= 0) return idx;
  }
  // 3) Substring fallback only for longer unambiguous aliases (>= 4 chars)
  for (const alias of aliases) {
    if (alias.length < 4) continue;
    const idx = normalizedRow.findIndex((h) => h.includes(alias));
    if (idx >= 0) return idx;
  }
  return -1;
}

function normalizeMatriculaValue(raw: unknown): string {
  const text = sanitizeCollaboratorText(raw);
  if (!text) return '';
  // Remove accidental float suffix from Excel integer exports (e.g. "524578.0" -> "524578")
  if (/^\d+\.0+$/.test(text)) {
    return text.split('.')[0].slice(0, FIELD_LIMITS.matriculaMax);
  }
  // Remove accidental thousands separator from formatted numeric Excel cells (e.g. "524.578" -> "524578")
  if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) {
    return text.replace(/\./g, '').slice(0, FIELD_LIMITS.matriculaMax);
  }
  if (/^\d{1,3}(?:,\d{3})+$/.test(text)) {
    return text.replace(/,/g, '').slice(0, FIELD_LIMITS.matriculaMax);
  }
  return text.slice(0, FIELD_LIMITS.matriculaMax);
}

export function parseCollaboratorRows(rows: string[][]): CollaboratorFormValues[] {
  if (rows.length === 0) return [];

  let headerRowIndex = -1;
  let bestMatchScore = 0;

  const scanLimit = Math.min(rows.length, 10);
  for (let i = 0; i < scanLimit; i++) {
    const normalized = rows[i].map(normalizeHeader);
    let score = 0;
    if (findColIdx(normalized, NOME_ALIASES) >= 0) score += 2;
    if (findColIdx(normalized, MAT_ALIASES) >= 0) score += 1;
    if (findColIdx(normalized, FUNC_ALIASES) >= 0) score += 1;
    if (findColIdx(normalized, EQ_ALIASES) >= 0) score += 1;
    if (findColIdx(normalized, TEL_ALIASES) >= 0) score += 1;
    if (findColIdx(normalized, STATUS_ALIASES) >= 0) score += 1;
    if (score > bestMatchScore && score >= 2) {
      bestMatchScore = score;
      headerRowIndex = i;
    }
  }

  const hasHeader = headerRowIndex >= 0;
  const headerNormalized = hasHeader ? rows[headerRowIndex].map(normalizeHeader) : [];

  const idxNomeHeader = hasHeader ? findColIdx(headerNormalized, NOME_ALIASES) : -1;
  const idxMatHeader = hasHeader ? findColIdx(headerNormalized, MAT_ALIASES) : -1;
  const idxFuncHeader = hasHeader ? findColIdx(headerNormalized, FUNC_ALIASES) : -1;
  const idxEqHeader = hasHeader ? findColIdx(headerNormalized, EQ_ALIASES) : -1;
  const idxTelHeader = hasHeader ? findColIdx(headerNormalized, TEL_ALIASES) : -1;
  const idxStatusHeader = hasHeader ? findColIdx(headerNormalized, STATUS_ALIASES) : -1;

  const dataRows = hasHeader ? rows.slice(headerRowIndex + 1) : rows;
  const results: CollaboratorFormValues[] = [];

  for (const r of dataRows) {
    if (r.some((cell) => hasBinaryNoise(cell))) continue;

    let rawMat = '';
    let rawNome = '';
    let rawFunc = '';
    let rawEq = '';
    let rawTel = '';
    let rawStatus = '';

    if (hasHeader) {
      rawNome = idxNomeHeader >= 0 ? r[idxNomeHeader] || '' : '';
      rawMat = idxMatHeader >= 0 ? r[idxMatHeader] || '' : '';
      rawFunc = idxFuncHeader >= 0 ? r[idxFuncHeader] || '' : '';
      rawEq = idxEqHeader >= 0 ? r[idxEqHeader] || '' : '';
      rawTel = idxTelHeader >= 0 ? r[idxTelHeader] || '' : '';
      rawStatus = idxStatusHeader >= 0 ? r[idxStatusHeader] || '' : '';
    } else {
      const col0 = sanitizeCollaboratorText(r[0] || '');
      const col1 = sanitizeCollaboratorText(r[1] || '');
      const col0IsMat =
        col1.length >= 2 && (/^[0-9A-Z\-_/]{1,12}$/i.test(col0) || /^\d+$/.test(col0));
      if (col0IsMat) {
        rawMat = col0;
        rawNome = col1;
        rawFunc = r[2] || '';
        rawEq = r[3] || '';
        rawTel = r[4] || '';
        rawStatus = r[5] || '';
      } else {
        rawNome = col0;
        rawFunc = col1;
        rawEq = r[2] || '';
        rawTel = r[3] || '';
        rawStatus = r[4] || '';
      }
    }

    const cleanNome = sanitizeCollaboratorText(rawNome).slice(0, FIELD_LIMITS.nomeMax);
    if (cleanNome.length < 2) continue;
    if (!/[A-Za-zÀ-ÿ]/.test(cleanNome)) continue;

    const cleanMat = normalizeMatriculaValue(rawMat);
    const cleanFunc =
      sanitizeCollaboratorText(rawFunc).slice(0, FIELD_LIMITS.funcaoMax) || 'Técnico de Campo';
    const cleanEq = sanitizeCollaboratorText(rawEq).slice(0, FIELD_LIMITS.equipeMax);
    const cleanTel = sanitizeCollaboratorText(rawTel).slice(0, FIELD_LIMITS.telefoneMax);
    const cleanStatus = normalizeStatus(sanitizeCollaboratorText(rawStatus));

    results.push({
      nome: cleanNome,
      matricula: cleanMat,
      funcao: cleanFunc,
      equipe: cleanEq,
      telefone: cleanTel,
      status: cleanStatus,
    });
  }

  return results;
}

export function parseCollaboratorsCsv(csvText: string): CollaboratorFormValues[] {
  if (hasBinaryNoise(csvText)) {
    throw new Error(
      'Arquivo binário ou codificação inválida. Exporte como CSV (UTF-8) ou Excel (.xlsx).'
    );
  }
  const delimiter = detectDelimiter(csvText);
  const rows = parseDelimitedRows(csvText, delimiter);
  return parseCollaboratorRows(rows);
}

function decodeTextBufferSafely(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer);
  }

  // Heuristic UTF-16 without BOM
  const sampleLen = Math.min(bytes.length, 256);
  if (sampleLen >= 16) {
    let evenNulls = 0;
    let oddNulls = 0;
    for (let i = 0; i < sampleLen; i++) {
      if (bytes[i] === 0) {
        if (i % 2 === 0) evenNulls++;
        else oddNulls++;
      }
    }
    if (oddNulls > sampleLen * 0.2 && evenNulls < sampleLen * 0.05) {
      return new TextDecoder('utf-16le').decode(buffer);
    }
    if (evenNulls > sampleLen * 0.2 && oddNulls < sampleLen * 0.05) {
      return new TextDecoder('utf-16be').decode(buffer);
    }
  }

  let text = new TextDecoder('utf-8').decode(buffer);
  if (text.includes('\uFFFD')) {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  return text;
}

export function parseCollaboratorsFileBuffer(
  buffer: ArrayBuffer,
  filename = ''
): CollaboratorFormValues[] {
  const bytes = new Uint8Array(buffer);
  const lowerName = filename.toLowerCase();

  // PDF magic bytes (%PDF-)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    throw new Error(
      'Arquivo PDF não pode ser importado diretamente. Use um arquivo CSV ou Excel (.xlsx / .xls).'
    );
  }

  const isZip =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  const isOle2 =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;
  const isExcelExt = /\.(xlsx|xls|xlsm|xlsb|ods)$/i.test(lowerName);

  if (isZip || isOle2 || isExcelExt) {
    const wb = XLSX.read(buffer, { type: 'array' });
    if (!wb.SheetNames || wb.SheetNames.length === 0) {
      throw new Error('O arquivo Excel/ZIP selecionado não contém nenhuma planilha válida.');
    }
    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      const rangeRef = ws['!ref'];
      if (!rangeRef) continue;
      const range = XLSX.utils.decode_range(rangeRef);
      const stringRows: string[][] = [];

      for (let r = range.s.r; r <= range.e.r; r++) {
        const row: string[] = [];
        for (let c = range.s.c; c <= range.e.c; c++) {
          const addr = XLSX.utils.encode_cell({ r, c });
          const cell = ws[addr] as XLSX.CellObject | undefined;
          if (!cell || cell.v === undefined || cell.v === null) {
            row.push('');
            continue;
          }
          if (cell.t === 'n' && typeof cell.v === 'number') {
            const formatted = typeof cell.w === 'string' ? cell.w.trim() : '';
            // Preserve leading-zero numeric formats (e.g. "005245")
            if (/^0\d+$/.test(formatted)) {
              row.push(formatted);
            } else if (Number.isInteger(cell.v) && Number.isSafeInteger(cell.v)) {
              // Exact integer string avoids thousands dots (524.578) and scientific notation (5.24578E+05)
              row.push(String(cell.v));
            } else {
              row.push(sanitizeCollaboratorText(formatted || cell.v));
            }
          } else {
            row.push(sanitizeCollaboratorText(cell.w !== undefined ? cell.w : cell.v));
          }
        }
        if (row.some((v) => v !== '')) stringRows.push(row);
      }

      const parsed = parseCollaboratorRows(stringRows);
      if (parsed.length > 0) return parsed;
    }
    return [];
  }

  const text = decodeTextBufferSafely(buffer);
  return parseCollaboratorsCsv(text);
}

function escapeCsvCell(val: string): string {
  if (val.includes('"') || val.includes(';') || val.includes('\n') || val.includes('\r')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportCollaboratorsToCsv(collaborators: Collaborator[]): string {
  const header = ['MATRICULA', 'NOME', 'FUNCAO', 'EQUIPE', 'TELEFONE', 'STATUS'].join(';');
  const lines = collaborators.map((c) =>
    [
      escapeCsvCell(sanitizeCollaboratorText(c.matricula)),
      escapeCsvCell(sanitizeCollaboratorText(c.nome)),
      escapeCsvCell(sanitizeCollaboratorText(c.funcao)),
      escapeCsvCell(sanitizeCollaboratorText(c.equipe)),
      escapeCsvCell(sanitizeCollaboratorText(c.telefone)),
      escapeCsvCell(c.status || 'ATIVO'),
    ].join(';')
  );
  return '\uFEFF' + [header, ...lines].join('\r\n');
}

export function exportCollaboratorsToXlsxBlob(collaborators: Collaborator[]): Blob {
  const headers = ['MATRICULA', 'NOME COMPLETO', 'FUNCAO', 'EQUIPE', 'TELEFONE', 'STATUS'];
  const rows = collaborators.map((c) => [
    sanitizeCollaboratorText(c.matricula),
    sanitizeCollaboratorText(c.nome),
    sanitizeCollaboratorText(c.funcao) || 'Técnico de Campo',
    sanitizeCollaboratorText(c.equipe),
    sanitizeCollaboratorText(c.telefone),
    c.status || 'ATIVO',
  ]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 36 },
    { wch: 28 },
    { wch: 26 },
    { wch: 18 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Colaboradores');

  const out = XLSX.write(wb, {
    bookType: 'xlsx',
    type: 'array',
    compression: true,
  }) as ArrayBuffer;

  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function buildCollaboratorCsvTemplate(): string {
  const header = ['MATRICULA', 'NOME', 'FUNCAO', 'EQUIPE', 'TELEFONE', 'STATUS'].join(';');
  const sample = [
    '1001',
    'JOAO SILVA SANTOS',
    'Técnico de Campo',
    'Equipe A - Feira de Santana',
    '(75) 99999-0000',
    'ATIVO',
  ].join(';');
  return '\uFEFF' + [header, sample].join('\r\n');
}
