import { useState } from 'react';
import type { ImageAsset } from '../../shared/protocol';

interface ImageDrawerProps {
  images: ImageAsset[];
  isRunning: boolean;
  onPickImages: () => void;
  onDropFiles: (files: FileList) => void;
  onInsertImage: (asset: ImageAsset) => void;
  onRemoveImage: (id: string) => void;
}

export function ImageDrawer({
  images,
  isRunning,
  onPickImages,
  onDropFiles,
  onInsertImage,
  onRemoveImage,
}: ImageDrawerProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <div className="image-drawer" aria-label="画像管理">
      <div
        className={`dropzone ${isDragOver ? 'dragover' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isRunning) setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (isRunning) return;
          if (e.dataTransfer.files.length > 0) {
            onDropFiles(e.dataTransfer.files);
          }
        }}
      >
        <div className="muted">画像をドロップ、またはファイルを選択（PNG / JPG / WebP）</div>
        <button type="button" className="small" disabled={isRunning} onClick={onPickImages}>
          画像を追加
        </button>
      </div>

      {images.length > 0 && (
        <div className="image-list">
          {images.map((img) => (
            <div key={img.id} className="image-item">
              <img className="image-thumb" src={img.dataUrl} alt={img.name} />
              <div className="image-meta">
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <span className="badge">{img.id}</span>
                  <span className="image-name" title={img.name}>
                    {img.name}
                  </span>
                </div>
                <div className="muted tabular">
                  {img.width}×{img.height}
                </div>
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="small"
                  disabled={isRunning}
                  onClick={() => onInsertImage(img)}
                >
                  挿入
                </button>
                <button
                  type="button"
                  className="small ghost"
                  disabled={isRunning}
                  onClick={() => onRemoveImage(img.id)}
                >
                  削除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="muted">画像の貼り付け時は一時的にクリップボードを使用します。</div>
    </div>
  );
}
