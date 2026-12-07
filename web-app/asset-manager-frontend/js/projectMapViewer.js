/**
 * Project Map interactive viewer.
 * Uses Konva when available; otherwise a 2D canvas fallback.
 * Marker coordinates are normalized 0–1 against the rendered image.
 */

import { MARKER_KINDS, clampMarkerSize, hidesWhenAttached, isColorKind, markerKind } from './projectMapMarkers.js?v=1.4';

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[data-pm-src="${src}"]`);
        if (existing && window.Konva) return resolve(window.Konva);
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.dataset.pmSrc = src;
        script.onload = () => resolve(window.Konva);
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.head.appendChild(script);
    });
}

export async function ensureKonva() {
    if (window.Konva) return window.Konva;
    try {
        await loadScript('/js/vendor/konva.min.js');
    } catch (_) {
        await loadScript('https://unpkg.com/konva@9/konva.min.js');
    }
    return window.Konva;
}

async function loadImage(url) {
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('Map image failed to load');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            img.dataset.objectUrl = objectUrl;
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Map image failed to load'));
        };
        img.src = objectUrl;
    });
}

export function createMapViewer(host, options) {
    const opts = options || {};
    let stage = null;
    let imageLayer = null;
    let markerLayer = null;
    let konvaImage = null;
    let imageNode = null;
    let markers = [];
    let placeMode = false;
    let attachMode = false;
    let attachParentId = null;
    let selectedId = null;
    let suppressClick = false;
    let destroyed = false;
    const listeners = [];
    const iconImages = Object.create(null);

    function loadKindIcon(kind) {
        if (iconImages[kind.id]) return Promise.resolve(iconImages[kind.id]);
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                iconImages[kind.id] = img;
                resolve(img);
            };
            img.onerror = () => resolve(null);
            img.src = kind.icon;
        });
    }

    function emit(name, detail) {
        const fn = opts[name];
        if (typeof fn === 'function') fn(detail);
    }

    function naturalSize() {
        if (!imageNode) return { width: 1, height: 1 };
        return { width: imageNode.width || 1, height: imageNode.height || 1 };
    }

    function imagePointFromStage(pos) {
        if (!konvaImage) return null;
        const transform = konvaImage.getAbsoluteTransform().copy().invert();
        const local = transform.point(pos);
        const { width, height } = naturalSize();
        return {
            x: Math.min(1, Math.max(0, local.x / width)),
            y: Math.min(1, Math.max(0, local.y / height))
        };
    }

    function hexToRgba(hex, alpha) {
        const raw = String(hex || '#2563EB').replace('#', '');
        const n = parseInt(raw, 16);
        if (!Number.isFinite(n)) return `rgba(37, 99, 235, ${alpha})`;
        const r = (n >> 16) & 255;
        const g = (n >> 8) & 255;
        const b = n & 255;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function sortedMarkers() {
        return [...markers].sort((a, b) => {
            const ac = isColorKind(a.marker_type) ? 0 : 1;
            const bc = isColorKind(b.marker_type) ? 0 : 1;
            if (ac !== bc) return ac - bc;
            const areaA = (Number(a.width) || 0) * (Number(a.height) || 0);
            const areaB = (Number(b.width) || 0) * (Number(b.height) || 0);
            return areaB - areaA;
        });
    }

    function viewScale() {
        return Math.max(0.0001, stage ? Math.abs(stage.scaleX()) : 1);
    }

    function imagePx(screenPx) {
        return screenPx / viewScale();
    }

    function pinRadius(marker) {
        return Math.max(26 * clampMarkerSize(marker && marker.size), imagePx(18));
    }

    function pointerOnStage() {
        if (!stage) return null;
        return stage.getPointerPosition() || null;
    }

    function parentAtPointer(exceptId, pointerPos, pad) {
        if (!stage || !markerLayer) return null;
        const pointer = pointerPos || pointerOnStage();
        if (!pointer) return null;
        const edge = Number.isFinite(pad) ? pad : 8;
        let best = null;
        let bestDist = Infinity;
        markerLayer.find('.color-tag').forEach((group) => {
            const markerId = String(group.getAttr('markerId') || '');
            if (exceptId && markerId === String(exceptId)) return;
            const body = group.findOne('.color-body');
            if (!body) return;
            const box = body.getClientRect();
            if (
                pointer.x < box.x + edge
                || pointer.x > box.x + box.width - edge
                || pointer.y < box.y + edge
                || pointer.y > box.y + box.height - edge
            ) return;
            const dx = pointer.x - (box.x + box.width / 2);
            const dy = pointer.y - (box.y + box.height / 2);
            const dist = dx * dx + dy * dy;
            if (dist < bestDist) {
                bestDist = dist;
                best = markers.find((m) => String(m.id) === markerId) || null;
            }
        });
        return best;
    }

    function parentAt(normX, normY, exceptId) {
        if (!konvaImage) return null;
        const { width, height } = naturalSize();
        const abs = konvaImage.getAbsoluteTransform().point({
            x: Number(normX) * width,
            y: Number(normY) * height
        });
        return parentAtPointer(exceptId, abs, 0);
    }

    function highlightDropTarget(parentId) {
        if (!markerLayer) return;
        markerLayer.find('.color-tag').forEach((group) => {
            const body = group.findOne('.color-body');
            if (!body) return;
            const hit = parentId && String(group.getAttr('markerId')) === String(parentId);
            body.stroke(hit ? '#f59e0b' : (group.getAttr('tagColor') || '#2563EB'));
            body.strokeWidth(hit ? imagePx(3) : imagePx(2));
            body.dash(hit ? [imagePx(8), imagePx(5)] : []);
        });
        markerLayer.batchDraw();
        if (host) host.style.cursor = parentId ? 'copy' : (placeMode ? 'crosshair' : 'grab');
    }

    function childrenOf(parentId) {
        return markers.filter((m) => String(m.parent_id || '') === String(parentId) && !isColorKind(m.marker_type));
    }

    const CHIP_MIN = 20;
    const CHIP_PAD_MIN = 6;
    const CHIP_GAP_MIN = 4;
    const CHIP_COLS = 4;

    function minParentPixels(count) {
        const n = Math.max(1, Number(count) || 0);
        const cols = Math.min(CHIP_COLS, n);
        const rows = Math.ceil(n / cols);
        return {
            w: CHIP_PAD_MIN * 2 + cols * CHIP_MIN + (cols - 1) * CHIP_GAP_MIN,
            h: CHIP_PAD_MIN * 2 + rows * CHIP_MIN + (rows - 1) * CHIP_GAP_MIN
        };
    }

    function layoutChipsInBox(count, boxW, boxH) {
        const n = Math.max(1, Number(count) || 0);
        const pad = Math.max(CHIP_PAD_MIN, Math.min(boxW, boxH) * 0.08);
        const gap = Math.max(CHIP_GAP_MIN, pad * 0.45);
        let best = { cols: 1, chip: 0, pad, gap };
        const maxCols = Math.min(CHIP_COLS, n);
        for (let cols = 1; cols <= maxCols; cols += 1) {
            const rows = Math.ceil(n / cols);
            const chipW = (boxW - pad * 2 - (cols - 1) * gap) / cols;
            const chipH = (boxH - pad * 2 - (rows - 1) * gap) / rows;
            const chip = Math.min(chipW, chipH);
            if (chip > best.chip) best = { cols, chip, pad, gap };
        }
        if (best.chip < 8) best.chip = 8;
        return best;
    }

    function sizeForChipCount(count) {
        const { width, height } = naturalSize();
        const box = minParentPixels(count);
        return {
            width: Math.min(0.45, Math.max(8 / width, box.w / width)),
            height: Math.min(0.45, Math.max(8 / height, box.h / height))
        };
    }

    function emitChange() {
        emit('onChange', markers.map((m) => ({ ...m })));
    }

    function commitResize(marker, group) {
        if (!marker || !group) return;
        const { width: w, height: h } = naturalSize();
        const scaleX = group.scaleX();
        const scaleY = group.scaleY();
        if (isColorKind(marker.marker_type)) {
            const rect = group.findOne('.color-body');
            const nextW = Math.max(16, (rect ? rect.width() : 40) * scaleX);
            const nextH = Math.max(16, (rect ? rect.height() : 40) * scaleY);
            marker.width = Math.min(1, Math.max(0.015, nextW / w));
            marker.height = Math.min(1, Math.max(0.015, nextH / h));
            marker.x = Math.min(1, Math.max(0, group.x() / w));
            marker.y = Math.min(1, Math.max(0, group.y() / h));
            if (rect) {
                rect.width(nextW);
                rect.height(nextH);
            }
            drawMarkers();
            return;
        } else {
            const circle = group.findOne('Circle');
            const nextRadius = Math.max(8, (circle ? circle.radius() : 26) * Math.abs(scaleX));
            marker.size = clampMarkerSize(nextRadius / 26);
            marker.x = Math.min(1, Math.max(0, group.x() / w));
            marker.y = Math.min(1, Math.max(0, group.y() / h));
            if (circle) circle.radius(nextRadius);
            const icon = group.findOne('.pin-icon');
            if (icon) {
                const side = Math.max(40 * marker.size, imagePx(28));
                icon.x(-side / 2);
                icon.y(-side / 2);
                icon.width(side);
                icon.height(side);
            }
        }
        group.scale({ x: 1, y: 1 });
        group.getLayer()?.batchDraw();
    }

    function drawMarkers() {
        if (!markerLayer || !window.Konva || !imageNode) return;
        markerLayer.destroyChildren();
        const { width, height } = naturalSize();
        let selectedGroup = null;
        let selectedMarker = null;
        sortedMarkers().forEach((marker) => {
            if (marker.parent_id && !isColorKind(marker.marker_type)) return;
            const kind = markerKind(marker.marker_type);
            const selected = marker.id === selectedId;
            const color = isColorKind(marker.marker_type);
            const group = new window.Konva.Group({
                x: marker.x * width,
                y: marker.y * height,
                draggable: !placeMode && !attachMode,
                name: color ? 'color-tag' : 'icon-tag'
            });
            group.setAttr('markerId', String(marker.id));
            if (color) group.setAttr('tagColor', marker.color || '#2563EB');
            if (color) {
                const boxW = Math.max(24, (Number(marker.width) || 0.12) * width);
                const boxH = Math.max(24, (Number(marker.height) || 0.1) * height);
                group.add(new window.Konva.Rect({
                    x: 0,
                    y: 0,
                    width: boxW,
                    height: boxH,
                    fill: hexToRgba(marker.color, 0.28),
                    stroke: selected ? '#f59e0b' : (marker.color || '#2563EB'),
                    strokeWidth: selected ? 3 : 2,
                    cornerRadius: Math.min(10, Math.min(boxW, boxH) * 0.08),
                    name: 'color-body'
                }));
                const visibleKids = childrenOf(marker.id).filter((child) => !hidesWhenAttached(child.marker_type));
                const layout = layoutChipsInBox(visibleKids.length, boxW, boxH);
                const pad = layout.pad;
                const chip = layout.chip;
                const stride = layout.chip + layout.gap;
                const cols = layout.cols;
                visibleKids.forEach((child, index) => {
                    const col = index % cols;
                    const row = Math.floor(index / cols);
                    const cx = pad + chip / 2 + col * stride;
                    const cy = pad + chip / 2 + row * stride;
                    if (cx + chip / 2 > boxW - 1 || cy + chip / 2 > boxH - 1) return;
                    const childIcon = iconImages[markerKind(child.marker_type).id];
                    group.add(new window.Konva.Circle({
                        x: cx,
                        y: cy,
                        radius: chip / 2,
                        fill: '#FFFFFF',
                        stroke: marker.color || '#2563EB',
                        strokeWidth: 1.5,
                        listening: false
                    }));
                    if (childIcon) {
                        group.add(new window.Konva.Image({
                            image: childIcon,
                            x: cx - chip * 0.4,
                            y: cy - chip * 0.4,
                            width: chip * 0.8,
                            height: chip * 0.8,
                            listening: false
                        }));
                    }
                });
            } else {
                const r = 26 * clampMarkerSize(marker.size);
                group.add(new window.Konva.Circle({
                    radius: r,
                    fill: selected ? '#FEF3C7' : '#FFFFFF',
                    stroke: selected ? '#f59e0b' : '#111827',
                    strokeWidth: selected ? 3 : 2,
                    hitFunc(ctx) {
                        ctx.beginPath();
                        ctx.arc(0, 0, Math.max(r, imagePx(16)), 0, Math.PI * 2, false);
                        ctx.closePath();
                        ctx.fillStrokeShape(this);
                    }
                }));
                const icon = iconImages[kind.id];
                if (icon) {
                    const side = 40 * clampMarkerSize(marker.size);
                    group.add(new window.Konva.Image({
                        image: icon,
                        x: -side / 2,
                        y: -side / 2,
                        width: side,
                        height: side,
                        listening: true,
                        name: 'pin-icon'
                    }));
                }
            }
            group.on('click tap', (evt) => {
                evt.cancelBubble = true;
                if (suppressClick) return;
                if (placeMode) {
                    const pos = stage.getPointerPosition();
                    const norm = imagePointFromStage(pos);
                    if (norm) emit('onPlace', norm);
                    return;
                }
                const parent = markers.find((m) => String(m.id) === String(attachParentId || selectedId));
                if (attachMode && parent && isColorKind(parent.marker_type) && !color) {
                    emit('onAttach', { marker, parent });
                    return;
                }
                selectedId = marker.id;
                emit('onSelect', marker);
                drawMarkers();
            });
            group.on('dragstart', () => {
                if (color) return;
                suppressClick = true;
                group.moveToTop();
                markerLayer.find('Transformer').forEach((node) => node.hide());
            });
            group.on('dragmove', () => {
                if (color) return;
                const over = parentAtPointer(marker.id);
                highlightDropTarget(over ? over.id : null);
            });
            group.on('dragend', () => {
                const { width: w, height: h } = naturalSize();
                marker.x = Math.min(1, Math.max(0, group.x() / w));
                marker.y = Math.min(1, Math.max(0, group.y() / h));
                window.setTimeout(() => { suppressClick = false; }, 80);
                if (stage && !placeMode && !attachMode) stage.draggable(true);
                if (!color) {
                    const parent = parentAtPointer(marker.id);
                    highlightDropTarget(null);
                    if (parent) {
                        emit('onAttach', { marker, parent });
                        return;
                    }
                }
                emit('onMove', marker);
                emitChange();
            });
            markerLayer.add(group);
            if (selected) {
                selectedGroup = group;
                selectedMarker = marker;
            }
        });
        if (selectedGroup && selectedMarker && !placeMode && window.Konva.Transformer) {
            const colorSelected = isColorKind(selectedMarker.marker_type);
            const transformer = new window.Konva.Transformer({
                nodes: [selectedGroup],
                rotateEnabled: false,
                centeredScaling: !colorSelected,
                ignoreStroke: true,
                keepRatio: !colorSelected,
                shouldOverdrawWholeArea: false,
                enabledAnchors: colorSelected
                    ? ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right', 'top-center', 'bottom-center']
                    : ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
                boundBoxFunc: (oldBox, newBox) => {
                    if (Math.abs(newBox.width) < 16 || Math.abs(newBox.height) < 16) return oldBox;
                    return newBox;
                }
            });
            transformer.on('transformend', () => {
                commitResize(selectedMarker, selectedGroup);
                emitChange();
            });
            markerLayer.add(transformer);
        }
        markerLayer.draw();
    }

    function fit() {
        if (!stage || !imageNode) return;
        const pad = 24;
        const scale = Math.min(
            (stage.width() - pad) / imageNode.width,
            (stage.height() - pad) / imageNode.height
        );
        stage.scale({ x: scale, y: scale });
        stage.position({
            x: (stage.width() - imageNode.width * scale) / 2,
            y: (stage.height() - imageNode.height * scale) / 2
        });
        stage.batchDraw();
    }

    function zoomBy(factor, pointer) {
        if (!stage) return;
        const oldScale = stage.scaleX();
        const newScale = Math.min(12, Math.max(0.05, oldScale * factor));
        const mousePointTo = {
            x: (pointer.x - stage.x()) / oldScale,
            y: (pointer.y - stage.y()) / oldScale
        };
        stage.scale({ x: newScale, y: newScale });
        stage.position({
            x: pointer.x - mousePointTo.x * newScale,
            y: pointer.y - mousePointTo.y * newScale
        });
        stage.batchDraw();
    }

    function resize() {
        if (!stage || !host) return;
        stage.width(host.clientWidth);
        stage.height(host.clientHeight);
        stage.batchDraw();
    }

    async function init() {
        const Konva = await ensureKonva();
        if (destroyed) return;
        stage = new Konva.Stage({
            container: host,
            width: host.clientWidth,
            height: host.clientHeight,
            draggable: true
        });
        imageLayer = new Konva.Layer();
        markerLayer = new Konva.Layer();
        stage.add(imageLayer);
        stage.add(markerLayer);

        function nodeIsMarker(node) {
            while (node && node !== stage) {
                const name = typeof node.name === 'function' ? node.name() : '';
                const type = node.getClassName && node.getClassName();
                if (name === 'icon-tag' || name === 'color-tag' || type === 'Transformer') return true;
                node = node.getParent && node.getParent();
            }
            return false;
        }

        stage.on('mousedown touchstart', (evt) => {
            const onMarker = nodeIsMarker(evt.target);
            stage.draggable(!onMarker && !placeMode && !attachMode);
        });
        stage.on('wheel', (evt) => {
            evt.evt.preventDefault();
            const direction = evt.evt.deltaY > 0 ? 0.9 : 1.1;
            zoomBy(direction, stage.getPointerPosition());
        });
        stage.on('click tap', (evt) => {
            if (suppressClick) return;
            const className = evt.target && evt.target.getClassName ? evt.target.getClassName() : '';
            if (className === 'Transformer') return;
            let node = evt.target;
            let onIcon = false;
            while (node && node !== stage) {
                if (typeof node.name === 'function' && node.name() === 'icon-tag') {
                    onIcon = true;
                    break;
                }
                node = node.getParent();
            }
            if (placeMode) {
                const pos = stage.getPointerPosition();
                const norm = imagePointFromStage(pos);
                if (norm) emit('onPlace', norm);
                return;
            }
            if (!onIcon && className !== 'Rect' && className !== 'Circle' && className !== 'Label' && className !== 'Tag' && className !== 'Text') {
                selectedId = null;
                emit('onSelect', null);
                drawMarkers();
            }
        });

        const onResize = () => resize();
        window.addEventListener('resize', onResize);
        listeners.push(() => window.removeEventListener('resize', onResize));
    }

    return {
        async ready() {
            if (!stage) await init();
            await Promise.all(MARKER_KINDS.map((kind) => loadKindIcon(kind)));
        },
        async setImage(url) {
            await this.ready();
            const img = await loadImage(url);
            if (destroyed) return;
            imageNode = img;
            if (imageNode && imageNode.dataset && imageNode.dataset.objectUrl) {
                URL.revokeObjectURL(imageNode.dataset.objectUrl);
            }
            if (konvaImage) konvaImage.destroy();
            konvaImage = new window.Konva.Image({
                image: img,
                x: 0,
                y: 0,
                width: img.width,
                height: img.height
            });
            imageLayer.destroyChildren();
            imageLayer.add(konvaImage);
            fit();
            drawMarkers();
        },
        setMarkers(next) {
            markers = Array.isArray(next) ? next.map((m) => ({ ...m })) : [];
            drawMarkers();
        },
        setPlaceMode(on) {
            placeMode = Boolean(on);
            if (placeMode) attachMode = false;
            if (stage) stage.draggable(!placeMode);
            if (host) host.style.cursor = placeMode ? 'crosshair' : 'grab';
            drawMarkers();
        },
        setAttachMode(on, parentId) {
            attachMode = Boolean(on);
            attachParentId = attachMode ? (parentId || selectedId) : null;
            if (attachMode) placeMode = false;
            if (stage) stage.draggable(!attachMode);
            if (host) host.style.cursor = attachMode ? 'copy' : 'grab';
            drawMarkers();
        },
        select(id) {
            selectedId = id || null;
            drawMarkers();
        },
        getSelectedId() {
            return selectedId;
        },
        normFromClient(clientX, clientY) {
            if (!stage || !konvaImage) return null;
            const rect = stage.container().getBoundingClientRect();
            return imagePointFromStage({
                x: clientX - rect.left,
                y: clientY - rect.top
            });
        },
        parentAtNorm(normX, normY, exceptId, pinSize) {
            return parentAt(normX, normY, exceptId, pinSize);
        },
        imageSize() {
            return naturalSize();
        },
        sizeForChipCount(count) {
            return sizeForChipCount(count);
        },
        fit,
        zoomIn() {
            if (!stage) return;
            const center = { x: stage.width() / 2, y: stage.height() / 2 };
            zoomBy(1.2, center);
        },
        zoomOut() {
            if (!stage) return;
            const center = { x: stage.width() / 2, y: stage.height() / 2 };
            zoomBy(0.8, center);
        },
        reset() {
            fit();
        },
        destroy() {
            destroyed = true;
            listeners.forEach((fn) => fn());
            if (imageNode && imageNode.dataset && imageNode.dataset.objectUrl) {
                URL.revokeObjectURL(imageNode.dataset.objectUrl);
            }
            if (stage) stage.destroy();
            stage = null;
            imageLayer = null;
            markerLayer = null;
            konvaImage = null;
            imageNode = null;
            markers = [];
        }
    };
}
