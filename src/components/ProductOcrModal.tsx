import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  ImageUp,
  Loader2,
  Pencil,
  RefreshCw,
  ScanText,
  Sparkles,
  SwitchCamera,
  X,
} from 'lucide-react';
import { EquipmentFormValues, EquipmentItem } from '../types/inventory';
import {
  CATEGORY_PREFIX_OPTIONS,
  StockItemCategory,
  findDuplicateCodeItem,
} from '../utils/inventoryHelpers';
import { getFirebaseAiLogicUrl } from '../utils/googleAuth';
import {
  OcrFieldSelection,
  ProductOcrResult,
  analyzeProductImageOcr,
  buildPrefillFromOcr,
  compressImageForOcr,
  findSimilarCatalogItem,
  isFirebaseAiLogicSetupError,
  suggestNextCodeForCategory,
} from '../utils/ocrHelper';

interface ProductOcrModalProps {
  isOpen: boolean;
  items: EquipmentItem[];
  /** When true, indicates the modal was opened directly from inside EquipmentModal */
  applyToCurrentForm?: boolean;
  /** Optional hint passed from another tool (e.g. unknown barcode scanned in ScannerModal) */
  initialHint?: string;
  onClose: () => void;
  onApplyPrefill: (prefill: Partial<EquipmentFormValues>, ocr: ProductOcrResult) => void;
  onEditExistingItem?: (item: EquipmentItem) => void;
  onToast?: (msg: string) => void;
}

type CaptureTab = 'camera' | 'upload';

