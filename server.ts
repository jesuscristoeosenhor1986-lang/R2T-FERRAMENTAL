import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_IMAGE_BASE64_BYTES = 12 * 1024 * 1024; // ~9MB raw image

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw Object.assign(
      new Error(
        'Chave da API Gemini (GEMINI_API_KEY) não configurada no servidor. Configure em Settings > Secrets.'
      ),
      { status: 503 }
    );
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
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

const OCR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    descricao: {
      type: 'string',
      description: 'Nome completo e padronizado do produto em MAIÚSCULAS.',
    },
    categoriaSugerida: {
      type: 'string',
      enum: ['EPI', 'EPC', 'CALCADOS', 'FERRAMENTAL', 'ESCADAS', 'IDENTIFICACAO'],
    },
    unidade: {
      type: 'string',
      description: 'Sigla da unidade de medida (PÇ, PR, UN, CX, RL, KT, JG, MT, LT, KG).',
    },
    quantidade: {
      type: 'integer',
      description: 'Quantidade identificada na embalagem/etiqueta/nota ou 1.',
    },
    ca: {
      type: 'string',
      description: 'Número do Certificado de Aprovação (apenas dígitos) ou vazio.',
    },
    validadeCa: {
      type: 'string',
      description: 'Data de validade do CA no formato DD/MM/AAAA ou vazio.',
    },
    fornecedor: {
      type: 'string',
      description: 'Marca, fabricante ou fornecedor em MAIÚSCULAS ou vazio.',
    },
    idEquipamento: {
      type: 'string',
      description: 'Modelo, referência, SKU ou código de barras EAN visível ou vazio.',
    },
    observacao: {
      type: 'string',
      description: 'Especificações extras (tamanho, norma, lote, tensão, cor) ou vazio.',
    },
    textoBruto: {
      type: 'string',
      description: 'Texto bruto extraído da imagem via OCR.',
    },
    confianca: {
      type: 'string',
      enum: ['ALTA', 'MEDIA', 'BAIXA'],
    },
    resumoIdentificacao: {
      type: 'string',
      description: 'Resumo curto do que foi identificado.',
    },
  },
  required: [
    'descricao',
    'categoriaSugerida',
    'unidade',
    'quantidade',
    'ca',
    'validadeCa',
    'fornecedor',
    'idEquipamento',
    'observacao',
    'textoBruto',
    'confianca',
    'resumoIdentificacao',
  ],
};

