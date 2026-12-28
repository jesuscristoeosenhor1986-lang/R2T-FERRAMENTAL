import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  onAction?: () => void;
}

export function PWAInstallButton({ className = '', onAction }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onAction?.();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`w-full inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-sky-900 hover:bg-sky-50 transition-colors cursor-pointer ${className}`}
        title="Instalar aplicativo no celular ou computador"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isInstallable ? 'INSTALAR APP (ANDROID/PC)' : 'INSTALAR NO CELULAR / APK'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white border border-slate-300 shadow-2xl w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-sky-700 shrink-0" />
                <h3
                  id="pwa-install-guide-title"
                  className="text-sm font-bold text-slate-950 uppercase tracking-wide"
                >
                  Instalar no Celular / Gerar APK
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <p className="font-semibold text-slate-900">No iPhone / iPad (Safari):</p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    Toque no botão <strong>Compartilhar</strong> na barra do Safari.
                  </li>
                  <li>
                    Role e selecione <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>Confirme tocando em <strong>Adicionar</strong>.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
                <div className="p-3 bg-sky-50 border border-sky-200 space-y-1.5">
                  <p className="font-semibold text-sky-950">
                    Instalação direta no Android (Chrome):
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-sky-900">
                    <li>Abra o link publicado do aplicativo no Chrome do celular.</li>
                    <li>
                      Toque no menu <strong>⋮</strong> (canto superior direito).
                    </li>
                    <li>
                      Toque em <strong>Instalar aplicativo</strong> ou{' '}
                      <strong>Adicionar à tela inicial</strong>.
                    </li>
                  </ol>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Para empacotar em arquivo .APK (Android):
                  </p>
                  <p>
                    Este app já está configurado como <strong>PWA completo</strong> (manifest, ícones R2 e modo offline). Após publicar o app, basta informar a URL publicada em uma ferramenta como <strong>PWABuilder</strong> ou <strong>Bubblewrap</strong> para baixar o arquivo <code>.apk</code> assinado.
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  onAction?.();
                }}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer uppercase"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 bg-amber-600 text-white px-3 py-1.5 text-xs font-medium shadow-lg no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modo offline — exibindo dados em cache.</span>
    </div>
  );
}