const CONFIDENCE_STYLE = {
  ALTA: { label: 'CONFIANÇA ALTA', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  MEDIA: { label: 'CONFIANÇA MÉDIA', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  BAIXA: { label: 'CONFIANÇA BAIXA', cls: 'bg-red-50 text-red-800 border-red-300' },
} as const;

export function ProductOcrModal({
  isOpen,
  items,
  applyToCurrentForm = false,
  initialHint = '',
  onClose,
  onApplyPrefill,
  onEditExistingItem,
  onToast,
}: ProductOcrModalProps) {
  const [captureTab, setCaptureTab] = useState<CaptureTab>('camera');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lastCompressed, setLastCompressed] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [hint, setHint] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProductOcrResult | null>(null);
  const [editedDescricao, setEditedDescricao] = useState('');
  const [editedCode, setEditedCode] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<StockItemCategory>('EPI');
  const [showRawText, setShowRawText] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selection, setSelection] = useState<OcrFieldSelection>({
    idCodigo: true,
    descricao: true,
    unidade: true,
    saldo: true,
    ca: true,
    validadeCa: true,
    fornecedor: true,
    idEquipamento: true,
    observacao: true,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const resetState = useCallback(() => {
    setPreviewUrl(null);
    setLastCompressed(null);
    setError(null);
    setResult(null);
    setEditedDescricao('');
    setEditedCode('');
    setShowRawText(false);
    setAnalyzing(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  // Reset when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    resetState();
    setHint(initialHint || '');
    setCameraError(null);
    setCaptureTab('camera');
  }, [isOpen, initialHint, resetState, stopCamera]);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Este navegador não oferece acesso direto à câmera. Use a aba FOTO / GALERIA ou cole uma imagem.'
        );
        setCaptureTab('upload');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (mountedRef.current) {
            setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
          }
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          setCameraError(
            'Permissão de câmera negada. Autorize o acesso no navegador ou use a aba FOTO / GALERIA.'
          );
        } else {
          setCameraError(
            'Não foi possível iniciar a câmera neste dispositivo. Use a aba FOTO / GALERIA para enviar uma imagem.'
          );
        }
        setCameraActive(false);
      }
    },
    [stopCamera]
  );

  // Start/stop camera based on modal state, tab, and whether a result/preview is shown
  useEffect(() => {
    if (!isOpen) return;
    if (captureTab === 'camera' && !previewUrl && !analyzing && !result) {
      void startCamera(facingMode);
    } else {
      stopCamera();
    }
  }, [isOpen, captureTab, facingMode, previewUrl, analyzing, result, startCamera, stopCamera]);

  const runOcrAnalysis = useCallback(
    async (base64: string, mimeType: string, overrideHint?: string) => {
      setAnalyzing(true);
      setError(null);
      setResult(null);
      try {
        const ocr = await analyzeProductImageOcr({
          imageBase64: base64,
          mimeType,
          hint: overrideHint ?? hint,
        });
        if (!mountedRef.current) return;

        const nextCode = suggestNextCodeForCategory(ocr.categoriaSugerida, items);
        setResult(ocr);
        setSelectedCategory(ocr.categoriaSugerida);
        setEditedDescricao(ocr.descricao);
        setEditedCode(nextCode);

        // Auto-select populated fields; avoid overwriting ID_CODIGO when editing current form
        setSelection({
          idCodigo: !applyToCurrentForm && Boolean(nextCode),
          descricao: Boolean(ocr.descricao),
          unidade: Boolean(ocr.unidade),
          saldo: ocr.quantidade > 0,
          ca: Boolean(ocr.ca),
          validadeCa: Boolean(ocr.validadeCa),
          fornecedor: Boolean(ocr.fornecedor),
          idEquipamento: Boolean(ocr.idEquipamento),
          observacao: Boolean(ocr.observacao),
        });
      } catch (err) {
        if (!mountedRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Erro inesperado ao executar leitura OCR.'
        );
      } finally {
        if (mountedRef.current) setAnalyzing(false);
      }
    },
    [applyToCurrentForm, hint, items]
  );

  const processImageSource = useCallback(
    async (source: Blob | File) => {
      stopCamera();
      setError(null);
      setResult(null);
      try {
        const compressed = await compressImageForOcr(source, 1600, 0.86);
        if (!mountedRef.current) return;
        setPreviewUrl(compressed.dataUrl);
        setLastCompressed({
          base64: compressed.base64,
          mimeType: compressed.mimeType,
        });
        await runOcrAnalysis(compressed.base64, compressed.mimeType);
      } catch (err) {
        if (!mountedRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível preparar a imagem para leitura OCR.'
        );
      }
    },
    [runOcrAnalysis, stopCamera]
  );

  const handleCaptureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Aguarde a imagem da câmera estabilizar antes de capturar.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) {
      setError('Falha ao capturar o quadro da câmera.');
      return;
    }
    await processImageSource(blob);
  };

  // Clipboard paste support (Ctrl+V) while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;
      for (const item of Array.from(clipboardItems)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void processImageSource(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen, processImageSource]);

  const similarItem = useMemo(() => {
    if (!result) return null;
    return findSimilarCatalogItem(
      { ...result, descricao: editedDescricao || result.descricao },
      items
    );
  }, [result, editedDescricao, items]);

  const duplicateCodeItem = useMemo(
    () => (result && editedCode.trim() ? findDuplicateCodeItem(editedCode, items) : null),
    [result, editedCode, items]
  );

  if (!isOpen) return null;

  const handleApply = () => {
    if (!result) return;
    const prefill = buildPrefillFromOcr(result, editedCode, selection, editedDescricao);
    onApplyPrefill(prefill, result);
    onClose();
  };

  const toggleField = (key: keyof OcrFieldSelection) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const confidenceBadge = result ? CONFIDENCE_STYLE[result.confianca] : null;
  const hasAnySelectedField = Object.values(selection).some(Boolean);

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/65 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-ocr-modal-title"
    >
      <div className="bg-white border border-slate-300 w-full max-w-2xl max-h-[92vh] flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 bg-sky-700 text-white flex items-center justify-center shrink-0">
              <ScanText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="product-ocr-modal-title"
                className="text-sm sm:text-base font-bold text-slate-950 tracking-tight truncate"
              >
                LEITURA OCR AVANÇADA DE PRODUTO
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Fotografe o rótulo, embalagem, CA ou etiqueta para preencher o cadastro automaticamente
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            aria-label="Fechar leitura OCR"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Source Selector (only when not showing preview/result) */}
          {!previewUrl && !result && (
            <>
              <div className="grid grid-cols-2 border border-slate-200 bg-slate-100 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setCaptureTab('camera')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    captureTab === 'camera'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>CÂMERA</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureTab('upload')}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    captureTab === 'upload'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ImageUp className="w-3.5 h-3.5" />
                  <span>FOTO / GALERIA</span>
                </button>
              </div>

              {/* Optional Hint */}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Dica opcional (ex.: tamanho, quantidade na caixa ou referência)
                </label>
                <input
                  type="text"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  maxLength={200}
                  placeholder="Ex.: Luva vaqueta tamanho G, caixa com 12 pares"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>

              {/* Camera Mode */}
              {captureTab === 'camera' && (
                <div className="space-y-3">
                  <div className="relative bg-slate-950 aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden border border-slate-300">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover"
                    />

                    {/* Framing Overlay */}
                    {cameraActive && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                        <div className="relative w-full h-full max-w-md max-h-60 border border-white/30">
                          <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-sky-400" />
                          <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-sky-400" />
                          <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-sky-400" />
                          <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-sky-400" />
                        </div>
                      </div>
                    )}

                    {!cameraActive && !cameraError && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 gap-2 text-xs">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Iniciando câmera...</span>
                      </div>
                    )}

                    {cameraError && (
                      <div className="absolute inset-0 bg-slate-900/95 p-5 flex flex-col items-center justify-center text-center gap-3 text-white">
                        <AlertTriangle className="w-6 h-6 text-amber-400" />
                        <p className="text-xs text-slate-200 max-w-sm leading-relaxed">
                          {cameraError}
                        </p>
                        <button
                          type="button"
                          onClick={() => setCaptureTab('upload')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                        >
                          <ImageUp className="w-3.5 h-3.5" />
                          <span>Selecionar Foto</span>
                        </button>
                      </div>
                    )}

                    {cameraActive && videoDevices.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFacingMode((prev) =>
                            prev === 'environment' ? 'user' : 'environment'
                          )
                        }
                        className="absolute top-3 right-3 p-2 bg-slate-900/75 text-white border border-white/25 hover:bg-slate-900 cursor-pointer"
                        title="Trocar câmera"
                        aria-label="Trocar câmera"
                      >
                        <SwitchCamera className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      Centralize o rótulo, nome do produto e selo de CA com boa iluminação.
                    </p>
                    <button
                      type="button"
                      disabled={!cameraActive || analyzing}
                      onClick={() => void handleCaptureFromVideo()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold tracking-wide bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                    >
                      <Camera className="w-4 h-4" />
                      <span>CAPTURAR E LER OCR</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Upload / Drop / Paste Mode */}
              {captureTab === 'upload' && (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void processImageSource(file);
                    }}
                    className="hidden"
                  />
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file && file.type.startsWith('image/')) {
                        void processImageSource(file);
                      } else {
                        setError('Envie um arquivo de imagem válido (JPG, PNG ou WebP).');
                      }
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                      dragOver
                        ? 'border-sky-600 bg-sky-50'
                        : 'border-slate-300 bg-slate-50 hover:border-sky-600 hover:bg-sky-50/40'
                    }`}
                  >
                    <ImageUp className="w-8 h-8 text-sky-700 mx-auto mb-2" />
                    <div className="text-xs font-bold text-slate-900">
                      CLIQUE PARA ENVIAR FOTO OU ARRASTE AQUI
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Aceita JPG, PNG ou WebP · Também funciona colando com Ctrl+V
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="leading-relaxed break-words">{error}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {isFirebaseAiLogicSetupError(error) && (
                    <a
                      href={getFirebaseAiLogicUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-red-700 text-white hover:bg-red-800 cursor-pointer"
                    >
                      <span>Abrir Firebase AI Logic</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {lastCompressed && (
                    <button
                      type="button"
                      onClick={() =>
                        void runOcrAnalysis(lastCompressed.base64, lastCompressed.mimeType)
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-300 text-red-800 hover:bg-red-100 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Tentar novamente</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Preview + Analyzing */}
          {previewUrl && analyzing && (
            <div className="space-y-3">
              <div className="relative bg-slate-950 border border-slate-300 overflow-hidden max-h-72 flex items-center justify-center">
                <img
                  src={previewUrl}
                  alt="Imagem capturada para OCR"
                  className="max-h-72 w-auto object-contain opacity-80"
                />
                <div className="absolute inset-0 bg-slate-950/35 flex flex-col items-center justify-center gap-2 text-white p-4 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-sky-300" />
                  <div className="text-xs font-bold tracking-wide">
                    LENDO TEXTO E IDENTIFICANDO O PRODUTO...
                  </div>
                  <div className="text-[11px] text-slate-200">
                    Extraindo nome, marca, unidade, CA e especificações técnicas
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Results Review */}
          {previewUrl && !analyzing && result && (
            <div className="space-y-4">
              {/* Top summary strip */}
              <div className="flex flex-col sm:flex-row gap-3 border border-slate-200 bg-slate-50/70 p-3">
                <img
                  src={previewUrl}
                  alt="Miniatura do rótulo"
                  className="w-full sm:w-28 h-28 object-cover border border-slate-300 bg-white shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {confidenceBadge && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold border ${confidenceBadge.cls}`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {confidenceBadge.label}
                      </span>
                    )}
                    <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-sky-50 text-sky-900 border border-sky-200">
                      GRUPO: {result.categoriaSugerida}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {result.resumoIdentificacao ||
                      'Leitura concluída. Revise os campos abaixo antes de preencher o cadastro.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => resetState()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Camera className="w-3 h-3" />
                      <span>Nova foto</span>
                    </button>
                    {lastCompressed && (
                      <button
                        type="button"
                        onClick={() =>
                          void runOcrAnalysis(lastCompressed.base64, lastCompressed.mimeType)
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Reanalisar</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Duplicate Warning */}
              {similarItem && (
                <div className="border border-amber-300 bg-amber-50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="min-w-0 text-xs text-amber-950">
                      <p className="font-bold">Item parecido já cadastrado:</p>
                      <p className="truncate mt-0.5">
                        <span className="font-mono font-semibold">{similarItem.idCodigo}</span>{' '}
                        — {similarItem.descricao}
                      </p>
                    </div>
                  </div>
                  {onEditExistingItem && !applyToCurrentForm && (
                    <button
                      type="button"
                      onClick={() => {
                        onEditExistingItem(similarItem);
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-white border border-amber-400 text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Abrir existente</span>
                    </button>
                  )}
                </div>
              )}

              {/* Selectable & Editable Extracted Fields */}
              <div className="border border-slate-200 divide-y divide-slate-200">
                <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-slate-700">
                  <span>CAMPOS IDENTIFICADOS (MARQUE OS QUE DESEJA PREENCHER)</span>
                </div>

                {/* Product Name / Description */}
                <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selection.descricao}
                    onChange={() => toggleField('descricao')}
                    className="mt-1 accent-sky-700"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="block text-[10px] font-bold text-slate-500">
                      NOME DO PRODUTO / DESCRIÇÃO
                    </span>
                    <input
                      type="text"
                      value={editedDescricao}
                      onChange={(e) => setEditedDescricao(e.target.value.toUpperCase())}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Nenhum nome identificado — digite manualmente"
                      className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white focus:border-sky-700 focus:outline-none uppercase"
                    />
                  </div>
                </label>

                {/* Grid of structured fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.idCodigo}
                      onChange={() => toggleField('idCodigo')}
                      className="mt-1 accent-sky-700"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-[10px] font-bold text-slate-500">
                          ID_CODIGO INTERNO
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setEditedCode(suggestNextCodeForCategory(selectedCategory, items));
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                          title="Gerar próximo código interno livre"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Gerar</span>
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <select
                          aria-label="Grupo do código interno"
                          value={selectedCategory}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const nextCat = e.target.value as StockItemCategory;
                            setSelectedCategory(nextCat);
                            setEditedCode(suggestNextCodeForCategory(nextCat, items));
                          }}
                          className="w-16 shrink-0 px-1 py-1 text-[11px] font-mono font-semibold border border-slate-300 bg-slate-50 text-slate-800 focus:border-sky-700 focus:outline-none cursor-pointer"
                        >
                          {CATEGORY_PREFIX_OPTIONS.map((opt) => (
                            <option key={opt.category} value={opt.category}>
                              {opt.prefix}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editedCode}
                          onChange={(e) => setEditedCode(e.target.value.toUpperCase())}
                          onClick={(e) => e.stopPropagation()}
                          className={`w-full min-w-0 px-2 py-1 text-xs font-mono font-bold border bg-white focus:outline-none uppercase ${
                            duplicateCodeItem
                              ? 'border-amber-500 focus:border-amber-700'
                              : 'border-slate-300 focus:border-sky-700'
                          }`}
                        />
                      </div>
                      {duplicateCodeItem && (
                        <p className="text-[10px] text-amber-800">
                          Já existe em "{duplicateCodeItem.descricao}". Clique em Gerar.
                        </p>
                      )}
                    </div>
                  </label>

                  <div className="grid grid-cols-2 divide-x divide-slate-200">
                    <label className="p-3 flex items-start gap-2 hover:bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.unidade}
                        onChange={() => toggleField('unidade')}
                        className="mt-0.5 accent-sky-700"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-slate-500">
                          UNIDADE
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-900">
                          {result.unidade || '—'}
                        </span>
                      </div>
                    </label>
                    <label className="p-3 flex items-start gap-2 hover:bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.saldo}
                        onChange={() => toggleField('saldo')}
                        className="mt-0.5 accent-sky-700"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-slate-500">
                          QTD / SALDO
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                          {result.quantidade}
                        </span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* CA + Validade */}
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.ca}
                      disabled={!result.ca}
                      onChange={() => toggleField('ca')}
                      className="mt-0.5 accent-sky-700 disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold text-slate-500">
                        CERTIFICADO (C.A.)
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900">
                        {result.ca || 'Não detectado'}
                      </span>
                    </div>
                  </label>
                  <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.validadeCa}
                      disabled={!result.validadeCa}
                      onChange={() => toggleField('validadeCa')}
                      className="mt-0.5 accent-sky-700 disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold text-slate-500">
                        VALIDADE CA
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900">
                        {result.validadeCa || 'Não detectada'}
                      </span>
                    </div>
                  </label>
                </div>

                {/* Fornecedor + Ref/SKU */}
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                  <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.fornecedor}
                      disabled={!result.fornecedor}
                      onChange={() => toggleField('fornecedor')}
                      className="mt-0.5 accent-sky-700 disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold text-slate-500">
                        MARCA / FORNECEDOR
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 break-words">
                        {result.fornecedor || 'Não detectado'}
                      </span>
                    </div>
                  </label>
                  <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.idEquipamento}
                      disabled={!result.idEquipamento}
                      onChange={() => toggleField('idEquipamento')}
                      className="mt-0.5 accent-sky-700 disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold text-slate-500">
                        REFERÊNCIA / EAN / SKU
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 break-all">
                        {result.idEquipamento || 'Não detectado'}
                      </span>
                    </div>
                  </label>
                </div>

                {/* Extra technical notes */}
                <label className="p-3 flex items-start gap-2.5 hover:bg-slate-50/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selection.observacao}
                    disabled={!result.observacao}
                    onChange={() => toggleField('observacao')}
                    className="mt-0.5 accent-sky-700 disabled:opacity-40"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] font-bold text-slate-500">
                      OBSERVAÇÕES TÉCNICAS
                    </span>
                    <span className="text-xs text-slate-800 break-words">
                      {result.observacao || 'Nenhuma observação adicional detectada'}
                    </span>
                  </div>
                </label>
              </div>

              {/* Raw OCR Text Accordion */}
              {result.textoBruto && (
                <div className="border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="w-full px-3 py-2 bg-slate-50 flex items-center justify-between text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <span>TEXTO BRUTO EXTRAÍDO PELO OCR</span>
                    {showRawText ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {showRawText && (
                    <div className="p-3 bg-white space-y-2 border-t border-slate-200">
                      <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                        {result.textoBruto}
                      </pre>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(result.textoBruto);
                          onToast?.('Texto OCR copiado para a área de transferência.');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copiar texto</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Reset button if error without result */}
          {previewUrl && !analyzing && !result && (
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => resetState()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Tirar ou escolher outra foto</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancelar
          </button>

          {result && (
            <button
              type="button"
              disabled={!hasAnySelectedField}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold tracking-wide bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {applyToCurrentForm ? 'APLICAR NO FORMULÁRIO' : 'PREENCHER CADASTRO'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