function normalizeBrDate(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const matchFull = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cleaned);
  if (matchFull) {
    const day = Number(matchFull[1]);
    const month = Number(matchFull[2]);
    const year = Number(matchFull[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1990 && year <= 2100) {
      return cleaned;
    }
  }
  const matchIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (matchIso) {
    return `${matchIso[3]}/${matchIso[2]}/${matchIso[1]}`;
  }
  return '';
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const statusRaw =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  const rawMsg = err instanceof Error ? err.message : String(err || 'Erro desconhecido.');
  const upper = rawMsg.toUpperCase();

  if (upper.includes('API_KEY_INVALID') || (statusRaw === 400 && upper.includes('KEY'))) {
    return {
      status: 400,
      message:
        'Chave da API Gemini inválida. Verifique a chave configurada em Settings > Secrets.',
    };
  }
  if (upper.includes('PERMISSION_DENIED') || statusRaw === 403) {
    return {
      status: 403,
      message:
        'Acesso negado à API Gemini. Verifique sua chave em Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || statusRaw === 429) {
    return {
      status: 429,
      message:
        'Limite de requisições da API Gemini atingido. Aguarde alguns instantes e tente novamente.',
    };
  }
  if (Number.isFinite(statusRaw) && statusRaw >= 400 && statusRaw < 600) {
    return { status: statusRaw, message: rawMsg };
  }
  return {
    status: 500,
    message: `Falha ao processar OCR da imagem: ${rawMsg}`,
  };
}

function parseJsonSafe(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('O serviço de OCR retornou uma resposta vazia.');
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

async function runOcrWithRetry(
  ai: GoogleGenAI,
  cleanBase64: string,
  mimeType: string,
  hint?: string
) {
  const userPrompt = hint?.trim()
    ? `Execute leitura OCR avançada nesta imagem de produto/EPI/ferramenta e preencha os campos do cadastro. Dica opcional do operador: ${hint.trim().slice(0, 200)}`
    : 'Execute leitura OCR avançada nesta imagem de produto/EPI/ferramenta, identifique o nome exato do produto e preencha os campos do cadastro de estoque.';

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: OCR_SYSTEM_INSTRUCTION,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: userPrompt,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: OCR_RESPONSE_SCHEMA,
        },
        store: false,
      });
    } catch (err) {
      lastErr = err;
      const { status } = extractErrorMessage(err);
      if (attempt === 0 && (status === 429 || status >= 500)) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function bootstrapServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ocr-product', async (req, res) => {
    try {
      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        hint?: unknown;
      };

      if (!body || typeof body.imageBase64 !== 'string') {
        res.status(400).json({ error: 'Envie a imagem em base64 no campo imageBase64.' });
        return;
      }

      let rawBase64 = body.imageBase64.trim();
      let detectedMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

      const dataUrlMatch = /^data:([a-z0-9/+-]+);base64,(.+)$/i.exec(rawBase64);
      if (dataUrlMatch) {
        if (!detectedMime) detectedMime = dataUrlMatch[1].toLowerCase();
        rawBase64 = dataUrlMatch[2];
      }

      if (!detectedMime) detectedMime = 'image/jpeg';
      if (detectedMime === 'image/jpg') detectedMime = 'image/jpeg';

      if (!ALLOWED_MIME_TYPES.has(detectedMime)) {
        res.status(400).json({
          error: 'Formato de imagem não suportado. Envie JPG, PNG ou WebP.',
        });
        return;
      }

      const cleanBase64 = rawBase64.replace(/\s+/g, '');
      if (!cleanBase64 || cleanBase64.length < 100) {
        res.status(400).json({ error: 'Imagem inválida ou vazia.' });
        return;
      }
      if (cleanBase64.length > MAX_IMAGE_BASE64_BYTES) {
        res.status(413).json({
          error: 'Imagem muito grande. Reduza o tamanho ou envie uma foto mais leve.',
        });
        return;
      }

      const ai = getGeminiClient();
      const hint = typeof body.hint === 'string' ? body.hint : undefined;
      const interaction = await runOcrWithRetry(ai, cleanBase64, detectedMime, hint);

      const outputText = interaction.output_text || '';
      const parsed = parseJsonSafe(outputText);

      const validCategories = new Set([
        'EPI',
        'EPC',
        'CALCADOS',
        'FERRAMENTAL',
        'ESCADAS',
        'IDENTIFICACAO',
      ]);
      const validConfidence = new Set(['ALTA', 'MEDIA', 'BAIXA']);

      const rawCategory = String(parsed.categoriaSugerida || 'FERRAMENTAL').toUpperCase();
      const rawConfidence = String(parsed.confianca || 'MEDIA').toUpperCase();
      const rawQty = Number(parsed.quantidade);

      const result = {
        descricao: String(parsed.descricao || '').trim().toUpperCase().slice(0, 240),
        categoriaSugerida: validCategories.has(rawCategory) ? rawCategory : 'FERRAMENTAL',
        unidade:
          String(parsed.unidade || 'PÇ')
            .trim()
            .toUpperCase()
            .slice(0, 20) || 'PÇ',
        quantidade: Number.isFinite(rawQty) && rawQty > 0 ? Math.min(1000000, Math.round(rawQty)) : 1,
        ca: String(parsed.ca || '')
          .replace(/[^\d]/g, '')
          .slice(0, 40),
        validadeCa: normalizeBrDate(String(parsed.validadeCa || '')).slice(0, 20),
        fornecedor: String(parsed.fornecedor || '').trim().toUpperCase().slice(0, 80),
        idEquipamento: String(parsed.idEquipamento || '').trim().toUpperCase().slice(0, 60),
        observacao: String(parsed.observacao || '').trim().slice(0, 500),
        textoBruto: String(parsed.textoBruto || '').trim().slice(0, 4000),
        confianca: validConfidence.has(rawConfidence) ? rawConfidence : 'MEDIA',
        resumoIdentificacao: String(parsed.resumoIdentificacao || '').trim().slice(0, 240),
      };

      res.json(result);
    } catch (err) {
      console.error('[api/ocr-product] Error:', err);
      const { status, message } = extractErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // When HMR/WebSocket is disabled in preview middleware mode, prevent @vite/client
    // from attempting a dead vite-hmr WebSocket connection while preserving all exports.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            /transport\.connect\(createHMRHandler\(handleMessage\)\);/,
            '/* HMR WebSocket disabled in preview mode */'
          )
          .replace(
            /await wsTransport\.disconnect\(\);/,
            '/* HMR WebSocket disabled */'
          )
          .replace(
            /wsTransport\.send\(data\);/,
            '/* HMR WebSocket disabled */'
          );
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`R2T Ferramental server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
