import {
  AI,
  GoogleAIBackend,
  Schema,
  getAI,
  getGenerativeModel,
} from 'firebase/ai';
import { InventoryCategory } from '../types/inventory';
import { getFirebaseApp, isGoogleDriveConfigured } from './googleAuth';

export interface FirebaseOcrResult {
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
  confianca: 'ALTA' | 'MEDIA' | 'BAIXA';
  resumoIdentificacao: string;
}

const OCR_SYSTEM_INSTRUCTION = `Você é um especialista em OCR avançado e catalogação de almoxarifado industrial / telecomunicações (R2 Telecomunicações — R2T-AMOX.FSA, Feira de Santana/BA).

Sua tarefa é ler TODO o texto visível na imagem (rótulos, embalagens, caixas, etiquetas térmicas, notas fiscais, gravações em EPIs, selos de C.A., códigos de barra, placas metálicas, manuais) com máxima precisão e identificar automaticamente os dados estruturados do produto para preencher o cadastro de estoque.

Regras rigorosas de extração:
1. "descricao": Nome completo e padronizado do produto em MAIÚSCULAS em português. Inclua tipo do item + especificação principal + marca/modelo + tamanho/tensão/cor quando claramente visíveis na imagem (ex.: "LUVA DE SEGURANÇA VAQUETA CANO CURTO TAM G", "CAPACETE DE SEGURANÇA ABA FRONTAL CLASSE B BRANCO 3M", "BOTINA DE SEGURANÇA BIDENSIDADE BICO COMPOSITE Nº 42"). Nunca invente dados que não estejam na imagem. Se houver texto parcial, transcreva o nome mais claro possível.
2. "categoriaSugerida": Classifique exatamente em UMA das opções:
   - "EPI" (capacete, luva, óculos, protetor auricular, respirador, máscara, cinto paraquedista, talabarte, trava-queda, avental, manga isolante, uniforme antichama/NR10)
   - "EPC" (cone, fita zebrada, pedestal, placa de sinalização, bandeira, conjunto de aterramento, bastão isolante, detector de tensão, banqueta isolante)
   - "CALCADOS" (bota, botina, sapato de segurança, caneleira, perneira)
   - "ESCADAS" (escada extensível, escada de fibra, degrau, suporte de escada)
   - "IDENTIFICACAO" (logotipo, adesivo, etiqueta, placa de patrimônio, crachá)
   - "FERRAMENTAL" (alicate, chave, martelo, furadeira, parafusadeira, multímetro, escova, fita isolante, cadeado, ferramenta em geral, acessórios)
3. "unidade": Escolha a sigla mais apropriada em MAIÚSCULAS ("PÇ", "PR", "UN", "CX", "RL", "KT", "JG", "MT", "LT", "KG"). Use "PR" para pares (luvas, botinas, botas, perneiras, protetor auricular em par quando indicado), "CX" se for caixa fechada, "RL" para rolo, "KT" para kit, "JG" para jogo, "PÇ" ou "UN" para peças unitárias.
4. "quantidade": Número inteiro positivo apenas se a quantidade estiver explicitamente escrita na embalagem/etiqueta/nota (ex.: "QTD: 10", "CONTÉM 100 UN", "12 PARES"). Caso contrário retorne 1.
5. "ca": Apenas os números do Certificado de Aprovação (ex.: "38760") se aparecer "CA", "C.A.", "C.A:" ou número de CA do MTE/Brasil na imagem. Se não houver CA visível, retorne string vazia "".
6. "validadeCa": Data de validade do CA no formato "DD/MM/AAAA" se claramente visível (ex.: "30/10/2030"). Converta "MM/AAAA" ou "OUT/2030" para o último dia do mês se necessário, ou deixe "" se não houver data de validade do CA.
7. "fornecedor": Nome da marca ou fabricante/fornecedor em MAIÚSCULAS se visível (ex.: "3M", "VONDER", "MARLUVAS", "BRACOL", "DANNY", "MSA", "DELTA PLUS"). Caso contrário "".
8. "idEquipamento": Referência, part number, modelo, código do fabricante ou código de barras EAN-13/EAN-8/CODE128 visível (somente o código mais útil, ex.: "7891234567890" ou "REF-402"). Caso contrário "".
9. "observacao": Informações técnicas adicionais curtas e úteis lidas na imagem (ex.: tamanho, lote, série, norma NBR/EN/ANSI, tensão de isolação, data de fabricação/validade do produto, cor). Separe por " | ". Caso contrário "".
10. "textoBruto": Transcrição literal dos principais textos encontrados na imagem pelo OCR, preservando linhas.
11. "confianca": "ALTA" (texto nítido e produto inequivocamente identificado), "MEDIA" (leitura parcial ou reflexo leve, mas produto identificado) ou "BAIXA" (imagem borrada, escura ou pouco texto).
12. "resumoIdentificacao": Frase curta em português (máx 140 caracteres) explicando o que foi identificado na foto.

Se a imagem NÃO contiver nenhum produto, etiqueta ou texto legível, retorne "descricao" vazia "", "confianca": "BAIXA" e explique em "resumoIdentificacao".`;

