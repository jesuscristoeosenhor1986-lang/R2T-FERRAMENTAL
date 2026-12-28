import { EquipmentItem } from '../types/inventory';
import {
  CATEGORY_LABELS,
  clampEquipmentPayload,
  getBalanceLabel,
  getCaDaysDelta,
  getCaStatus,
  getItemCategory,
  sanitizeId,
} from '../utils/inventoryHelpers';

// Exact raw spreadsheet content from R2T_FERRAMENTAL_FEIRA_DE_SANTANA
export const RAW_SPREADSHEET_CSV = `ID_EQUIPAMENTO,ID_CODIGO,DESCRICAO,UNIDADE,SALDO,CA,VALIDADE CA,PATRIMONIO,FORNECEDOR,IMAGEM,OBSERVACAO
,EPC006,BANDEIROLA P/ ESCADA,PÇ,18,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPC006&size=300,
,FED709,BISNAGA PARA PROTETOR SOLAR/ALCOOL GEL,PÇ,189,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED709&size=300,
,FED604,BOLSA CAPURANGA,PÇ,7,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED778&size=300,
,BOT037,BOTA DE COURO C/ ELASTICO 37,PR,3,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED779&size=300,
,BOT038,BOTA DE COURO C/ ELASTICO 38,PR,4,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI017&size=300,
,BOT039,BOTA DE COURO C/ ELASTICO 39,PR,7,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI038&size=300,
,BOT040,BOTA DE COURO C/ ELASTICO 40,PR,4,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI053&size=300,
,BOT041,BOTA DE COURO C/ ELASTICO 41,PR,8,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED207&size=300,
,BOT042,BOTA DE COURO C/ ELASTICO 42,PR,3,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED499&size=300,
,BOT043,BOTA DE COURO C/ ELASTICO 43,PR,10,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI084&size=300,
,BOT044,BOTA DE COURO C/ ELASTICO 44,PR,9,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI104&size=300,
,BOT045,BOTA DE COURO C/ ELASTICO 45,PR,5,38760,30/10/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT037&size=300,
,CAN038,BOTA DE PVC CANO LONGO 38,PR,0,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT038&size=300,
,CAN039,BOTA DE PVC CANO LONGO 39,PR,0,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT039&size=300,
,CAN040,BOTA DE PVC CANO LONGO 40,PR,4,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT040&size=300,
,CAN041,BOTA DE PVC CANO LONGO 41,PR,2,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT041&size=300,
,CAN042,BOTA DE PVC CANO LONGO 42,PR,1,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT042&size=300,
,CAN043,BOTA DE PVC CANO LONGO 43,PR,0,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT043&size=300,
,CAN044,BOTA DE PVC CANO LONGO 44,PR,2,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT044&size=300,
,CAN045,BOTA DE PVC CANO LONGO 45,PR,0,43107,24/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=BOT045&size=300,
,EPI017,CAPA PLASTICA P/CHUVA,UN,53,27453,18/05/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN038&size=300,
,EPI053,CAPACETE AZUL COM ABA TOTAL,PÇ,7,365,15/12/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN039&size=300,
,EPI038,CAPACETE CINZA ABA FRONTAL C/ JUGULAR,PÇ,4,3104,09/01/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN040&size=300,
,FED207,CARNEIRA PARA CAPACETE COM 4 PONTAS - MSA,UN,25,365,11/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN041&size=300,
,FED812,CARNEIRA PARA CAPACETE COM 6 PONTAS - MS,PÇ,23,365,11/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN042&size=300,
,FED778,"CATRACA DE ALUMINIO PARA ESCADA FIBRA DEGRAU ""D"" COMPATIVEL COM SINTESE/WBERTOLO",UN,14,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN043&size=300,
,FED779,"CATRACA PARA ESCADA FIBRA DEGRAU ""O"" COMPATIVEL COM SINTESE/WBERTOLO/ESMIG/COGUMELO",UN,11,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=CAN044&size=300,
,FED499,CINTA VULCANIZADA P/ ESCADA DE FIBRA,PÇ,15,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED499&size=300,
,EPI084,CINTO DE SEGURAÇA - AT 7015 ATHOS CONFORT PLUS  ATHENAS ( CA 37977),PÇ,10,37977,12/11/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI090&size=300,
,EPI104,CINTO PARAQ. 4 ARG. V-FORM TAM-2 CA40505 - MSA,PÇ,1,40505,17/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI105&size=300,
,EPI090,CINTO PARAQUEDISTA POTENZA TELECOM NEO - CORAX,PÇ,8,45398,17/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI078&size=300,
,EPI105,CINTURAO CAMPER PQT 4 PONTOS DE ENC. REG. TOTAL CAMP. CP1201.,PÇ,4,45433,01/08/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI008&size=300,
,EPI078,CINTURÃO COMPLETO ALMOFADA LE 2500 C/2,PÇ,2,35063,03/11/2025,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI019&size=300,
,EPI008,COLETE FLORESCENTE TIPO X,UN,31,39543,02/02/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPC004&size=300,
,EPI019,COLETE REFLETIVO MODELO VIVO,PÇ,1,39543,02/02/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPC003&size=300,
,EPC004,CONE DE SINALIZAÇÂO 50CM,PC,31,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPC004&size=300,
,EPC003,CONE DE SINALIZAÇÂO 75CM,PC,20,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=21092026&size=300,
,EPI115,CORDA LINHA DE VIDA COM 31M,PÇ,130,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED421&size=300,
,FED267,CORREIA DE SEGURANCA PARA ESCADA,PC,13,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=ECD019&size=300,
,FED421,DETECTOR DE ALTA TENSAO E BAIXA TENSAO,PÇ,18,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=2109&size=300,
,ECD019,ESCADA DUPLA DE FIBRA 3.600X 6.00M C/ DEGRAUS EM ALUMINIO,PÇ,0,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED740&size=300,
,ESC015,FITA ZEBRADA AM/PT S/ADESIVO 70MMX200MTS,RL,36,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPC002&size=300,
,FED740,GARRA MEIO DE VÃO - GMV,PC,25,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED073&size=300,DEVOLUÇÃO POR DESLIGAMENTO
,FED073,GARRAFA TERMICA 5 LITROS,PC,3,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED269&size=300,
,EPC002,GRADE DE PROTEÇÂO,PC,2,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED075&size=300,
,FED075,GUARDA SOL EM PVC 2.00M,PC,1,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED597&size=300,
,FED269,GUARDA-SOL,PÇ,0,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI109&size=300,
,FED597,LANTERNA DE CABEÇA (01 LAMPADA),1,2,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=C%C3%B3digo%3A%20FED597%20%7C%20Nome%3A%20LANTERNA%20DE%20CABE%C3%87A%20(01%20LAMPADA)%20%7C%20Status%3A%201&size=300,
,EPI109,LINHA DE VIDA MOVEL (LVM) 3M,PÇ,17,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=LOG014&size=300,
,LOG006,LOGOTIPO R2,UN,10,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=LOG013&size=300,
,LOG014,LOGOTIPO R2  TELECOMUNICAÇÕES TAM. 30X24CM,PÇ,4,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI039&size=300,
EPI039,LOG013,LOGOTIPO R2 A SERVICO DA VIVO REPOSICIONAVEL TAM. 30X24CM,PÇ,19,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI130&size=300,
,EPI039,LUVA DE ALGODÃO PIGMENTADA,PÇ,57,30313,29/07/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI011&size=300,
,EPI130,LUVA DE BORRACHA 500V CLASSE 00,PR,12,2178,30/07/2030,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI23&size=300,
,EPI011,LUVA DE BORRACHA PVC CANO 36 CM,UN,18,34578,12/01/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI020&size=300,
,EPI23,LUVA DE SEGURANÇA DE COBERTURA ELETRICA VAQUETA ALTA TENSÃO,PÇ,11,26088,20/02/2031,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI004&size=300,
EPI004,EPI020,LUVA PU ANTI-CORTE SS1007 - SUPER SAFETY - CA 32039,PÇ,17,32039,08/10/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI117&size=300,
,EPI004,LUVA VAQUETA TAM. PADRÃO,PR,24,47445,23/10/2029,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED758&size=300,
,EPI117,MACACAO DE SEGURANÇA IMPERMEAVEL SANEAMENTO COM BOTA E LUVA ACOPLADA,0,1,28445,24/07/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=C%C3%B3digo%3A%20EPI117%20%7C%20Nome%3A%20MACACAO%20DE%20SEGURAN%C3%87A%20IMPERMEAVEL%20SANEAMENTO%20COM%20BOTA%20E%20LUVA%20ACOPLADA%20%7C%20Status%3A%200&size=300,
,FED758,NIVELADOR PARA ESCADA,PÇ,25,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI012&size=300,
,EPI001,OCULOS DE PROTAÇÃO TRANSPARENTE,UN,4,9722,14/08/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI093&size=300,
,EPI012,OCULOS DE SEG. C/PROTECAO CONTRA RAIOS ULTRAVIOLETA,UN,2,9722,14/08/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI116&size=300,
,EPI093,ÓCULOS DE SEGURANÇA PARA SOBREPOR - ESCURO,PÇ,36,40186,25/03/2031,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI099&size=300,
,EPI116,ÓCULOS DE SEGURANÇA PARA SOBREPOR - INCOLOR,PÇ,50,40186,25/03/2031,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI057&size=300,
,EPI057,PERNEIRA EM PVC C/ REVESTIMENTO EM COURO,PR,11,10258,08/12/2026,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED209&size=300,
,EPI099,RESGATADOR AÇO GALVANIZADO C/10 METROS,PÇ,1,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED780&size=300,
,FED146,SACOLA DE LONA C/ TRANCA,PÇ,0,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED146&size=300,
,FED209,SAPATA PARA ESCADA DE FIBRA,PR,18,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI085&size=300,
,FED780,SUPORTE LIGHT PADRAO TUBULAR - BASE SUSTENTACAO ACOPLADA - RACK,UN,3,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI079&size=300,
,EPI107,TALABARTE CAMPER Y C/ FITA C/ ABS 2 CONEC 55MM E UM 18MM CAMPER CP1201,PÇ,2,45453,01/08/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI088&size=300,
,EPI086,TALABARTE DE ANCORAGEM - AT FT ABS - 707,PÇ,4,37977,12/11/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI103&size=300,
,EPI085,TALABARTE DE POSICIONAMENTO  -  AT 700 P,PÇ,1,37977,12/11/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI096&size=300,
,EPI079,TALABARTE EM CORDA REGULAVEL ECO - LE 400TB - E,PÇ,1,30449,24/07/2015,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI108&size=300,
,EPI088,TALABARTE POSICIONAMENTO GIRO CORD 2M - CORAX,PÇ,8,45398,17/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=FED759&size=300,
,EPI103,TALABARTE POSISIONAMENTO AJUSTAVEL 311715 - MSA,PÇ,0,34465,05/03/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI089&size=300,
,EPI096,TALABARTE SDE UNICO CHOCKER 56MM - CORAX,PÇ,2,45398,17/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI086&size=300,
,EPI108,TRAVA QUEDAS - AT 7070 C AC - ATHENAS,PÇ,13,37977,12/11/2027,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI108&size=300,SÃO APENAS DOIS TRAVA-QUEDAS DE ZONA LIVRE 3M NA UNIDADE DE FEIRA.
,EPI089,TRAVA QUEDAS DE CORDA + EXTENSOR - MOD. NEO BRAKE - CORAX.,PÇ,0,45398,17/06/2028,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI108&size=301,
,FED759,TRIPE COM KIT DE RESGATE COMP.,PÇ,1,,,R2T-AMOX.FSA,R2T-AMOX.FSA,https://quickchart.io/qr?text=EPI108&size=302,`;

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const normalized = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const firstLine = normalized.split('\n')[0] || '';
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter =
    tabCount > semiCount && tabCount > commaCount
      ? '\t'
      : semiCount >= commaCount && semiCount > 0
        ? ';'
        : ',';

  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    const nextChar = normalized[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\n') {
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function parseSpreadsheetCsvToItems(csvText: string, ownerId = 'local-preview'): EquipmentItem[] {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const firstRowUpper = rows[0].map((c) => c.replace(/^\uFEFF/, '').trim().toUpperCase());
  const hasHeader = firstRowUpper.includes('ID_CODIGO') || firstRowUpper.includes('DESCRICAO');
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const colIndex = (name: string, fallbackIdx: number) => {
    if (!hasHeader) return fallbackIdx;
    const idx = firstRowUpper.indexOf(name);
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxEquip = colIndex('ID_EQUIPAMENTO', 0);
  const idxCodigo = colIndex('ID_CODIGO', 1);
  const idxDesc = colIndex('DESCRICAO', 2);
  const idxUnid = colIndex('UNIDADE', 3);
  const idxSaldo = colIndex('SALDO', 4);
  const idxCa = colIndex('CA', 5);
  const idxValCa = colIndex('VALIDADE CA', 6);
  const idxPatr = colIndex('PATRIMONIO', 7);
  const idxForn = colIndex('FORNECEDOR', 8);
  const idxImg = colIndex('IMAGEM', 9);
  const idxObs = colIndex('OBSERVACAO', 10);

  const items: EquipmentItem[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    const rawCode = (r[idxCodigo] || '').trim();
    const rawDesc = (r[idxDesc] || '').trim();
    if (!rawCode && !rawDesc) continue;

    const payload = clampEquipmentPayload({
      idEquipamento: r[idxEquip] || '',
      idCodigo: rawCode || `ITEM${i + 1}`,
      descricao: rawDesc || `EQUIPAMENTO ${i + 1}`,
      unidade: r[idxUnid] || 'UN',
      saldo: Number((r[idxSaldo] || '0').replace(',', '.')) || 0,
      ca: r[idxCa] || '',
      validadeCa: r[idxValCa] || '',
      patrimonio: r[idxPatr] || 'R2T-AMOX.FSA',
      fornecedor: r[idxForn] || 'R2T-AMOX.FSA',
      imagem: r[idxImg] || '',
      observacao: r[idxObs] || '',
    });

    let docId = sanitizeId(payload.idCodigo);
    if (usedIds.has(docId)) {
      docId = sanitizeId(`${docId}_${i + 1}`);
    }
    usedIds.add(docId);

    items.push({
      id: docId,
      ownerId,
      ...payload,
    });
  }

  return items;
}

export const INITIAL_R2T_ITEMS: EquipmentItem[] = parseSpreadsheetCsvToItems(RAW_SPREADSHEET_CSV);

export const ORIGINAL_ROW_ORDER: Record<string, number> = INITIAL_R2T_ITEMS.reduce(
  (acc, item, index) => {
    acc[item.idCodigo] = index;
    return acc;
  },
  {} as Record<string, number>
);

function escapeCsvCell(value: string | number, delimiter: ',' | ';'): string {
  const str = String(value ?? '');
  if (
    str.includes('"') ||
    str.includes(delimiter) ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface CsvExportOptions {
  delimiter?: ',' | ';';
  includeBom?: boolean;
}

export function exportItemsToCsv(
  items: EquipmentItem[],
  options: CsvExportOptions = {}
): string {
  const delimiter = options.delimiter ?? ',';
  const includeBom = options.includeBom ?? false;

  const header = [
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
  ].join(delimiter);

  const lines = items.map((item) =>
    [
      escapeCsvCell(item.idEquipamento, delimiter),
      escapeCsvCell(item.idCodigo, delimiter),
      escapeCsvCell(item.descricao, delimiter),
      escapeCsvCell(item.unidade, delimiter),
      escapeCsvCell(item.saldo, delimiter),
      escapeCsvCell(item.ca, delimiter),
      escapeCsvCell(item.validadeCa, delimiter),
      escapeCsvCell(item.patrimonio, delimiter),
      escapeCsvCell(item.fornecedor, delimiter),
      escapeCsvCell(item.imagem, delimiter),
      escapeCsvCell(item.observacao, delimiter),
    ].join(delimiter)
  );

  const content = [header, ...lines].join('\r\n');
  return includeBom ? '\uFEFF' + content : content;
}

export function exportCompleteItemsToCsv(
  items: EquipmentItem[],
  options: CsvExportOptions = {}
): string {
  const delimiter = options.delimiter ?? ';';
  const includeBom = options.includeBom ?? true;

  const header = [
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
  ].join(delimiter);

  const lines = items.map((item, idx) => {
    const stockLabel = getBalanceLabel(item.saldo, true);
    const caStatus = getCaStatus(item.validadeCa);
    const caDelta = getCaDaysDelta(item.validadeCa);
    const caLabel =
      caStatus === 'expired'
        ? 'VENCIDO'
        : caStatus === 'expiring'
          ? 'A VENCER (<=90D)'
          : caStatus === 'valid'
            ? 'VIGENTE'
            : 'N/A';
    const cat = CATEGORY_LABELS[getItemCategory(item.idCodigo, item.descricao)];

    return [
      escapeCsvCell(idx + 1, delimiter),
      escapeCsvCell(item.idEquipamento, delimiter),
      escapeCsvCell(item.idCodigo, delimiter),
      escapeCsvCell(item.descricao, delimiter),
      escapeCsvCell(cat, delimiter),
      escapeCsvCell(item.unidade, delimiter),
      escapeCsvCell(item.saldo, delimiter),
      escapeCsvCell(stockLabel, delimiter),
      escapeCsvCell(item.ca, delimiter),
      escapeCsvCell(item.validadeCa, delimiter),
      escapeCsvCell(caLabel, delimiter),
      escapeCsvCell(caDelta !== null ? caDelta : '—', delimiter),
      escapeCsvCell(item.patrimonio, delimiter),
      escapeCsvCell(item.fornecedor, delimiter),
      escapeCsvCell(item.imagem, delimiter),
      escapeCsvCell(item.observacao, delimiter),
    ].join(delimiter);
  });

  const content = [header, ...lines].join('\r\n');
  return includeBom ? '\uFEFF' + content : content;
}
