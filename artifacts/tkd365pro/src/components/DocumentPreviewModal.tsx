'use client';
import React, { useEffect, useState } from 'react';
import { X, Download, ExternalLink, FileText, ZoomIn, ZoomOut, RotateCw, Loader2 } from 'lucide-react';

interface DocumentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  label: string;
}

function getDocType(url: string): 'image' | 'pdf' | 'unknown' {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.pdf')) return 'pdf';
  if (/\.(jpg|jpeg|png|gif|webp|bmp|svg)$/.test(lower)) return 'image';
  // Supabase storage URLs often have no extension — try to detect from path
  if (lower.includes('.pdf')) return 'pdf';
  if (/\.(jpg|jpeg|png|gif|webp)/.test(lower)) return 'image';
  return 'unknown';
}

export default function DocumentPreviewModal({ isOpen, onClose, url, label }: DocumentPreviewModalProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const docType = getDocType(url);

  // Reset state when modal opens with a new document
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setRotation(0);
      setImgLoaded(false);
      setImgError(false);
    }
  }, [isOpen, url]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleZoomIn = () => setZoom(z => Math.min(z + 0.25, 3));
  const handleZoomOut = () => setZoom(z => Math.max(z - 0.25, 0.5));
  const handleRotate = () => setRotation(r => (r + 90) % 360);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.75)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900">{label}</h2>
              <p className="text-xs text-gray-400 capitalize">{docType === 'unknown' ? 'Document' : docType === 'pdf' ? 'PDF' : 'Image'}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Image controls */}
            {docType === 'image' && imgLoaded && (
              <>
                <button
                  onClick={handleZoomOut}
                  disabled={zoom <= 0.5}
                  title="Zoom arrière"
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 disabled:opacity-40 transition-colors"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs text-gray-500 w-10 text-center">{Math.round(zoom * 100)}%</span>
                <button
                  onClick={handleZoomIn}
                  disabled={zoom >= 3}
                  title="Zoom avant"
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 disabled:opacity-40 transition-colors"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={handleRotate}
                  title="Pivoter"
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <div className="w-px h-5 bg-gray-200 mx-1" />
              </>
            )}

            {/* Download */}
            <a
              href={url}
              download
              target="_blank"
              rel="noopener noreferrer"
              title="Télécharger"
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 transition-colors"
            >
              <Download className="w-4 h-4" />
            </a>

            {/* Open in new tab */}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title="Ouvrir dans un nouvel onglet"
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            {/* Close */}
            <button
              onClick={onClose}
              title="Fermer"
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 hover:bg-red-50 hover:border-red-200 hover:text-red-600 text-gray-600 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Preview body ── */}
        <div className="flex-1 overflow-auto bg-gray-100 flex items-center justify-center min-h-0 p-4">
          {docType === 'image' && (
            <div className="relative flex items-center justify-center w-full h-full">
              {!imgLoaded && !imgError && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
                </div>
              )}
              {imgError ? (
                <div className="text-center py-12">
                  <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-sm text-gray-500 font-medium">Impossible de charger l'image</p>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ouvrir dans un nouvel onglet
                  </a>
                </div>
              ) : (
                <img
                  src={url}
                  alt={label}
                  onLoad={() => setImgLoaded(true)}
                  onError={() => { setImgError(true); setImgLoaded(true); }}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-md transition-transform duration-200"
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    opacity: imgLoaded ? 1 : 0,
                    transition: 'transform 0.2s ease, opacity 0.2s ease',
                  }}
                />
              )}
            </div>
          )}

          {docType === 'pdf' && (
            <div className="w-full h-full min-h-[500px] flex flex-col">
              <iframe
                src={`${url}#toolbar=1&navpanes=0&scrollbar=1`}
                title={label}
                className="w-full flex-1 rounded-lg border border-gray-200 bg-white"
                style={{ minHeight: '500px' }}
              />
            </div>
          )}

          {docType === 'unknown' && (
            <div className="text-center py-16">
              <FileText className="w-14 h-14 text-gray-300 mx-auto mb-4" />
              <p className="text-sm font-semibold text-gray-600 mb-1">Aperçu non disponible</p>
              <p className="text-xs text-gray-400 mb-5">Ce type de fichier ne peut pas être prévisualisé directement.</p>
              <div className="flex items-center justify-center gap-3">
                <a
                  href={url}
                  download
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Télécharger
                </a>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  Ouvrir
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
