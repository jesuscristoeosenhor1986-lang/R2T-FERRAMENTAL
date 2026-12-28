export type MovementType = 'ENTRADA' | 'SAIDA' | 'DEVOLUCAO' | 'AJUSTE';

export type InventoryCategory =
  | 'TODOS'
  | 'EPI'
  | 'EPC'
  | 'CALCADOS'
  | 'FERRAMENTAL'
  | 'ESCADAS'
  | 'IDENTIFICACAO';

export type CaStatus = 'valid' | 'expiring' | 'expired' | 'none';
export type StockStatus = 'ok' | 'low' | 'zero';

export type ActiveTab =
  | 'dashboard'
  | 'planilha'
  | 'movimentacoes'
  | 'validade-ca'
  | 'colaboradores'
  | 'etiquetas-qr';

export type SortField =
  | 'rowNumber'
  | 'idEquipamento'
  | 'idCodigo'
  | 'descricao'
  | 'unidade'
  | 'saldo'
  | 'ca'
  | 'validadeCa'
  | 'patrimonio'
  | 'fornecedor'
  | 'giro'
  | 'cobertura'
  | 'estoqueSeguranca'
  | 'pontoPedido';

export type SortDirection = 'asc' | 'desc';

export type CollaboratorStatus = 'ATIVO' | 'AFASTADO' | 'DESLIGADO';

export interface Collaborator {
  id: string;
  ownerId: string;
  nome: string;
  matricula: string;
  funcao: string;
  equipe: string;
  telefone: string;
  status: CollaboratorStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CollaboratorFormValues {
  nome: string;
  matricula: string;
  funcao: string;
  equipe: string;
  telefone: string;
  status: CollaboratorStatus;
}

export interface EquipmentItem {
  id: string;
  ownerId: string;
  idEquipamento: string;
  idCodigo: string;
  descricao: string;
  unidade: string;
  saldo: number;
  ca: string;
  validadeCa: string;
  patrimonio: string;
  fornecedor: string;
  imagem: string;
  observacao: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EquipmentFormValues {
  idEquipamento: string;
  idCodigo: string;
  descricao: string;
  unidade: string;
  saldo: number;
  ca: string;
  validadeCa: string;
  patrimonio: string;
  fornecedor: string;
  imagem: string;
  observacao: string;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  itemId: string;
  idCodigo: string;
  descricao: string;
  tipo: MovementType;
  quantidade: number;
  saldoAnterior: number;
  saldoPosterior: number;
  responsavel: string;
  motivo: string;
  createdAt?: unknown;
}

export interface FichaEpi {
  id: string;
  ownerId: string;
  numero: string;
  collaboratorId: string;
  nome: string;
  matricula: string;
  funcao: string;
  numeroBotina: string;
  numeroCalca: string;
  dataAdmissao: string;
  dataDemissao: string;
  itemCount: number;
  createdAt?: unknown;
}

export interface FichaEpiEntry {
  id: string;
  ownerId: string;
  fichaId: string;
  quantidade: number;
  descricao: string;
  ca: string;
  validadeCa: string;
  dataEntrega: string;
  createdAt?: unknown;
}

export interface WorkspaceDoc {
  ownerId: string;
  name: string;
  unitCode: string;
  seeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// Validation boundaries synced verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  idCodigoMax: 40,
  idEquipamentoMax: 60,
  descricaoMax: 240,
  unidadeMax: 20,
  saldoMax: 1000000,
  caMax: 40,
  validadeCaMax: 20,
  patrimonioMax: 80,
  fornecedorMax: 80,
  imagemMax: 400,
  observacaoMax: 500,
  responsavelMax: 120,
  motivoMax: 300,
  nomeMax: 120,
  matriculaMax: 40,
  funcaoMax: 80,
  equipeMax: 80,
  telefoneMax: 30,
  fichaNumeroMax: 30,
  fichaExtraMax: 20,
} as const;