const OCR_FIREBASE_SCHEMA = Schema.object({
  properties: {
    descricao: Schema.string({
      description: 'Nome completo e padronizado do produto em MAIÚSCULAS.',
    }),
    categoriaSugerida: Schema.enumString({
      enum: ['EPI', 'EPC', 'CALCADOS', 'FERRAMENTAL', 'ESCADAS', 'IDENTIFICACAO'],
    }),
    unidade: Schema.string({
      description: 'Sigla da unidade de medida (PÇ, PR, UN, CX, RL, KT, JG, MT, LT, KG).',
    }),
    quantidade: Schema.integer({
      description: 'Quantidade identificada na embalagem/etiqueta/nota ou 1.',
    }),
    ca: Schema.string({
      description: 'Número do Certificado de Aprovação (apenas dígitos) ou vazio.',
    }),
    validadeCa: Schema.string({
      description: 'Data de validade do CA no formato DD/MM/AAAA ou vazio.',
    }),
    fornecedor: Schema.string({
      description: 'Marca, fabricante ou fornecedor em MAIÚSCULAS ou vazio.',
    }),
    idEquipamento: Schema.string({
      description: 'Modelo, referência, SKU ou código de barras EAN visível ou vazio.',
    }),
    observacao: Schema.string({
      description: 'Especificações extras (tamanho, norma, lote, tensão, cor) ou vazio.',
    }),
    textoBruto: Schema.string({
      description: 'Texto bruto extraído da imagem via OCR.',
    }),
    confianca: Schema.enumString({
      enum: ['ALTA', 'MEDIA', 'BAIXA'],
    }),
    resumoIdentificacao: Schema.string({
      description: 'Resumo curto do que foi identificado.',
    }),
  },
});

const VALID_CATEGORIES = new Set<Exclude<InventoryCategory, 'TODOS'>>([
  'EPI',
  'EPC',
  'CALCADOS',
  'FERRAMENTAL',
  'ESCADAS',
  'IDENTIFICACAO',
]);

const VALID_CONFIDENCE = new Set<'ALTA' | 'MEDIA' | 'BAIXA'>([
  'ALTA',
  'MEDIA',
  'BAIXA',
]);

let cachedAiInstance: AI | null = null;

function getFirebaseAiInstance(): AI {
  if (!cachedAiInstance) {
    const app = getFirebaseApp();
    cachedAiInstance = getAI(app, { backend: new GoogleAIBackend() });
  }
  return cachedAiInstance;
}

export function isFirebaseAiLogicConfigured(): boolean {
  return isGoogleDriveConfigured();
}

export function isFirebaseAiLogicSetupError(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('firebase ai logic') ||
    lower.includes('gemini developer api') ||
    lower.includes('api-not-enabled') ||
    lower.includes('firebasevertexai') ||
    lower.includes('generativelanguage') ||
    lower.includes('service_disabled') ||
    lower.includes('not been used in project') ||
    lower.includes('it is disabled')
  );
}

function normalizeBrDate(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const matchFull = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cleaned);
  if (matchFull) {
    const day = Number(matchFull[1]);
    const month = Number(matchFull[2]);
    const year = Number(matchFull[3]);
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      year >= 1990 &&
      year <= 2100
    ) {
      return cleaned;
    }
  }
  const matchIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (matchIso) {
    return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
  }
  return '';
}

function parseJsonSafe(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('O Firebase AI Logic retornou uma resposta vazia.');
  }
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Não foi possível interpretar o retorno estruturado do OCR.');
  }
}

