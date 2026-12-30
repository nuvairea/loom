import { emptyMessage, masonry, imageCount } from './dom.js';
import { refreshStorageMeter } from './meter.js';
import * as storage from './storage.js';

function shapeFor(key) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return hash % 6;
}

export function createMoodboardItem({
  url,
  images,
  grid,
  showModal,
  revokeOnRemove = false,
  meta = null
}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'moodboard-item';

  const content = document.createElement('div');
  content.className = 'item-content';

  const img = document.createElement('img');
  if (!url.startsWith('blob:')) {
    img.crossOrigin = 'anonymous';
  }
  img.src = url;
  img.draggable = false;
  img.addEventListener('dragstart', event => event.preventDefault());

  const removeBtn = document.createElement('button');
  removeBtn.className = 'remove-btn';
  removeBtn.innerHTML = '<span class="material-symbols-outlined">close</span>';

  if (meta && meta.entryId) {
    wrapper.dataset.entryId = meta.entryId;
  }

  // stable per tile: entry id when persisted, url otherwise
  wrapper.dataset.shape = shapeFor((meta && meta.entryId) || url);

  let settle;
  const ready = new Promise(resolve => { settle = resolve; });

  let muuriItem = null;

  removeBtn.addEventListener('click', () => {
    if (!muuriItem) return;

    showModal({
      title: 'Remove this image?',
      message: 'This will remove the image from your weave.',
      actions: [
        {
          label: 'Remove',
          style: 'danger',
          onClick: () => {
            wrapper.classList.add('fade-out');

            wrapper.addEventListener('transitionend', function handler(event) {
              if (event.propertyName !== 'opacity') return;
              wrapper.removeEventListener('transitionend', handler);

              grid.remove([muuriItem], { removeElements: true });
              grid.layout();

              const index = images.indexOf(url);
              if (index > -1) images.splice(index, 1);

              if (revokeOnRemove) URL.revokeObjectURL(url);
              // remove persisted entry if applicable
              const entryId = wrapper.dataset.entryId;
              if (entryId) storage.removeEntry(entryId).catch(err => console.warn('Failed to remove entry:', err));

              updateEmptyMessage(images);
            });
          }
        },
        { label: 'Cancel', style: 'primary' }
      ]
    });
  });

  content.append(img, removeBtn);
  wrapper.appendChild(content);
  masonry.appendChild(wrapper);

  img.onload = () => {
    if (!wrapper.isConnected) {
      settle();
      return;
    }
    // pill only on wide images and only for tiles that would otherwise be plain
    if (wrapper.dataset.shape === '0' && img.naturalWidth / img.naturalHeight >= 1.6) {
      wrapper.dataset.shape = 'pill';
    }
    grid.add(wrapper);
    muuriItem = grid.getItem(wrapper);
    grid.refreshItems().layout();
    wrapper.classList.add('fade-in');
    updateEmptyMessage(images);
    settle();
  };

  img.onerror = () => {
    if (!wrapper.isConnected) {
      settle();
      return;
    }
    console.error("Image failed to load:", url);
    wrapper.classList.add('broken-image');

    const overlay = document.createElement('div');
    overlay.className = 'broken-overlay';
    overlay.innerHTML = `
      <div class="broken-text">Failed to load</div>
      <div class="broken-actions">
        <button class="broken-retry loom-modal-btn primary">Retry</button>
        <button class="broken-remove loom-modal-btn danger">Remove</button>
      </div>
    `;

    content.appendChild(overlay);
    updateEmptyMessage(images);
    settle();

    const retryBtn = overlay.querySelector('.broken-retry');
    const removeBtn = overlay.querySelector('.broken-remove');

    retryBtn.addEventListener('click', () => {
      if (url.startsWith('blob:')) {
        showModal({
          title: 'Cannot retry',
          message: 'Local uploads cannot be retried. Please re-upload the image.',
          actions: [{ label: 'Ok', style: 'primary' }]
        });
        return;
      }

      overlay.classList.add('hidden');

      const onLoad = () => {
        overlay.remove();
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
        updateEmptyMessage(images);
      };

      const onError = () => {
        overlay.classList.remove('hidden');
        img.removeEventListener('load', onLoad);
        img.removeEventListener('error', onError);
      };

      img.addEventListener('load', onLoad);
      img.addEventListener('error', onError);
      img.src = url + (url.includes('?') ? '&' : '?') + '_=' + Date.now();
    });

    removeBtn.addEventListener('click', () => {
      showModal({
        title: 'Remove this image?',
        message: 'This will remove the image from your weave.',
        actions: [
          {
            label: 'Remove',
            style: 'danger',
            onClick: () => {
              if (muuriItem) {
                grid.remove([muuriItem], { removeElements: true });
                grid.layout();
              } else {
                wrapper.remove();
              }

              const index = images.indexOf(url);
              if (index > -1) images.splice(index, 1);

              if (revokeOnRemove) URL.revokeObjectURL(url);
              const entryId = wrapper.dataset.entryId;
              if (entryId) storage.removeEntry(entryId).catch(err => console.warn('Failed to remove entry:', err));
              updateEmptyMessage(images);
            }
          },
          { label: 'Cancel', style: 'primary' }
        ]
      });
    });
  };

  return ready;
}

// 10-bump scalloped circle
const SCALLOP = 'M' + Array.from({ length: 120 }, (_, i) => {
  const t = (i / 120) * Math.PI * 2;
  const r = 90 + 7 * Math.cos(10 * t);
  return `${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`;
}).join('L') + 'Z';

export function updateEmptyMessage(images, onUploadClick) {
  const hasItems = images.length > 0;
  imageCount.innerHTML = `<span class="count-num">${images.length}</span><span class="count-label">image${images.length === 1 ? '' : 's'}</span>`;
  imageCount.classList.toggle('hidden', !hasItems);
  refreshStorageMeter();

  emptyMessage.innerHTML = `
    <button class="empty-blob" type="button" aria-label="Upload your first image">
      <svg viewBox="-100 -100 200 200" aria-hidden="true">
        <path class="blob-shape" d="${SCALLOP}" />
        <path class="blob-plus" d="M-22 0H22M0-22V22" />
      </svg>
    </button>
    <span class="empty-title">Start weaving</span>
    <span class="empty-sub">Add your first image.</span>
  `;

  const uploadBtn = emptyMessage.querySelector('.empty-blob');
  const uploadAction = typeof onUploadClick === 'function'
    ? onUploadClick
    : () => document.getElementById('upload-btn')?.click();

  if (uploadBtn) {
    uploadBtn.addEventListener('click', uploadAction);
  }

  emptyMessage.classList.toggle('hidden', hasItems);
}