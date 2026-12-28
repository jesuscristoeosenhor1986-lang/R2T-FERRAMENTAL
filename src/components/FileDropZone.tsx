import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface FileDropZoneProps {
  accept: string;
  title: string;
  subtitle: string;
  loading?: boolean;
  loadingLabel?: string;
  compact?: boolean;
  onFileSelect: (file: File) => void;
}

export function FileDropZone({
  accept,
  title,
  subtitle,
  loading = false,
  loadingLabel = 'IMPORTANDO ARQUIVO...',
  compact = false,
  onFileSelect,
}: FileDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (loading) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (loading) return;
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (loading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelect(file);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelect(file);
    }
    e.target.value = '';
  };

  const handleClick = () => {
    if (!loading) {
      inputRef.current?.click();
    }
  };

  return (
    <div
      role="button"
      tabIndex={loading ? -1 : 0}
      aria-label={title}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (loading) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border-2 border-dashed transition-colors select-none cursor-pointer flex items-center justify-center text-center ${
        compact ? 'px-4 py-2 gap-3 flex-wrap' : 'px-5 py-5 flex-col gap-1.5'
      } ${
        loading
          ? 'border-slate-300 bg-slate-50 text-slate-500 cursor-wait opacity-75'
          : isDragging
            ? 'border-sky-600 bg-sky-50 text-sky-900'
            : 'border-slate-300 bg-white text-slate-700 hover:border-sky-600 hover:bg-sky-50/40'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleInputChange}
        className="hidden"
      />
      <Upload
        className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} shrink-0 ${
          isDragging ? 'text-sky-700' : 'text-slate-500'
        }`}
      />
      <span className="text-xs font-semibold tracking-wide">
        {loading
          ? loadingLabel
          : isDragging
            ? 'SOLTE O ARQUIVO AQUI PARA IMPORTAR'
            : title}
      </span>
      {!loading && (
        <span className={`text-[11px] ${isDragging ? 'text-sky-800' : 'text-slate-500'}`}>
          {subtitle}
        </span>
      )}
    </div>
  );
}
