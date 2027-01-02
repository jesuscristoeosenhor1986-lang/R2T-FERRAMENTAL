import { EquipmentFormValues, EquipmentItem, InventoryCategory } from '../types/inventory';
import {
  analyzeProductImageWithFirebaseAi,
  isFirebaseAiLogicConfigured,
  isFirebaseAiLogicSetupError,
} from './firebaseAiOcr';
import { suggestNextCodeForCategory } from './inventoryHelpers';

export { suggestNextCodeForCategory, isFirebaseAiLogicSetupError };

export type OcrConfidence = 'ALTA' | 'MEDIA' | 'BAIXA';

export interface ProductOcrResult {
  descricao: string;
  categoriaSugerida: Exclude<InventoryCategory, 'TODOS'>;
  unidade: string;
  quantidade: number;
  ca: string;
  validadeCa: string;
  fornecedor: string;
  idEquipamento: string;
  observacao: string;
  textoBruto: string;
  confianca: OcrConfidence;
  resumoIdentificacao: string;
}

/**
 * Finds the most likely existing item in the catalog matching the OCR result
 * (by CA number, equipment/barcode code, or strong description overlap).
 */
export function findSimilarCatalogItem(
  ocr: ProductOcrResult,
  items: EquipmentItem[]
): EquipmentItem | null {
  const caClean = ocr.ca.replace(/\D/g, '');
  if (caClean.length >= 4) {
    const exactCa = items.find((item) => item.ca.replace(/\D/g, '') === caClean);
    if (exactCa) return exactCa;
  }

  const refClean = ocr.idEquipamento.trim().toUpperCase();
  if (refClean.length >= 4) {
    const exactRef = items.find(
      (item) =>
        item.idEquipamento.trim().toUpperCase() === refClean ||
        item.idCodigo.trim().toUpperCase() === refClean
    );
    if (exactRef) return exactRef;
  }

  const normalizeTokens = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !['COM', 'PARA', 'POR', 'SEM', 'TAM', 'TIPO', 'USO', 'DE', 'DA', 'DO'].includes(t));

  const targetTokens = normalizeTokens(ocr.descricao);
  if (targetTokens.length < 2) return null;

  let bestItem: EquipmentItem | null = null;
  let bestScore = 0;

  for (const item of items) {
    const itemTokens = normalizeTokens(item.descricao);
    if (itemTokens.length === 0) continue;
    const itemSet = new Set(itemTokens);
    const hits = targetTokens.filter((t) => itemSet.has(t)).length;
    const score = hits / Math.min(targetTokens.length, itemTokens.length);
    if (hits >= 2 && score >= 0.65 && score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

/**
 * Compresses and resizes an image file or data URL on the client side to optimize
 * OCR upload speed while preserving sharp label text readability (max 1600px).
 */
export async function compressImageForOcr(
  source: Blob | File | string,
  maxDimension = 1600,
  quality = 0.86
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const imageUrl =
    typeof source === 'string' ? source : URL.createObjectURL(source);
  const shouldRevoke = typeof source !== 'string';

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível carregar a imagem selecionada.'));
      el.src = imageUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('Dimensões inválidas da imagem.');
    }

    const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas indisponível neste navegador.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);
    const base64 = dataUrl.split(',')[1] || '';

    return { dataUrl, base64, mimeType };
  } finally {
    if (shouldRevoke) {
      URL.revokeObjectURL(imageUrl);
    }
  }
}