export function normalizeOcrPayload(parsed: Record<string, unknown>): FirebaseOcrResult {
  const rawCategory = String(parsed.categoriaSugerida || 'FERRAMENTAL').toUpperCase();
  const rawConfidence = String(parsed.confianca || 'MEDIA').toUpperCase();
  const rawQty = Number(parsed.quantidade);

  return {
    descricao: String(parsed.descricao || '').trim().toUpperCase().slice(0, 240),
    categoriaSugerida: VALID_CATEGORIES.has(
      rawCategory as Exclude<InventoryCategory, 'TODOS'>
    )
      ? (rawCategory as Exclude<InventoryCategory, 'TODOS'>)
      : 'FERRAMENTAL',
    unidade:
      String(parsed.unidade || 'PÇ')
        .trim()
        .toUpperCase()
        .slice(0, 20) || 'PÇ',
    quantidade:
      Number.isFinite(rawQty) && rawQty > 0
        ? Math.min(1000000, Math.round(rawQty))
        : 1,
    ca: String(parsed.ca || '')
      .replace(/[^\d]/g, '')
      .slice(0, 40),
    validadeCa: normalizeBrDate(String(parsed.validadeCa || '')).slice(0, 20),
    fornecedor: String(parsed.fornecedor || '').trim().toUpperCase().slice(0, 80),
    idEquipamento: String(parsed.idEquipamento || '').trim().toUpperCase().slice(0, 60),
    observacao: String(parsed.observacao || '').trim().slice(0, 500),
    textoBruto: String(parsed.textoBruto || '').trim().slice(0, 4000),
    confianca: VALID_CONFIDENCE.has(rawConfidence as 'ALTA' | 'MEDIA' | 'BAIXA')
      ? (rawConfidence as 'ALTA' | 'MEDIA' | 'BAIXA')
      : 'MEDIA',
    resumoIdentificacao: String(parsed.resumoIdentificacao || '').trim().slice(0, 240),
  };
}

export function formatFirebaseAiOcrError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api-not-enabled') ||
    lower.includes('service_disabled') ||
    lower.includes('not been used in project') ||
    lower.includes('it is disabled') ||
    lower.includes('firebasevertexai')
  ) {
    return 'O Firebase AI Logic (Gemini Developer API) ainda não está ativado neste projeto. Clique em "Abrir Firebase AI Logic" para ativar em 1 clique (sem chave API e sem login).';
  }
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'Limite momentâneo de requisições do Firebase AI Logic atingido. Aguarde alguns segundos e tente novamente.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Falha de conexão ao consultar o Firebase AI Logic. Verifique sua internet e tente novamente.';
  }
  return raw || 'Não foi possível concluir a leitura OCR via Firebase AI Logic.';
}

/**
 * Runs structured product OCR directly in the browser via Firebase AI Logic
 * (GoogleAIBackend + gemini-2.5-flash). Works on static hosts like Vercel
 * without GEMINI_API_KEY and without requiring user sign-in.
 */
export async function analyzeProductImageWithFirebaseAi(params: {
  imageBase64: string;
  mimeType: string;
  hint?: string;
}): Promise<FirebaseOcrResult> {
  if (!isFirebaseAiLogicConfigured()) {
    throw new Error('Firebase AI Logic indisponível neste ambiente.');
  }

  let cleanBase64 = params.imageBase64.trim();
  let mimeType = (params.mimeType || 'image/jpeg').trim().toLowerCase();

  const dataUrlMatch = /^data:([a-z0-9/+-]+);base64,(.+)$/i.exec(cleanBase64);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    cleanBase64 = dataUrlMatch[2];
  }
  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }
  cleanBase64 = cleanBase64.replace(/\s+/g, '');

  const userPrompt = params.hint?.trim()
    ? `Execute leitura OCR avançada nesta imagem de produto/EPI/ferramenta e preencha os campos do cadastro. Dica opcional do operador: ${params.hint.trim().slice(0, 200)}`
    : 'Execute leitura OCR avançada nesta imagem de produto/EPI/ferramenta, identifique o nome exato do produto e preencha os campos do cadastro de estoque.';

  const ai = getFirebaseAiInstance();
  const model = getGenerativeModel(ai, {
    model: 'gemini-2.5-flash',
    systemInstruction: OCR_SYSTEM_INSTRUCTION,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: OCR_FIREBASE_SCHEMA,
    },
  });

  try {
    const result = await model.generateContent([
      {
        type: 'inlineData',
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      },
      {
        type: 'text',
        text: userPrompt,
      },
    ]);

    const rawText = result.response.text();
    const parsed = parseJsonSafe(rawText);
    return normalizeOcrPayload(parsed);
  } catch (err) {
    throw new Error(formatFirebaseAiOcrError(err));
  }
}
