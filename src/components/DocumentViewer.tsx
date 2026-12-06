import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileText,
  RotateCcw,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatFileSize } from '../lib/format';

export interface ViewableDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  source?: 'scan_local' | 'gmail_pj';
}

interface DocumentViewerProps {
  documents: ViewableDocument[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  onRemove?: (id: string) => void;
  emptyLabel?: string;
  heightClass?: string;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  documents,
  selectedId,
  onSelect,
  onRemove,
  emptyLabel = 'Aucun document numérisé sélectionné.',
  heightClass = 'h-[480px]',
}) => {
  const [internalSelectedId, setInternalSelectedId] = useState<string>('');
  const [zoom, setZoom] = useState<number>(100);
  const [rotation, setRotation] = useState<number>(0);

  const activeDoc = useMemo(() => {
    if (documents.length === 0) return null;
    const targetId = selectedId ?? internalSelectedId;
    return documents.find((d) => d.id === targetId) ?? documents[0];
  }, [documents, selectedId, internalSelectedId]);

  const objectUrl = useMemo(() => {
    if (!activeDoc) return '';
    return URL.createObjectURL(activeDoc.blob);
  }, [activeDoc]);

  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  useEffect(() => {
    setZoom(100);
    setRotation(0);
  }, [activeDoc?.id]);

  if (documents.length === 0 || !activeDoc) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 text-center ${heightClass}`}
      >
        <FileText className="w-8 h-8 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-700">{emptyLabel}</p>
        <p className="mt-1 text-xs text-slate-500">
          Formats pris en charge : PDF, PNG, JPEG, WebP.
        </p>
      </div>
    );
  }

  const isImage = activeDoc.mimeType.startsWith('image/');
  const isPdf =
    activeDoc.mimeType === 'application/pdf' ||
    activeDoc.fileName.toLowerCase().endsWith('.pdf');

  const handleSelect = (id: string) => {
    setInternalSelectedId(id);
    onSelect?.(id);
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = activeDoc.fileName;
    a.click();
  };

  return (
    <div className="flex flex-col rounded-md border border-slate-200 bg-white overflow-hidden">
      {/* Attachment tabs if multiple files */}
      {documents.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-2 py-1.5">
          {documents.map((doc) => {
            const isActive = doc.id === activeDoc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => handleSelect(doc.id)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="max-w-[160px] truncate">{doc.fileName}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="min-w-0 flex items-center gap-2 text-slate-600">
          <span className="font-medium text-slate-900 truncate max-w-[200px]">
            {activeDoc.fileName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-500">
            {formatFileSize(activeDoc.sizeBytes)}
          </span>
          {activeDoc.source && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500">
                {activeDoc.source === 'gmail_pj' ? 'Pièce Gmail' : 'Scan local'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          {isImage && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                title="Zoom arrière"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums text-slate-700 px-1 min-w-[42px] text-center">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(250, z + 25))}
                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                title="Zoom avant"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                title="Pivoter à 90°"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(100);
                  setRotation(0);
                }}
                className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                title="Réinitialiser l'affichage"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Télécharger une copie"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Télécharger</span>
          </button>

          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(activeDoc.id)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-red-700 hover:bg-red-50 cursor-pointer"
              title="Retirer cette pièce"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Preview Canvas */}
      <div
        className={`relative overflow-auto bg-slate-100 flex items-center justify-center p-4 ${heightClass}`}
      >
        {isImage ? (
          <img
            src={objectUrl}
            alt={activeDoc.fileName}
            referrerPolicy="no-referrer"
            style={{
              transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
              transition: 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="max-h-full max-w-full object-contain shadow-xs bg-white"
          />
        ) : isPdf ? (
          <iframe
            src={objectUrl}
            title={activeDoc.fileName}
            className="w-full h-full rounded border border-slate-200 bg-white"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center p-6 bg-white rounded-md border border-slate-200">
            <FileText className="w-10 h-10 text-slate-400 mb-2" />
            <p className="text-sm font-medium text-slate-900">
              {activeDoc.fileName}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Aperçu direct indisponible pour ce type de fichier ({activeDoc.mimeType}).
            </p>
            <button
              type="button"
              onClick={handleDownload}
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ouvrir / Télécharger
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
