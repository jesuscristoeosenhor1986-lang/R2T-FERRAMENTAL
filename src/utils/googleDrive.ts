import { EquipmentItem } from '../types/inventory';
import { ItemReplenishmentMetric } from './inventoryMetrics';
import { COMPLETE_HEADERS, buildDetailedSheetRows } from './xlsxExport';

export const DRIVE_FOLDER_NAME = 'R2T Ferramental - Almoxarifado';
export const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export type DriveFileKind = 'gsheet' | 'xlsx';

export interface LinkedDriveFile {
  id: string;
  name: string;
  webViewLink: string;
  kind: DriveFileKind;
  sheetName?: string;
  lastSyncedAt?: string;
  rowCount?: number;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  modifiedTime?: string;
  kind: DriveFileKind;
}

export class DriveAuthError extends Error {
  constructor(message = 'Sessão do Google Drive expirada. Conecte novamente para continuar.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

const DRIVE_LINK_KEY_PREFIX = 'r2t_drive_link_v1_';

export function loadSavedDriveLink(uid: string): LinkedDriveFile | null {
  try {
    const raw = window.localStorage.getItem(`${DRIVE_LINK_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LinkedDriveFile>;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id.trim()) return null;
    return {
      id: parsed.id,
      name: String(parsed.name || 'Planilha R2T'),
      webViewLink: String(
        parsed.webViewLink || `https://docs.google.com/spreadsheets/d/${parsed.id}/edit`
      ),
      kind: parsed.kind === 'xlsx' ? 'xlsx' : 'gsheet',
      sheetName: parsed.sheetName ? String(parsed.sheetName) : undefined,
      lastSyncedAt: parsed.lastSyncedAt ? String(parsed.lastSyncedAt) : undefined,
      rowCount: typeof parsed.rowCount === 'number' ? parsed.rowCount : undefined,
    };
  } catch {
    return null;
  }
}

export function saveDriveLink(uid: string, link: LinkedDriveFile): void {
  try {
    // Only non-sensitive file metadata is stored — never OAuth tokens.
    window.localStorage.setItem(`${DRIVE_LINK_KEY_PREFIX}${uid}`, JSON.stringify(link));
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedDriveLink(uid: string): void {
  try {
    window.localStorage.removeItem(`${DRIVE_LINK_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
  if (fileMatch?.[1]) return fileMatch[1];
  const idParam = trimmed.match(/[?&]id=([a-zA-Z0-9-_]+)/);
  if (idParam?.[1]) return idParam[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

async function apiFetch(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    let detail = '';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      detail = json?.error?.message || '';
    } catch {
      try {
        detail = await res.text();
      } catch {
        detail = '';
      }
    }
    if (res.status === 403) {
      throw new Error(
        detail
          ? `Permissão negada no Google Drive/Sheets: ${detail}`
          : 'Permissão negada para acessar este arquivo no Google Drive. Verifique se a conta conectada possui acesso.'
      );
    }
    if (res.status === 404) {
      throw new Error(
        'Arquivo ou planilha não encontrada no Google Drive. Verifique o link ou ID informado.'
      );
    }
    throw new Error(
      detail
        ? `Erro na API do Google (${res.status}): ${detail}`
        : `Falha ao comunicar com o Google Drive (${res.status}).`
    );
  }

  return res;
}

export async function ensureAppDriveFolder(token: string): Promise<string | null> {
  try {
    const query = `name='${DRIVE_FOLDER_NAME}' and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`;
    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name)&pageSize=5`;
    const listRes = await apiFetch(listUrl, token);
    const listJson = (await listRes.json()) as { files?: { id: string; name: string }[] };
    if (listJson.files && listJson.files.length > 0) {
      return listJson.files[0].id;
    }

    const createRes = await apiFetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name',
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: DRIVE_FOLDER_MIME,
        }),
      }
    );
    const created = (await createRes.json()) as { id?: string };
    return created.id || null;
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
    return null;
  }
}

