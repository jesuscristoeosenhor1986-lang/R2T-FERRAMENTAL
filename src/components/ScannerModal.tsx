import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Camera,
  CheckCircle2,
  Copy,
  ImageUp,
  Pencil,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ScanText,
  Search,
  X,
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { EquipmentItem } from '../types/inventory';
import { getCaStatus } from '../utils/inventoryHelpers';

export type ScanMode = 'all' | 'qr' | 'barcode';

const QR_FORMATS = [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.DATA_MATRIX];
const BARCODE_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
];

export function findItemByScannedCode(
  items: EquipmentItem[],
  rawText: string
): EquipmentItem | null {
  const cleaned = rawText.trim();
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();

  // 1. Direct exact match against core identifiers
  const exact = items.find(
    (it) =>
      it.idCodigo.trim().toUpperCase() === upper ||
      (it.idEquipamento && it.idEquipamento.trim().toUpperCase() === upper) ||
      (it.patrimonio && it.patrimonio.trim().toUpperCase() === upper) ||
      (it.ca && it.ca.trim().toUpperCase() === upper)
  );
  if (exact) return exact;

  // 2. JSON payload match (if QR encodes structured object)
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      const candidate = String(
        parsed.idCodigo || parsed.codigo || parsed.code || parsed.id || ''
      )
        .trim()
        .toUpperCase();
      if (candidate) {
        const jsonMatch = items.find(
          (it) =>
            it.idCodigo.trim().toUpperCase() === candidate ||
            it.idEquipamento.trim().toUpperCase() === candidate
        );
        if (jsonMatch) return jsonMatch;
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  // 3. Partial match inside multi-line label payloads
  const tokenMatch = items.find((it) => {
    const code = it.idCodigo.trim().toUpperCase();
    return code.length >= 3 && upper.includes(code);
  });
  return tokenMatch || null;
}

interface ScannerModalProps {
  isOpen: boolean;
  items: EquipmentItem[];
  onClose: () => void;
  title?: string;
  selectOnly?: boolean;
  onSelectItem?: (item: EquipmentItem, rawCode: string) => void;
  onFilterByCode?: (code: string) => void;
  onOpenMovement?: (item: EquipmentItem) => void;
  onEditItem?: (item: EquipmentItem) => void;
  onRegisterWithOcr?: (scannedCode: string) => void;
  onToast?: (message: string) => void;
}

interface CameraDeviceInfo {
  id: string;
  label: string;
}

export function ScannerModal({
  isOpen,
  items,
  onClose,
  title = 'Leitor de QR Code e Código de Barras',
  selectOnly = false,
  onSelectItem,
  onFilterByCode,
  onOpenMovement,
  onEditItem,
  onRegisterWithOcr,
  onToast,
}: ScannerModalProps) {
  const [scanMode, setScanMode] = useState<ScanMode>('all');
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedText, setScannedText] = useState<string | null>(null);
  const [matchedItem, setMatchedItem] = useState<EquipmentItem | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scanningFile, setScanningFile] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const regionIdRef = useRef(`r2t-scanner-${Math.random().toString(36).slice(2, 9)}`);
  const handledScanRef = useRef(false);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) {
      setCameraActive(false);
      return;
    }
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Ignore teardown race conditions
    } finally {
      setCameraActive(false);
    }
  }, []);

  const handleDecodedCode = useCallback(
    async (decodedText: string) => {
      if (handledScanRef.current) return;
      const clean = decodedText.trim();
      if (!clean) return;
      handledScanRef.current = true;

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(60);
        } catch {
          // Ignore if vibration blocked
        }
      }

      await stopScanner();
      const found = findItemByScannedCode(items, clean);
      setScannedText(clean);
      setMatchedItem(found);

      if (selectOnly && found && onSelectItem) {
        onSelectItem(found, clean);
        onClose();
      }
    },
    [items, stopScanner, selectOnly, onSelectItem, onClose]
  );

  const startScanner = useCallback(
    async (mode: ScanMode, targetCameraId?: string) => {
      const containerId = regionIdRef.current;
      const el = document.getElementById(containerId);
      if (!el) return;

      await stopScanner();
      setCameraError(null);
      setStartingCamera(true);
      handledScanRef.current = false;

      const formatsToSupport =
        mode === 'qr'
          ? QR_FORMATS
          : mode === 'barcode'
            ? BARCODE_FORMATS
            : [...QR_FORMATS, ...BARCODE_FORMATS];

      try {
        const instance = new Html5Qrcode(containerId, {
          formatsToSupport,
          verbose: false,
        });
        scannerRef.current = instance;

        const qrbox =
          mode === 'barcode'
            ? { width: 280, height: 110 }
            : mode === 'qr'
              ? { width: 220, height: 220 }
              : { width: 260, height: 180 };

        const cameraConstraint: string | MediaTrackConstraints = targetCameraId
          ? targetCameraId
          : { facingMode: 'environment' };

        await instance.start(
          cameraConstraint,
          {
            fps: 12,
            qrbox,
            aspectRatio: 4 / 3,
          },
          (text) => {
            void handleDecodedCode(text);
          },
          () => {
            // Frame had no code — ignore silently
          }
        );

        setCameraActive(true);
        try {
          const list = await Html5Qrcode.getCameras();
          setCameras(list.map((c) => ({ id: c.id, label: c.label || 'Câmera' })));
        } catch {
          // Camera enumeration optional
        }
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const lower = raw.toLowerCase();
        if (lower.includes('permission') || lower.includes('denied') || lower.includes('notallowed')) {
          setCameraError(
            'Permissão de câmera negada. Autorize a câmera no navegador ou use "Ler de foto / imagem" abaixo.'
          );
        } else if (lower.includes('notfound') || lower.includes('device') || lower.includes('requested')) {
          setCameraError(
            'Nenhuma câmera disponível neste dispositivo. Use "Ler de foto / imagem" ou digite o código abaixo.'
          );
        } else {
          setCameraError(
            'Não foi possível iniciar a câmera neste navegador. Tente "Ler de foto / imagem" ou digite o código manualmente.'
          );
        }
        setCameraActive(false);
      } finally {
        setStartingCamera(false);
      }
    },
    [stopScanner, handleDecodedCode]
  );

  useEffect(() => {
    if (!isOpen) {
      void stopScanner();
      return;
    }
    setScannedText(null);
    setMatchedItem(null);
    setManualCode('');
    setCameraError(null);
    handledScanRef.current = false;

    const timer = window.setTimeout(() => {
      void startScanner(scanMode);
    }, 120);

    return () => {
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [isOpen, scanMode, startScanner, stopScanner]);

  if (!isOpen) return null;

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return;
    const nextIdx = (cameraIndex + 1) % cameras.length;
    setCameraIndex(nextIdx);
    void startScanner(scanMode, cameras[nextIdx].id);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningFile(true);
    setCameraError(null);
    try {
      await stopScanner();
      const formatsToSupport =
        scanMode === 'qr'
          ? QR_FORMATS
          : scanMode === 'barcode'
            ? BARCODE_FORMATS
            : [...QR_FORMATS, ...BARCODE_FORMATS];
      const tempScanner = new Html5Qrcode(regionIdRef.current, {
        formatsToSupport,
        verbose: false,
      });
      scannerRef.current = tempScanner;
      const result = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      handledScanRef.current = false;
      await handleDecodedCode(result);
    } catch {
      setCameraError(
        'Nenhum QR Code ou código de barras foi identificado nessa imagem. Tente uma foto mais nítida e bem iluminada.'
      );
    } finally {
      setScanningFile(false);
      e.target.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    handledScanRef.current = false;
    void handleDecodedCode(code);
  };

  const handleScanAgain = () => {
    setScannedText(null);
    setMatchedItem(null);
    setManualCode('');
    handledScanRef.current = false;
    void startScanner(scanMode, cameras[cameraIndex]?.id);
  };

  const caStatus = matchedItem?.validadeCa ? getCaStatus(matchedItem.validadeCa) : 'none';

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
      onClick={() => {
        void stopScanner();
        onClose();
      }}
    >
      <div
        className="bg-white border border-slate-300 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="w-4 h-4 text-sky-700 shrink-0" />
            <h2
              id="scanner-modal-title"
              className="text-xs sm:text-sm font-bold text-slate-950 uppercase tracking-wide truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopScanner();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Fechar leitor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {/* Scan Mode Selector */}
          {!scannedText && (
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200">
              {(
                [
                  { id: 'all', label: 'QR + BARRA', icon: Camera },
                  { id: 'qr', label: 'QR CODE', icon: QrCode },
                  { id: 'barcode', label: 'CÓD. BARRAS', icon: ScanBarcode },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = scanMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setScanMode(tab.id)}
                    className={`py-1.5 px-2 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-950 border border-slate-200 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Camera Preview Area (kept mounted so html5-qrcode can always bind cleanly) */}
          <div className={scannedText ? 'hidden' : 'space-y-2.5'}>
            <div className="relative bg-slate-950 border border-slate-800 overflow-hidden min-h-[260px] flex items-center justify-center">
              <div id={regionIdRef.current} className="w-full" />
              {startingCamera && (
                <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-white text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin text-sky-400" />
                  <span>Iniciando câmera...</span>
                </div>
              )}
              {cameraActive && cameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="absolute top-2 right-2 px-2.5 py-1.5 text-[11px] font-medium bg-slate-900/85 text-white border border-slate-700 hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Trocar câmera</span>
                </button>
              )}
            </div>

            {cameraError && (
              <div
                role="alert"
                className="p-3 bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed"
              >
                {cameraError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={scanningFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <ImageUp className="w-3.5 h-3.5" />
                <span>{scanningFile ? 'LENDO IMAGEM...' : 'LER DE FOTO / IMAGEM'}</span>
              </button>

              {!cameraActive && !startingCamera && (
                <button
                  type="button"
                  onClick={() => void startScanner(scanMode, cameras[cameraIndex]?.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>ATIVAR CÂMERA</span>
                </button>
              )}
            </div>

            {/* Manual fallback */}
            <form
              onSubmit={handleManualSubmit}
              className="pt-2.5 border-t border-slate-200 flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Ou digite/bipe o código (ex: BOT034, CA, patrimônio)..."
                  className="w-full pl-8 pr-3 py-2 text-xs font-mono border border-slate-300 focus:border-sky-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer uppercase shrink-0"
              >
                Buscar
              </button>
            </form>
          </div>

          {/* Scan Result Card */}
          {scannedText && (
            <div className="space-y-3">
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Código lido
                  </div>
                  <div className="text-sm font-mono font-bold text-slate-950 break-all">
                    {scannedText}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(scannedText);
                    onToast?.('Código copiado para a área de transferência.');
                  }}
                  className="p-1.5 border border-slate-300 bg-white text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
                  title="Copiar código"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>

              {matchedItem ? (
                <div className="border border-emerald-300 bg-emerald-50/60 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-emerald-900">
                        {matchedItem.idCodigo}
                      </div>
                      <div className="text-sm font-bold text-slate-950 leading-snug">
                        {matchedItem.descricao}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-700">
                        <span>
                          Saldo: <strong>{matchedItem.saldo}</strong> {matchedItem.unidade}
                        </span>
                        {matchedItem.ca && <span>CA: {matchedItem.ca}</span>}
                        {matchedItem.validadeCa && (
                          <span
                            className={
                              caStatus === 'expired'
                                ? 'text-red-700 font-bold'
                                : caStatus === 'expiring'
                                  ? 'text-amber-700 font-bold'
                                  : ''
                            }
                          >
                            Val.: {matchedItem.validadeCa}
                          </span>
                        )}
                        {matchedItem.patrimonio && (
                          <span>Patr.: {matchedItem.patrimonio}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {onSelectItem && selectOnly ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectItem(matchedItem, scannedText);
                          onClose();
                        }}
                        className="px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer uppercase"
                      >
                        Selecionar Item
                      </button>
                    ) : (
                      <>
                        {onOpenMovement && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenMovement(matchedItem);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-sky-700 text-white hover:bg-sky-800 cursor-pointer uppercase"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>Movimentar</span>
                          </button>
                        )}
                        {onEditItem && (
                          <button
                            type="button"
                            onClick={() => {
                              onEditItem(matchedItem);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer uppercase"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                        {onFilterByCode && (
                          <button
                            type="button"
                            onClick={() => {
                              onFilterByCode(matchedItem.idCodigo);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer uppercase"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span>Ver no Estoque</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="border border-amber-200 bg-amber-50 p-3.5 space-y-2.5 text-xs text-amber-950">
                  <p>
                    Nenhum equipamento cadastrado correspondeu a este código.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {onRegisterWithOcr && (
                      <button
                        type="button"
                        onClick={() => {
                          onRegisterWithOcr(scannedText);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky-700 text-white hover:bg-sky-800 cursor-pointer uppercase"
                      >
                        <ScanText className="w-3.5 h-3.5" />
                        <span>Cadastrar com OCR</span>
                      </button>
                    )}
                    {onFilterByCode && (
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByCode(scannedText);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-400 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer uppercase"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Buscar no Estoque</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleScanAgain}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer uppercase"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Ler outro código</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer uppercase"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