async function analyzeProductImageServerFallback(params: {
  imageBase64: string;
  mimeType: string;
  hint?: string;
}): Promise<ProductOcrResult> {
  const response = await fetch('/api/ocr-product', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      hint: params.hint,
    }),
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Erro HTTP ${response.status} ao analisar a imagem.`;
    throw Object.assign(new Error(errMsg), {
      httpStatus: response.status,
      hasServerJson: Boolean(payload),
    });
  }

  if (!payload || typeof payload !== 'object') {
    throw Object.assign(new Error('Resposta inválida do servidor de OCR.'), {
      httpStatus: response.status,
      hasServerJson: false,
    });
  }

  return payload as ProductOcrResult;
}

/**
 * Executes product OCR using Firebase AI Logic first (no API key or login required,
 * works directly on static hosts such as Vercel), with transparent fallback to
 * the backend /api/ocr-product route when available.
 */
export async function analyzeProductImageOcr(params: {
  imageBase64: string;
  mimeType: string;
  hint?: string;
}): Promise<ProductOcrResult> {
  let firebaseError: Error | null = null;

  if (isFirebaseAiLogicConfigured()) {
    try {
      return await analyzeProductImageWithFirebaseAi(params);
    } catch (err) {
      firebaseError =
        err instanceof Error
          ? err
          : new Error('Falha ao consultar o Firebase AI Logic.');
    }
  }

  try {
    return await analyzeProductImageServerFallback(params);
  } catch (serverErr) {
    const hasServerJson =
      typeof serverErr === 'object' &&
      serverErr !== null &&
      'hasServerJson' in serverErr &&
      Boolean((serverErr as { hasServerJson?: boolean }).hasServerJson);
    const httpStatus =
      typeof serverErr === 'object' &&
      serverErr !== null &&
      'httpStatus' in serverErr
        ? Number((serverErr as { httpStatus?: number }).httpStatus)
        : 0;

    // On static hosts (e.g. Vercel), /api/ocr-product returns 404/405 HTML without JSON.
    // Surface the actionable Firebase AI Logic message first so the user knows how to resolve it.
    if (firebaseError && (!hasServerJson || httpStatus === 404 || httpStatus === 405)) {
      throw firebaseError;
    }

    if (serverErr instanceof Error) {
      throw serverErr;
    }
    throw firebaseError || new Error('Não foi possível analisar a imagem no momento.');
  }
}

export interface OcrFieldSelection {
  idCodigo: boolean;
  descricao: boolean;
  unidade: boolean;
  saldo: boolean;
  ca: boolean;
  validadeCa: boolean;
  fornecedor: boolean;
  idEquipamento: boolean;
  observacao: boolean;
}

export function buildPrefillFromOcr(
  ocr: ProductOcrResult,
  suggestedCode: string,
  selection: OcrFieldSelection,
  editedDescricao?: string
): Partial<EquipmentFormValues> {
  const prefill: Partial<EquipmentFormValues> = {};
  if (selection.idCodigo && suggestedCode.trim()) {
    prefill.idCodigo = suggestedCode.trim().toUpperCase();
  }
  const finalDesc = (editedDescricao ?? ocr.descricao).trim().toUpperCase();
  if (selection.descricao && finalDesc) {
    prefill.descricao = finalDesc;
  }
  if (selection.unidade && ocr.unidade.trim()) {
    prefill.unidade = ocr.unidade.trim().toUpperCase();
  }
  if (selection.saldo && Number.isFinite(ocr.quantidade) && ocr.quantidade >= 0) {
    prefill.saldo = Math.round(ocr.quantidade);
  }
  if (selection.ca && ocr.ca.trim()) {
    prefill.ca = ocr.ca.trim();
  }
  if (selection.validadeCa && ocr.validadeCa.trim()) {
    prefill.validadeCa = ocr.validadeCa.trim();
  }
  if (selection.fornecedor && ocr.fornecedor.trim()) {
    prefill.fornecedor = ocr.fornecedor.trim().toUpperCase();
  }
  if (selection.idEquipamento && ocr.idEquipamento.trim()) {
    prefill.idEquipamento = ocr.idEquipamento.trim().toUpperCase();
  }
  if (selection.observacao && ocr.observacao.trim()) {
    prefill.observacao = ocr.observacao.trim();
  }
  return prefill;
}