export async function listAppDriveFiles(token: string): Promise<DriveFileSummary[]> {
  const query = `trashed=false and (mimeType='${GOOGLE_SHEET_MIME}' or mimeType='${XLSX_MIME}')`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name,mimeType,webViewLink,modifiedTime)`;
  const res = await apiFetch(url, token);
  const data = (await res.json()) as {
    files?: {
      id: string;
      name: string;
      mimeType: string;
      webViewLink?: string;
      modifiedTime?: string;
    }[];
  };
  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    webViewLink:
      f.webViewLink || `https://docs.google.com/spreadsheets/d/${f.id}/edit`,
    modifiedTime: f.modifiedTime,
    kind: f.mimeType === XLSX_MIME ? 'xlsx' : 'gsheet',
  }));
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetId: number;
  sheetTitle: string;
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,index)`;
  const res = await apiFetch(url, token);
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string; index?: number } }[];
  };
  const sheets = data.sheets || [];
  if (sheets.length === 0 || !sheets[0].properties?.title) {
    throw new Error('A planilha selecionada não possui nenhuma aba válida.');
  }
  const preferred =
    sheets.find(
      (s) => s.properties?.title?.toLowerCase() === 'planilha completa'
    ) || sheets[0];
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Planilha Google',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetId: preferred.properties?.sheetId ?? 0,
    sheetTitle: preferred.properties?.title || 'Planilha1',
  };
}

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export function buildSpreadsheetValues(
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): (string | number)[][] {
  const rows = buildDetailedSheetRows(items, metricsByItemId);
  return [Array.from(COMPLETE_HEADERS), ...rows];
}

export async function createGoogleSheetInDrive(
  token: string,
  title: string,
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): Promise<LinkedDriveFile> {
  const cleanTitle = title.trim() || 'R2T_PLANILHA_COMPLETA_FEIRA_DE_SANTANA';
  const values = buildSpreadsheetValues(items, metricsByItemId);
  const colCount = COMPLETE_HEADERS.length;
  const rowCount = Math.max(values.length + 20, 100);

  const createRes = await apiFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: {
          title: cleanTitle,
          locale: 'pt_BR',
        },
        sheets: [
          {
            properties: {
              title: 'Planilha Completa',
              gridProperties: {
                rowCount,
                columnCount: colCount,
                frozenRowCount: 1,
              },
            },
          },
        ],
      }),
    }
  );

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  const spreadsheetId = created.spreadsheetId;
  const sheetTitle = created.sheets?.[0]?.properties?.title || 'Planilha Completa';
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  const range = `${escapeA1SheetName(sheetTitle)}!A1`;

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  // Best-effort styling for header row and auto-filter
  try {
    await apiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId,
                  startRowIndex: 0,
                  endRowIndex: 1,
                  startColumnIndex: 0,
                  endColumnIndex: colCount,
                },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.059, green: 0.09, blue: 0.165 },
                    textFormat: {
                      bold: true,
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                      fontSize: 10,
                    },
                    horizontalAlignment: 'LEFT',
                    verticalAlignment: 'MIDDLE',
                  },
                },
                fields:
                  'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
              },
            },
            {
              setBasicFilter: {
                filter: {
                  range: {
                    sheetId,
                    startRowIndex: 0,
                    endRowIndex: values.length,
                    startColumnIndex: 0,
                    endColumnIndex: colCount,
                  },
                },
              },
            },
          ],
        }),
      }
    );
  } catch {
    // Non-fatal formatting failure
  }

  // Best-effort: organize inside dedicated R2T folder
  try {
    const folderId = await ensureAppDriveFolder(token);
    if (folderId) {
      await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          spreadsheetId
        )}?addParents=${encodeURIComponent(folderId)}&fields=id`,
        token,
        { method: 'PATCH' }
      );
    }
  } catch {
    // Keep file in Drive root if moving fails
  }

  return {
    id: spreadsheetId,
    name: created.properties?.title || cleanTitle,
    webViewLink:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    kind: 'gsheet',
    sheetName: sheetTitle,
    lastSyncedAt: new Date().toISOString(),
    rowCount: items.length,
  };
}

export async function syncToExistingGoogleSheet(
  token: string,
  spreadsheetId: string,
  items: EquipmentItem[],
  metricsByItemId?: Map<string, ItemReplenishmentMetric>
): Promise<LinkedDriveFile> {
  const meta = await getSpreadsheetMetadata(token, spreadsheetId);
  const sheetRef = escapeA1SheetName(meta.sheetTitle);
  const values = buildSpreadsheetValues(items, metricsByItemId);

  // Clear existing range first so removed rows don't linger
  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(sheetRef)}:clear`,
    token,
    { method: 'POST' }
  );

  await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${sheetRef}!A1`)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  return {
    id: meta.spreadsheetId,
    name: meta.title,
    webViewLink: meta.spreadsheetUrl,
    kind: 'gsheet',
    sheetName: meta.sheetTitle,
    lastSyncedAt: new Date().toISOString(),
    rowCount: items.length,
  };
}

export async function uploadXlsxToDrive(
  token: string,
  filename: string,
  xlsxBlob: Blob,
  rowCount: number,
  existingFileId?: string
): Promise<LinkedDriveFile> {
  const finalName = filename.toLowerCase().endsWith('.xlsx')
    ? filename
    : `${filename}.xlsx`;

  const metadata: Record<string, unknown> = {
    name: finalName,
    mimeType: XLSX_MIME,
  };

  if (!existingFileId) {
    const folderId = await ensureAppDriveFolder(token);
    if (folderId) {
      metadata.parents = [folderId];
    }
  }

  const boundary = `r2t_boundary_${Date.now().toString(16)}`;
  const preamble =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${XLSX_MIME}\r\n\r\n`;
  const epilogue = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([preamble, xlsxBlob, epilogue], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        existingFileId
      )}?uploadType=multipart&fields=id,name,webViewLink,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,modifiedTime';

  const res = await apiFetch(url, token, {
    method: existingFileId ? 'PATCH' : 'POST',
    body: bodyBlob,
  });

  const file = (await res.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
    modifiedTime?: string;
  };

  return {
    id: file.id,
    name: file.name || finalName,
    webViewLink:
      file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    kind: 'xlsx',
    lastSyncedAt: file.modifiedTime || new Date().toISOString(),
    rowCount,
  };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function readGoogleSheetAsCsv(
  token: string,
  spreadsheetId: string
): Promise<{ csvText: string; rowCount: number; meta: SpreadsheetMetadata }> {
  const meta = await getSpreadsheetMetadata(token, spreadsheetId);
  const range = escapeA1SheetName(meta.sheetTitle);
  const res = await apiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`,
    token
  );
  const data = (await res.json()) as { values?: string[][] };
  const rows = data.values || [];
  if (rows.length === 0) {
    throw new Error(`A aba "${meta.sheetTitle}" está vazia.`);
  }
  const csvText = rows
    .map((row) => row.map((cell) => escapeCsvCell(String(cell ?? ''))).join(','))
    .join('\n');

  return {
    csvText,
    rowCount: Math.max(0, rows.length - 1),
    meta,
  };
}
