import { showToast, hasPermission } from './utils.js?v=7.44';
import { fetchWithAuth } from './auth.js?v=7.31';
import { createMapViewer } from './projectMapViewer.js?v=2.14';
import { COLOR_PRESETS, MARKER_KINDS, hidesWhenAttached, isColorKind, isHumanKind, markerKind } from './projectMapMarkers.js?v=1.4';

let initialized = false;
let viewer = null;
let currentProject = null;
let currentMap = null;
let currentMarkers = [];
let selectedMarker = null;
let pollTimer = null;
let saveSeq = 0;
let deletedMarkerIds = new Set();
let layerTimer = null;
let assignTimer = null;
let pendingKind = 'laptop';
let pendingAssignment = null;
let pendingColor = '#2563EB';
let lastParentId = null;
const recentAttach = new Map();

async function api(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const next = Object.assign({}, options, { credentials: 'same-origin', headers });
    if (!(next.body instanceof FormData) && next.body && typeof next.body === 'object') {
        headers['Content-Type'] = 'application/json';
        next.body = JSON.stringify(next.body);
        next.headers = headers;
    }
    const res = await fetchWithAuth(path, next);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || `Request failed (${res.status})`);
    return data;
}

function root() {
    return document.getElementById('project-map-root');
}

function stopPoll() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
}

function destroyViewer() {
    stopPoll();
    if (layerTimer) {
        clearTimeout(layerTimer);
        layerTimer = null;
    }
    if (viewer) {
        viewer.destroy();
        viewer = null;
    }
    currentMarkers = [];
    selectedMarker = null;
    lastParentId = null;
    recentAttach.clear();
}

export function destroyProjectMapView() {
    destroyViewer();
    currentProject = null;
    currentMap = null;
}

function canEdit() {
    return hasPermission('project_map.edit');
}

function canManage() {
    return hasPermission('project_map.manage');
}

function renderLanding(projects) {
    const el = root();
    const createBtn = canManage()
        ? `<button type="button" class="action-button blue" id="pm-create-project">New project</button>`
        : '';
    el.innerHTML = `
        <div class="project-map-toolbar">
            <div>
                <h2 class="view-title" style="margin:0;">Project Map</h2>
                <p style="margin:6px 0 0;color:#666;font-size:13px;">Spatial workspaces. Asset records stay in AssetEngine.</p>
            </div>
            ${createBtn}
        </div>
        <div class="project-map-grid" id="pm-project-grid"></div>
    `;
    const grid = el.querySelector('#pm-project-grid');
    if (!projects.length) {
        grid.innerHTML = `<div class="project-map-empty">No projects yet.</div>`;
    } else {
        projects.forEach((project) => {
            const card = document.createElement('div');
            card.className = 'project-map-card';
            card.innerHTML = `<h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.description || project.project_type || '')}</p>`;
            card.addEventListener('click', () => openProject(project.id));
            grid.appendChild(card);
        });
    }
    el.querySelector('#pm-create-project')?.addEventListener('click', createProjectPrompt);
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function createProjectPrompt() {
    const name = window.prompt('Project name');
    if (!name) return;
    try {
        const res = await api('/api/project-map/projects', { method: 'POST', body: { name } });
        await openProject(res.data.id);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function loadLanding() {
    destroyViewer();
    currentProject = null;
    const res = await api('/api/project-map/projects');
    renderLanding(res.data || []);
}

async function openProject(projectId) {
    destroyViewer();
    const res = await api(`/api/project-map/projects/${projectId}`);
    currentProject = res.data;
    renderWorkspace();
}

function renderWorkspace() {
    const el = root();
    const maps = currentProject.maps || [];
    el.innerHTML = `
        <div class="project-map-toolbar">
            <div>
                <button type="button" class="action-button grey" id="pm-back">All projects</button>
                <h2 class="view-title" style="margin:8px 0 0;">${escapeHtml(currentProject.name)}</h2>
                <p style="margin:6px 0 0;color:#666;font-size:13px;">${escapeHtml(currentProject.description || '')}</p>
            </div>
        </div>
        <div class="project-map-workspace">
            <aside class="project-map-side" id="pm-side"></aside>
            <div class="project-map-canvas-wrap">
                <div class="project-map-controls">
                    <button type="button" class="pm-map-btn" id="pm-zoom-in" title="Zoom in">+</button>
                    <button type="button" class="pm-map-btn" id="pm-zoom-out" title="Zoom out">−</button>
                    <button type="button" class="pm-map-btn" id="pm-fit" title="Fit to screen">Fit</button>
                    <button type="button" class="pm-map-btn" id="pm-reset" title="Reset view">Reset</button>
                </div>
                <div id="project-map-stage-host"></div>
                <div class="project-map-hint" id="pm-hint">Open a map to load the drawing. Nothing is fetched until then.</div>
            </div>
        </div>
    `;
    el.querySelector('#pm-back').addEventListener('click', loadLanding);
    el.querySelector('#pm-zoom-in').addEventListener('click', () => viewer && viewer.zoomIn());
    el.querySelector('#pm-zoom-out').addEventListener('click', () => viewer && viewer.zoomOut());
    el.querySelector('#pm-fit').addEventListener('click', () => viewer && viewer.fit());
    el.querySelector('#pm-reset').addEventListener('click', () => viewer && viewer.reset());
    const dropHost = el.querySelector('#project-map-stage-host') || el.querySelector('.project-map-canvas-wrap');
    if (dropHost) {
        dropHost.addEventListener('dragover', (evt) => {
            evt.preventDefault();
            if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'copy';
        });
        dropHost.addEventListener('drop', dropKindOnMap);
    }
    renderSide(maps);
    if (maps[0]) openMap(maps[0].id).catch((err) => setStatus(err.message));
}

function kindButtonsHtml(kinds) {
    return `<div class="pm-kinds">${kinds.map((kind) => `
        <button type="button" class="pm-kind${kind.id === pendingKind ? ' is-on' : ''}" data-kind="${kind.id}" title="${kind.label}" draggable="true">
            <img src="${kind.icon}" alt="" draggable="false">
            <span>${escapeHtml(kind.label)}</span>
        </button>
    `).join('')}</div>`;
}

function renderSide(maps) {
    const side = document.getElementById('pm-side');
    if (!side) return;
    const mapOptions = maps.map((m) => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('');
    const mapKinds = MARKER_KINDS.filter((kind) => kind.id !== 'color' && !kind.hidesWhenAttached);
    const hideKinds = MARKER_KINDS.filter((kind) => kind.hidesWhenAttached);
    const parentKinds = MARKER_KINDS.filter((kind) => kind.id === 'color');
    const editBlock = canEdit() ? `
        <div class="pm-side-tabs" role="tablist">
            <button type="button" class="pm-side-tab is-on" data-tab="pins">Pins</button>
            <button type="button" class="pm-side-tab" data-tab="drawing">Drawing</button>
        </div>
        <div class="pm-tab-panel" data-panel="pins">
            <div id="pm-details" class="pm-details" hidden></div>
            <div id="pm-parent-panel" class="pm-parent-panel" hidden></div>
            <div id="pm-pin-list" class="pm-parent-panel"></div>
            <h4 class="pm-section-title">New pin</h4>
            <p class="project-map-status pm-tight">Select a type, then click the map — or drag the type onto the drawing.</p>
            <h5 class="pm-group-label">On the map</h5>
            ${kindButtonsHtml(mapKinds)}
            <h5 class="pm-group-label">On Parent only</h5>
            <p class="project-map-status pm-tight">These hide on the floor after they are attached to a Parent.</p>
            ${kindButtonsHtml(hideKinds)}
            <h5 class="pm-group-label">Parent area</h5>
            ${kindButtonsHtml(parentKinds)}
            <button type="button" class="action-button blue" id="pm-place">Place on map</button>
            <label class="pm-field-label" for="pm-label">Label</label>
            <input type="text" id="pm-label" placeholder="Optional label">
            <div id="pm-color-row" class="pm-color-row">
                <label class="pm-field-label" for="pm-color">Parent colour</label>
                <input type="color" id="pm-color" value="#2563EB">
                <div class="pm-swatches">${COLOR_PRESETS.map((hex) => `<button type="button" class="pm-swatch" data-color="${hex}" style="background:${hex}" title="${hex}"></button>`).join('')}</div>
            </div>
            <div id="pm-assign-wrap">
                <label class="pm-field-label" id="pm-assign-label" for="pm-assign">Assign asset</label>
                <input type="search" id="pm-assign" placeholder="Search assets" autocomplete="off">
                <div id="pm-assign-results" class="pm-assign-results"></div>
            </div>
            <div class="pm-side-actions">
                <button type="button" class="action-button red" id="pm-delete">Delete selected</button>
                <button type="button" class="action-button green" id="pm-save">Save pins</button>
            </div>
        </div>
        <div class="pm-tab-panel" data-panel="drawing" hidden>
            <h4 class="pm-section-title">Drawing</h4>
            <input type="file" id="pm-file" accept=".dwg,.dwh,.dxf,.png,application/octet-stream">
            <button type="button" class="action-button blue" id="pm-upload">Upload drawing</button>
            <h4 class="pm-section-title">CAD layers</h4>
            <p class="project-map-status pm-tight">Uncheck a layer to hide it. The map redraws after a moment.</p>
            <div id="pm-layers"></div>
            <button type="button" class="action-button" id="pm-render">Apply layers</button>
            <button type="button" class="action-button green" id="pm-publish">Publish revision</button>
            <p class="project-map-status" id="pm-live-meta"></p>
            <div class="pm-rev-list" id="pm-revisions"></div>
        </div>
    ` : '';
    side.innerHTML = `
        <h4 class="pm-section-title">Maps</h4>
        <select id="pm-map-select">${mapOptions}</select>
        <button type="button" class="action-button blue" id="pm-open-map">Open map</button>
        ${editBlock}
        <div class="project-map-status" id="pm-status"></div>
    `;
    side.querySelector('#pm-open-map').addEventListener('click', () => {
        const id = side.querySelector('#pm-map-select').value;
        if (id) openMap(id);
    });
    side.querySelectorAll('.pm-side-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            side.querySelectorAll('.pm-side-tab').forEach((item) => item.classList.toggle('is-on', item.dataset.tab === tab));
            side.querySelectorAll('.pm-tab-panel').forEach((panel) => {
                panel.hidden = panel.dataset.panel !== tab;
            });
        });
    });
    side.querySelector('#pm-upload')?.addEventListener('click', uploadDrawing);
    side.querySelector('#pm-render')?.addEventListener('click', renderSelected);
    side.querySelector('#pm-publish')?.addEventListener('click', publishRevision);
    side.querySelector('#pm-place')?.addEventListener('click', togglePlaceMode);
    side.querySelector('#pm-delete')?.addEventListener('click', deleteSelected);
    side.querySelector('#pm-save')?.addEventListener('click', () => saveMarkers({ silent: false }));
    side.querySelectorAll('.pm-kind').forEach((btn) => {
        btn.addEventListener('click', () => chooseKind(btn.dataset.kind, { place: true }));
        btn.addEventListener('dragstart', (evt) => {
            pendingKind = btn.dataset.kind;
            highlightKind(pendingKind);
            updateAssignCopy();
            evt.dataTransfer.setData('text/pm-kind', btn.dataset.kind);
            evt.dataTransfer.setData('text/plain', btn.dataset.kind);
            evt.dataTransfer.effectAllowed = 'copy';
        });
    });
    const assign = side.querySelector('#pm-assign');
    if (assign) {
        assign.addEventListener('input', () => scheduleAssignmentSearch(assign.value));
        assign.addEventListener('focus', () => scheduleAssignmentSearch(assign.value || ''));
    }
    side.querySelector('#pm-color')?.addEventListener('input', (evt) => setPendingColor(evt.target.value));
    side.querySelectorAll('.pm-swatch').forEach((btn) => {
        btn.addEventListener('click', () => setPendingColor(btn.dataset.color));
    });
    bindParentPanelClicks();
    updateAssignCopy();
    if (maps[0]) {
        side.querySelector('#pm-map-select').value = maps[0].id;
    }
}

function setStatus(text) {
    const el = document.getElementById('pm-status');
    if (el) el.textContent = text || '';
}

function selectedLayers() {
    return [...document.querySelectorAll('#pm-layer-box input[type=checkbox]:checked')].map((n) => n.value);
}

function paintRevisions() {
    const live = document.getElementById('pm-live-meta');
    const host = document.getElementById('pm-revisions');
    if (!currentMap) return;
    const active = currentMap.active_revision;
    if (live) {
        live.textContent = active && active.has_rendered_image
            ? `Live map: revision ${active.revision_number} · ${active.image_width || '?'}×${active.image_height || '?'}`
            : 'No live map published yet.';
    }
    if (!host) return;
    const rows = (currentMap.revisions || []).slice(0, 10).map((rev) => {
        const liveMark = active && rev.id === active.id ? ' · LIVE' : '';
        return `<div class="pm-rev${liveMark ? ' is-live' : ''}">Rev ${rev.revision_number} · ${escapeHtml(rev.processing_status)}${liveMark}</div>`;
    });
    host.innerHTML = rows.join('') || '';
}

function revisionWithSource() {
    if (!currentMap) return null;
    return (currentMap.revisions || []).find((r) => r.has_source)
        || (currentMap.active_revision && currentMap.active_revision.has_source ? currentMap.active_revision : null);
}

function renderLayerList(layers, selected) {
    const host = document.getElementById('pm-layers');
    if (!host) return;
    const list = Array.isArray(layers) ? layers : [];
    if (!list.length) {
        host.innerHTML = '<p class="project-map-status">No CAD layers yet. Upload a DWG/DXF, then wait for extraction.</p>';
        return;
    }
    const selectedSet = Array.isArray(selected) ? new Set(selected.map(String)) : null;
    const box = document.createElement('div');
    box.className = 'project-map-layer-list';
    box.id = 'pm-layer-box';
    list.forEach((name) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = String(name);
        input.checked = !selectedSet || selectedSet.has(String(name));
        input.addEventListener('change', scheduleLayerApply);
        label.appendChild(input);
        label.appendChild(document.createTextNode(' ' + String(name)));
        box.appendChild(label);
    });
    host.replaceChildren(box);
}

function scheduleLayerApply() {
    if (layerTimer) clearTimeout(layerTimer);
    setStatus('Updating layers…');
    layerTimer = setTimeout(() => {
        applyVisibleLayers().catch((err) => {
            showToast(err.message, 'error');
            setStatus(err.message);
        });
    }, 700);
}

async function openMap(mapId) {
    destroyViewer();
    const detail = await api(`/api/project-map/maps/${mapId}`);
    currentMap = detail.data;
    const host = document.getElementById('project-map-stage-host');
    const hint = document.getElementById('pm-hint');
    viewer = createMapViewer(host, {
        onPlace: placeMarker,
        onChange: (next) => {
            if (!Array.isArray(next)) return;
            currentMarkers = next.map((marker) => {
                const prev = currentMarkers.find((item) => String(item.id) === String(marker.id));
                return Object.assign({}, prev, marker, {
                    parent_id: keptParentId(marker, prev)
                });
            });
            saveMarkers({ silent: true });
        },
        onMove: (marker) => {
            const idx = currentMarkers.findIndex((m) => String(m.id) === String(marker.id));
            if (idx < 0) return;
            currentMarkers[idx] = Object.assign({}, currentMarkers[idx], marker, {
                parent_id: keptParentId(marker, currentMarkers[idx])
            });
        },
        onAttach: (payload) => {
            const marker = payload && payload.marker ? payload.marker : payload;
            const parent = payload && payload.parent ? payload.parent : null;
            attachExistingMarker(marker, parent);
        },
        onSelect: (marker) => {
            selectedMarker = liveMarker(marker);
            const label = document.getElementById('pm-label');
            if (label) label.value = marker ? (marker.label || '') : '';
            if (marker) {
                pendingKind = markerKind(marker.marker_type).id;
                pendingAssignment = assignmentFromMarker(marker);
                if (isColorKind(marker.marker_type)) {
                    lastParentId = marker.id;
                    if (marker.color) pendingColor = marker.color;
                }
                highlightKind(pendingKind);
                fillAssignField(pendingAssignment);
                updateAssignCopy();
                syncColorControls();
            } else if (viewer) {
                viewer.setAttachMode(false);
            }
            paintMarkerDetails();
            viewer.setPlaceMode(false);
            setPlaceButton(false);
        }
    });
    await viewer.ready();
    const revision = currentMap.active_revision
        || (currentMap.revisions || []).find((r) => r.has_rendered_image && r.processing_status === 'completed');
    const cfg = revision && revision.conversion_configuration;
    renderLayerList(
        revision && revision.available_layers,
        cfg && Array.isArray(cfg.visible_layers) ? cfg.visible_layers : null
    );
    if (revision && revision.has_rendered_image) {
        if (hint) hint.textContent = 'Scroll to zoom. Drag to pan. Positions are saved as normalized map coordinates.';
        const imageUrl = `/api/project-map/maps/${mapId}/image?revision_id=${encodeURIComponent(revision.id)}&t=${Date.now()}`;
        await viewer.setImage(imageUrl);
        const markersRes = await api(`/api/project-map/maps/${mapId}/markers`);
        currentMarkers = markersRes.data || [];
        viewer.setMarkers(currentMarkers);
        paintRevisions();
        setStatus(`Live revision ${revision.revision_number} loaded.`);
    } else {
        if (hint) hint.textContent = 'This map has no rendered image yet. Upload a drawing.';
        const failed = (currentMap.revisions || []).find((r) => r.processing_status === 'failed');
        setStatus(revision && revision.processing_status === 'failed'
            ? (revision.error_message || 'Conversion failed')
            : (failed ? 'Previous conversion failed. Upload again, or the last good map will show if one exists.' : 'No revisions'));
        paintRevisions();
    }
}

async function ensureCurrentMap() {
    if (currentMap && currentMap.id) return currentMap;
    const select = document.getElementById('pm-map-select');
    const mapId = select && select.value;
    if (!mapId) return null;
    await openMap(mapId);
    return currentMap;
}

async function uploadDrawing() {
    const input = document.getElementById('pm-file');
    if (!input || !input.files || !input.files[0]) {
        showToast('Choose a DWG, DXF, or PNG file first.', 'error');
        return;
    }
    const map = await ensureCurrentMap();
    if (!map) {
        showToast('Open a map, then upload the drawing.', 'error');
        return;
    }
    const body = new FormData();
    body.append('file', input.files[0]);
    setStatus('Uploading and converting… this can take a minute for large CAD files.');
    try {
        const res = await api(`/api/project-map/maps/${map.id}/drawings`, { method: 'POST', body });
        setStatus(`Uploaded revision ${res.data.revision_number}. Rendering…`);
        if (res.data.processing_status === 'completed') {
            await openMap(map.id);
        } else {
            pollUntilDone(res.job_id, map.id);
        }
    } catch (err) {
        showToast(err.message, 'error');
        setStatus(err.message);
    }
}

async function applyVisibleLayers() {
    if (!currentMap) {
        showToast('Open a map first.', 'error');
        return;
    }
    const revision = revisionWithSource();
    if (!revision) {
        showToast('Upload a CAD file first.', 'error');
        return;
    }
    const layers = selectedLayers();
    const res = await api(`/api/project-map/revisions/${revision.id}/render`, {
        method: 'POST',
        body: {
            visible_layers: layers,
            background: '#ffffff',
            dpi: 150
        }
    });
    setStatus(layers.length ? `Hiding unselected layers (${layers.length} kept)…` : 'Hiding all layers…');
    pollUntilDone(res.data.job_id, currentMap.id);
}

async function renderSelected() {
    try {
        await applyVisibleLayers();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function publishRevision() {
    const map = await ensureCurrentMap();
    if (!map) {
        showToast('Open a map first.', 'error');
        return;
    }
    const revision = (currentMap.revisions || []).find((r) => r.has_source)
        || currentMap.active_revision
        || (currentMap.revisions || []).find((r) => r.has_rendered_image);
    if (!revision) {
        showToast('Upload a drawing before publishing.', 'error');
        return;
    }
    try {
        if (revision.has_source) {
            const layers = selectedLayers();
            setStatus(`Publishing revision ${revision.revision_number}: rendering selected layers…`);
            const res = await api(`/api/project-map/revisions/${revision.id}/render`, {
                method: 'POST',
                body: {
                    visible_layers: layers,
                    background: '#ffffff',
                    dpi: 200
                }
            });
            pollUntilDone(res.data.job_id, currentMap.id, true);
            return;
        }
        await api(`/api/project-map/revisions/${revision.id}/publish`, { method: 'POST', body: {} });
        showToast(`Revision ${revision.revision_number} is now live`, 'success');
        await openMap(currentMap.id);
    } catch (err) {
        showToast(err.message, 'error');
        setStatus(err.message);
    }
}

function pollUntilDone(jobId, mapId, published) {
    stopPoll();
    pollTimer = setInterval(async () => {
        try {
            if (jobId) {
                const job = await api(`/api/project-map/jobs/${jobId}`);
                setStatus(`Job ${job.data.status}`);
                if (job.data.status === 'completed') {
                    stopPoll();
                    if (published && job.data.revision && job.data.revision.id) {
                        try {
                            await api(`/api/project-map/revisions/${job.data.revision.id}/publish`, { method: 'POST', body: {} });
                        } catch (_) { /* already live from the worker */ }
                        showToast(`Revision ${job.data.revision.revision_number} is now live`, 'success');
                    }
                    await openMap(mapId);
                    return;
                }
                if (job.data.status === 'failed') {
                    stopPoll();
                    setStatus(job.data.error_message || 'Conversion failed');
                    showToast(job.data.error_message || 'Conversion failed', 'error');
                    return;
                }
            } else {
                const detail = await api(`/api/project-map/maps/${mapId}`);
                const rev = (detail.data.revisions || [])[0];
                if (rev && Array.isArray(rev.available_layers) && rev.available_layers.length) {
                    stopPoll();
                    currentMap = detail.data;
                    renderLayerList(rev.available_layers);
                    setStatus('Layers extracted. Select layers and render.');
                } else if (rev && rev.processing_status === 'failed') {
                    stopPoll();
                    setStatus(rev.error_message || 'Processing failed');
                }
            }
        } catch (err) {
            stopPoll();
            setStatus(err.message);
        }
    }, 2000);
}

function setPlaceButton(on) {
    const btn = document.getElementById('pm-place');
    if (!btn) return;
    btn.classList.toggle('green', Boolean(on));
    btn.classList.toggle('blue', !on);
    const kind = markerKind(pendingKind);
    btn.textContent = on ? `Stop placing ${kind.label}` : `Place ${kind.label} on map`;
}

function togglePlaceMode() {
    if (!viewer) {
        showToast('Open the map first.', 'error');
        return;
    }
    const placing = Boolean(document.getElementById('pm-place')?.classList.contains('green'));
    const next = !placing;
    viewer.setPlaceMode(next);
    setPlaceButton(next);
    const hint = document.getElementById('pm-hint');
    const kind = markerKind(pendingKind);
    if (next) {
        setStatus(`Click the drawing to place a ${kind.label}.`);
        if (hint) hint.textContent = `Placing ${kind.label}: click the drawing. Pan is off until you stop placing.`;
    } else {
        setStatus('Placement off. Drag to pan, or drag a pin onto a Parent to attach it.');
        if (hint) hint.textContent = 'Scroll to zoom. Drag to pan. Click a pin to select it.';
    }
}

function highlightKind(kindId) {
    document.querySelectorAll('.pm-kind').forEach((btn) => {
        btn.classList.toggle('is-on', btn.dataset.kind === kindId);
    });
}

function updateAssignCopy() {
    const kind = markerKind(pendingKind);
    const human = kind.id === 'human';
    const color = kind.id === 'color';
    const assignWrap = document.getElementById('pm-assign-wrap');
    const colorRow = document.getElementById('pm-color-row');
    const label = document.getElementById('pm-assign-label');
    const input = document.getElementById('pm-assign');
    if (assignWrap) assignWrap.hidden = color;
    if (colorRow) colorRow.hidden = !color;
    if (label) label.textContent = human ? 'Assign employee' : `Assign ${kind.label} asset`;
    if (input) input.placeholder = human ? 'Search employees' : `Search ${kind.label} assets`;
    syncColorControls();
    paintMarkerDetails();
}

function markerCaption(marker) {
    const kind = markerKind(marker.marker_type);
    const name = String(marker.label || '').trim() || 'unassigned';
    return `${kind.label}: ${name}`;
}

function paintMarkerDetails() {
    const host = document.getElementById('pm-details');
    if (!host) {
        paintParentPanel();
        paintPinList();
        return;
    }
    const marker = liveMarker(selectedMarker);
    if (!marker) {
        host.hidden = true;
        host.innerHTML = '';
        paintParentPanel();
        paintPinList();
        return;
    }
    const kind = markerKind(marker.marker_type);
    const assigned = assignmentFromMarker(marker);
    const rows = [
        `<div class="pm-detail-row"><img src="${kind.icon}" alt=""><strong>${escapeHtml(kind.label)}</strong></div>`,
        `<div class="pm-detail-line">${escapeHtml(marker.label || 'No label')}</div>`,
        isColorKind(kind.id)
            ? `<div class="pm-detail-line">Parent tag — attached pin details are listed below.</div>`
            : `<div class="pm-detail-line">${assigned ? escapeHtml((assigned.kind === 'employee' ? 'Employee: ' : 'Asset: ') + assigned.label) : 'Not assigned'}</div>`
    ];
    host.hidden = false;
    host.innerHTML = `<h5 class="pm-parent-heading">Pin details</h5>${rows.join('')}`;
    paintParentPanel();
    paintPinList();
}

function bindParentPanelClicks() {
    if (window.__pmAttachBound) return;
    window.__pmAttachBound = true;
    document.addEventListener('click', handleParentPanelClick, true);
}

function eventEl(evt) {
    const t = evt.target;
    if (!t) return null;
    return t.nodeType === 1 ? t : t.parentElement;
}

function handleParentPanelClick(evt) {
    const view = document.getElementById('project-map-view');
    if (!view || view.classList.contains('hidden')) return;
    const el = eventEl(evt);
    if (!el || !el.closest) return;
    const attach = el.closest('.pm-attach');
    const detach = el.closest('.pm-detach');
    const remove = el.closest('.pm-delete-pin');
    const pick = el.closest('.pm-select-pin');
    const mode = el.closest('#pm-attach-mode');
    if (!attach && !detach && !remove && !pick && !mode) return;
    evt.preventDefault();
    evt.stopPropagation();
    const panel = document.getElementById('pm-parent-panel');
    const parentId = (panel && panel.getAttribute('data-parent-id')) || lastParentId;
    if (remove) {
        deleteMarkerById(remove.getAttribute('data-marker-id'));
        return;
    }
    if (pick) {
        selectMarkerById(pick.getAttribute('data-marker-id'));
        return;
    }
    if (attach) {
        attachByIds(attach.getAttribute('data-marker-id'), parentId);
        return;
    }
    if (detach) {
        detachMarker(detach.getAttribute('data-marker-id'));
        return;
    }
    if (!viewer) return;
    viewer.setAttachMode(true, parentId);
    setStatus('Click a pin on the map to attach it to this Parent.');
}

function paintParentPanel() {
    const host = document.getElementById('pm-parent-panel');
    if (!host) return;
    const parent = (selectedMarker && isColorKind(selectedMarker.marker_type) ? liveMarker(selectedMarker) : null)
        || currentMarkers.find((m) => String(m.id) === String(lastParentId) && isColorKind(m.marker_type));
    if (!parent) {
        host.hidden = true;
        host.removeAttribute('data-parent-id');
        host.innerHTML = '';
        if (viewer) viewer.setAttachMode(false);
        return;
    }
    lastParentId = parent.id;
    host.hidden = false;
    host.setAttribute('data-parent-id', String(parent.id));
    const attached = currentMarkers.filter((m) => String(m.parent_id) === String(parent.id) && !isColorKind(m.marker_type));
    const available = currentMarkers.filter((m) => !isColorKind(m.marker_type) && String(m.parent_id || '') !== String(parent.id));
    host.innerHTML = `
        <p class="project-map-status pm-tight"><strong>House pins here</strong> — drag them onto this Parent, or Attach from the list.</p>
        <button type="button" class="action-button blue" id="pm-attach-mode">Click pins on the map to attach</button>
        <h5 class="pm-group-label">Attached (${attached.length})</h5>
        <div class="pm-parent-list">${
            attached.length
                ? attached.map((m) => `<div class="pm-parent-row"><img src="${markerKind(m.marker_type).icon}" alt=""><span>${escapeHtml(markerCaption(m))}${hidesWhenAttached(m.marker_type) ? ' · hidden on map' : ''}</span><button type="button" class="pm-row-btn pm-detach" data-marker-id="${escapeHtml(String(m.id))}">Detach</button><button type="button" class="pm-row-btn pm-delete-pin" data-marker-id="${escapeHtml(String(m.id))}">Delete</button></div>`).join('')
                : '<div class="pm-assign-empty">Nothing attached yet.</div>'
        }</div>
        <h5 class="pm-group-label">Other pins on this map</h5>
        <div class="pm-parent-list">${
            available.length
                ? available.map((m) => `<div class="pm-parent-row"><img src="${markerKind(m.marker_type).icon}" alt=""><span>${escapeHtml(markerCaption(m))}</span><button type="button" class="pm-row-btn pm-attach" data-marker-id="${escapeHtml(String(m.id))}">Attach</button></div>`).join('')
                : '<div class="pm-assign-empty">No other pins on this map.</div>'
        }</div>
    `;
}

function resolveParent(parentRef, parentId) {
    const ids = [
        parentRef && parentRef.id,
        parentId,
        lastParentId,
        selectedMarker && isColorKind(selectedMarker.marker_type) && selectedMarker.id,
        document.getElementById('pm-parent-panel') && document.getElementById('pm-parent-panel').getAttribute('data-parent-id')
    ].filter(Boolean);
    for (const id of ids) {
        const found = currentMarkers.find((m) => String(m.id) === String(id) && isColorKind(m.marker_type));
        if (found) return found;
    }
    return null;
}

function keptParentId(incoming, prev) {
    const id = String((incoming && incoming.id) || (prev && prev.id) || '');
    const recent = recentAttach.get(id) || (prev && recentAttach.get(String(prev.id)));
    if (recent && Date.now() - recent.at < 8000) return recent.parent_id;
    if (incoming && incoming.parent_id) return incoming.parent_id;
    if (incoming && incoming.parent_id == null) return null;
    return (prev && prev.parent_id) || null;
}

function paintPinList() {
    const host = document.getElementById('pm-pin-list');
    if (!host) return;
    const pins = currentMarkers.filter((m) => !isColorKind(m.marker_type));
    if (!pins.length) {
        host.hidden = true;
        host.innerHTML = '';
        return;
    }
    host.hidden = false;
    const selectedId = selectedMarker && String(selectedMarker.id);
    host.innerHTML = `
        <h5 class="pm-group-label">All pins (${pins.length})</h5>
        <div class="pm-parent-list">${pins.map((m) => {
            const attached = m.parent_id ? ' · on Parent' : '';
            const hidden = hidesWhenAttached(m.marker_type) && m.parent_id ? ' · hidden on map' : '';
            const on = String(m.id) === selectedId ? ' is-on' : '';
            return `<div class="pm-parent-row${on}">
                <button type="button" class="pm-select-pin" data-marker-id="${escapeHtml(String(m.id))}">
                    <img src="${markerKind(m.marker_type).icon}" alt="">
                    <span>${escapeHtml(markerCaption(m))}${attached}${hidden}</span>
                </button>
                <button type="button" class="pm-row-btn pm-delete-pin" data-marker-id="${escapeHtml(String(m.id))}">Delete</button>
            </div>`;
        }).join('')}</div>
    `;
}

function selectMarkerById(id) {
    const marker = currentMarkers.find((m) => String(m.id) === String(id));
    if (!marker) return;
    selectedMarker = marker;
    if (viewer) viewer.select(isColorKind(marker.marker_type) || !marker.parent_id ? marker.id : (marker.parent_id || marker.id));
    const label = document.getElementById('pm-label');
    if (label) label.value = marker.label || '';
    pendingKind = markerKind(marker.marker_type).id;
    pendingAssignment = assignmentFromMarker(marker);
    highlightKind(pendingKind);
    fillAssignField(pendingAssignment);
    updateAssignCopy();
    paintMarkerDetails();
}

function fitParentToChildren(parent) {
    if (!parent || !viewer || typeof viewer.sizeForChipCount !== 'function') return;
    const kids = currentMarkers.filter((m) => String(m.parent_id) === String(parent.id)
        && !isColorKind(m.marker_type)
        && !hidesWhenAttached(m.marker_type));
    const next = viewer.sizeForChipCount(kids.length);
    parent.width = Math.max(Number(parent.width) || 0, next.width);
    parent.height = Math.max(Number(parent.height) || 0, next.height);
}

function attachByIds(childId, parentId) {
    const parent = resolveParent(null, parentId);
    const target = currentMarkers.find((m) => String(m.id) === String(childId));
    if (!parent) {
        showToast('Click the Parent tag on the map first, then Attach.', 'error');
        return;
    }
    if (!target) {
        showToast('That pin could not be attached.', 'error');
        return;
    }
    if (isColorKind(target.marker_type) || String(target.id) === String(parent.id)) {
        showToast('Only regular pins can be attached to a Parent.', 'error');
        return;
    }
    lastParentId = parent.id;
    target.parent_id = String(parent.id);
    recentAttach.set(String(target.id), { parent_id: String(parent.id), at: Date.now() });
    fitParentToChildren(parent);
    selectedMarker = parent;
    if (viewer) {
        viewer.setMarkers(currentMarkers);
        viewer.select(parent.id);
        viewer.setAttachMode(false);
    }
    paintMarkerDetails();
    setStatus(`Attached ${markerCaption(target)} to the parent.`);
    showToast(`Attached ${markerCaption(target)}.`, 'success');
    saveMarkers({ silent: true });
}

function attachExistingMarker(marker, parentRef) {
    attachByIds(marker && marker.id, parentRef && parentRef.id);
}

function detachMarker(id) {
    const target = currentMarkers.find((m) => String(m.id) === String(id));
    if (!target) return;
    const parent = currentMarkers.find((m) => String(m.id) === String(target.parent_id));
    target.parent_id = null;
    recentAttach.delete(String(target.id));
    if (parent) fitParentToChildren(parent);
    if (viewer) {
        viewer.setMarkers(currentMarkers);
        if (selectedMarker) viewer.select(selectedMarker.id);
    }
    paintMarkerDetails();
    setStatus(`Detached ${markerCaption(target)}.`);
    saveMarkers({ silent: true });
}

function syncColorControls() {
    const input = document.getElementById('pm-color');
    if (input) input.value = pendingColor;
    document.querySelectorAll('.pm-swatch').forEach((btn) => {
        btn.classList.toggle('is-on', btn.dataset.color === pendingColor);
    });
}

function setPendingColor(hex) {
    pendingColor = /^#[0-9a-fA-F]{6}$/.test(String(hex || '')) ? hex : '#2563EB';
    syncColorControls();
    if (selectedMarker && isColorKind(selectedMarker.marker_type)) {
        selectedMarker.color = pendingColor;
        if (viewer) viewer.setMarkers(currentMarkers);
        saveMarkers({ silent: true });
    }
}

function colorTagAt(x, y, exceptId) {
    return currentMarkers.find((marker) => {
        if (!isColorKind(marker.marker_type) || marker.id === exceptId) return false;
        const w = Number(marker.width) || 0.12;
        const h = Number(marker.height) || 0.1;
        return x >= marker.x && y >= marker.y && x <= marker.x + w && y <= marker.y + h;
    }) || null;
}

function liveMarker(ref) {
    if (!ref) return null;
    return currentMarkers.find((m) => String(m.id) === String(ref.id)) || ref;
}

function patchMarker(id, patch) {
    const idx = currentMarkers.findIndex((m) => String(m.id) === String(id));
    if (idx < 0) return null;
    currentMarkers[idx] = Object.assign({}, currentMarkers[idx], patch);
    if (selectedMarker && String(selectedMarker.id) === String(id)) {
        selectedMarker = currentMarkers[idx];
    }
    return currentMarkers[idx];
}

function assignmentFromMarker(marker) {
    if (!marker) return null;
    if (isHumanKind(marker.marker_type) && marker.employee_reference_id) {
        return { kind: 'employee', id: String(marker.employee_reference_id), label: marker.label || marker.employee_reference_id };
    }
    if (!isHumanKind(marker.marker_type) && marker.asset_reference_id) {
        return { kind: 'asset', id: String(marker.asset_reference_id), label: marker.label || marker.asset_reference_id };
    }
    return null;
}

function fillAssignField(assignment) {
    const input = document.getElementById('pm-assign');
    if (input) input.value = assignment ? assignment.label : '';
    const host = document.getElementById('pm-assign-results');
    if (host) host.innerHTML = '';
}

function kindIdFromDragValue(raw) {
    const text = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!text) return '';
    const byId = MARKER_KINDS.find((kind) => kind.id === text);
    if (byId) return byId.id;
    const byLabel = MARKER_KINDS.find((kind) => kind.label.toLowerCase() === String(raw || '').trim().toLowerCase());
    return byLabel ? byLabel.id : '';
}

function dropKindOnMap(evt) {
    evt.preventDefault();
    if (!canEdit()) return;
    const kindId = kindIdFromDragValue(
        (evt.dataTransfer && (evt.dataTransfer.getData('text/pm-kind') || evt.dataTransfer.getData('text/plain'))) || ''
    );
    if (!kindId) {
        showToast('Drag a pin type from the left panel.', 'error');
        return;
    }
    if (!viewer) {
        showToast('Open the map first.', 'error');
        return;
    }
    chooseKind(kindId);
    const norm = viewer.normFromClient(evt.clientX, evt.clientY);
    if (!norm) {
        showToast('Drop the pin on the drawing.', 'error');
        return;
    }
    placeMarker(norm);
}

function chooseKind(kindId, opts = {}) {
    pendingKind = markerKind(kindId).id;
    pendingAssignment = null;
    highlightKind(pendingKind);
    fillAssignField(null);
    updateAssignCopy();
    setPlaceButton(Boolean(document.getElementById('pm-place')?.classList.contains('green')) || Boolean(opts.place));
    if (opts.place) {
        if (!viewer) {
            showToast('Open the map first.', 'error');
            return;
        }
        viewer.setPlaceMode(true);
        setPlaceButton(true);
        const kind = markerKind(pendingKind);
        setStatus(`Click the drawing to place a ${kind.label}, or drag this type onto the map.`);
        const hint = document.getElementById('pm-hint');
        if (hint) hint.textContent = `Placing ${kind.label}: click the drawing.`;
    }
}

function scheduleAssignmentSearch(query) {
    if (assignTimer) clearTimeout(assignTimer);
    assignTimer = setTimeout(() => {
        searchAssignments(query).catch((err) => setStatus(err.message));
    }, 280);
}

function assignmentRows(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload && payload.data)) return payload.data;
    return [];
}

async function searchAssignments(query) {
    const host = document.getElementById('pm-assign-results');
    if (!host) return;
    const kind = markerKind(pendingKind);
    if (kind.id === 'color') return;
    const q = String(query || '').trim();
    let rows = [];
    if (kind.id === 'human') {
        const path = q
            ? `/api/employees?search=${encodeURIComponent(q)}&size=12`
            : '/api/employees?size=12';
        const res = await api(path);
        rows = assignmentRows(res).map((row) => {
            const id = String(row.ID || row.id || row.EmployeeID || '');
            const name = row.Name || row.name || id;
            const emp = row.EmployeeID || row.employeeid || '';
            return { kind: 'employee', id, label: emp ? `${name} (${emp})` : name };
        });
    } else {
        const hint = kind.label;
        const search = q || hint;
        const res = await api(`/api/assets/search?q=${encodeURIComponent(search)}&size=12`);
        rows = assignmentRows(res).map((row) => {
            const id = String(row.ID || row.id || row.Id || '').trim();
            const name = row.ItemName || row.itemname || row.Name || id;
            return { kind: 'asset', id, label: id ? `${name} · ${id}` : name };
        }).filter((row) => row.id);
    }
    if (!rows.length) {
        host.innerHTML = `<div class="pm-assign-empty">No ${kind.id === 'human' ? 'employees' : 'assets'} found.</div>`;
        return;
    }
    host.replaceChildren();
    rows.forEach((row) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pm-assign-hit';
        btn.textContent = row.label;
        btn.addEventListener('click', () => applyAssignment(row));
        host.appendChild(btn);
    });
}

function applyAssignment(assignment) {
    if (!assignment || !assignment.id) {
        showToast('That search result has no ID to assign.', 'error');
        return;
    }
    pendingAssignment = assignment;
    fillAssignField(assignment);
    const label = document.getElementById('pm-label');
    if (label && assignment.label) label.value = assignment.label;
    const target = liveMarker(selectedMarker);
    if (target) {
        const patch = {
            label: assignment.label
        };
        if (assignment.kind === 'employee' || isHumanKind(target.marker_type)) {
            patch.employee_reference_id = assignment.id;
            patch.asset_reference_id = null;
        } else {
            patch.asset_reference_id = assignment.id;
            patch.employee_reference_id = null;
        }
        patchMarker(target.id, patch);
        if (viewer) {
            viewer.setMarkers(currentMarkers);
            viewer.select(target.id);
        }
        saveMarkers({ silent: true });
        setStatus(`Assigned ${assignment.label}.`);
    } else {
        setStatus(`Next ${markerKind(pendingKind).label} pin will be assigned to ${assignment.label}.`);
    }
}

function placeMarker(norm) {
    const labelEl = document.getElementById('pm-label');
    const kind = markerKind(pendingKind);
    const assignment = pendingAssignment;
    const marker = {
        id: 'tmp-' + Date.now(),
        x: norm.x,
        y: norm.y,
        label: (labelEl && labelEl.value) || (assignment && assignment.label) || (kind.id === 'color' ? '' : kind.label),
        marker_type: kind.id,
        size: 1,
        asset_reference_id: kind.id === 'human' || kind.id === 'color' ? null : (assignment && assignment.kind === 'asset' ? assignment.id : null),
        employee_reference_id: kind.id === 'human' ? (assignment && assignment.kind === 'employee' ? assignment.id : null) : null,
        parent_id: null
    };
    if (kind.id === 'color') {
        const span = viewer && typeof viewer.sizeForChipCount === 'function'
            ? viewer.sizeForChipCount(0)
            : { width: 0.04, height: 0.04 };
        marker.width = span.width;
        marker.height = span.height;
        marker.x = Math.max(0, norm.x - span.width / 2);
        marker.y = Math.max(0, norm.y - span.height / 2);
        marker.color = pendingColor;
    }
    currentMarkers.push(marker);
    selectedMarker = marker;
    if (viewer) {
        viewer.setMarkers(currentMarkers);
        viewer.select(marker.id);
    }
    setStatus(kind.id === 'color'
        ? 'Parent tag added. Attach existing pins from the list, or click Attach existing pins then click a pin.'
        : `${kind.label} pin added. Drag a corner to resize, or attach it to a Parent tag.`);
    saveMarkers({ silent: true });
}

function deleteMarkerById(id) {
    const target = currentMarkers.find((m) => String(m.id) === String(id));
    if (!target) {
        showToast('That pin is already gone.', 'error');
        return;
    }
    const removedId = String(target.id);
    deletedMarkerIds.add(removedId);
    recentAttach.delete(removedId);
    currentMarkers = currentMarkers
        .filter((m) => String(m.id) !== removedId)
        .map((m) => (String(m.parent_id) === removedId ? Object.assign({}, m, { parent_id: null }) : m));
    if (selectedMarker && String(selectedMarker.id) === removedId) selectedMarker = null;
    if (String(lastParentId) === removedId) lastParentId = null;
    if (viewer) {
        viewer.select(selectedMarker ? selectedMarker.id : null);
        viewer.setMarkers(currentMarkers);
    }
    paintMarkerDetails();
    setStatus(`${markerCaption(target)} deleted.`);
    saveMarkers({ silent: true });
}

function deleteSelected() {
    const viewerId = viewer && typeof viewer.getSelectedId === 'function' ? viewer.getSelectedId() : null;
    const target = liveMarker(selectedMarker)
        || (viewerId && currentMarkers.find((m) => String(m.id) === String(viewerId)))
        || (selectedMarker && currentMarkers.find((m) => m.x === selectedMarker.x && m.y === selectedMarker.y));
    if (!target) {
        showToast('Select a pin in the list or on the map, then Delete.', 'error');
        return;
    }
    deleteMarkerById(target.id);
}

let saveChain = Promise.resolve();

function saveMarkers(opts = {}) {
    saveChain = saveChain.then(() => persistMarkers(opts)).catch((err) => {
        showToast(err.message, 'error');
        setStatus(err.message);
    });
    return saveChain;
}

async function persistMarkers(opts = {}) {
    if (!currentMap || !currentMap.id) {
        showToast('Open the map before saving markers.', 'error');
        return;
    }
    const seq = ++saveSeq;
    try {
        const seenIds = new Set();
        const payload = currentMarkers.filter((m) => !deletedMarkerIds.has(String(m.id))).filter((m) => {
            const id = String(m.id || '');
            if (!id || id.startsWith('tmp-')) return true;
            if (seenIds.has(id)) return false;
            seenIds.add(id);
            return true;
        }).map((m) => ({
            id: String(m.id || '').startsWith('tmp-') ? undefined : m.id,
            x: m.x,
            y: m.y,
            label: m.label || null,
            marker_type: markerKind(m.marker_type).id,
            asset_reference_id: isHumanKind(m.marker_type) || isColorKind(m.marker_type) ? null : (m.asset_reference_id || null),
            employee_reference_id: isHumanKind(m.marker_type) ? (m.employee_reference_id || null) : null,
            size: Number.isFinite(Number(m.size)) ? Number(m.size) : 1,
            width: m.width || null,
            height: m.height || null,
            color: m.color || null,
            parent_id: m.parent_id || null,
            client_id: m.id
        }));
        const res = await api(`/api/project-map/maps/${currentMap.id}/markers`, {
            method: 'PUT',
            body: { markers: payload }
        });
        if (seq !== saveSeq) return;
        const local = currentMarkers.slice();
        const rows = res.data || [];
        const usedRows = new Set();
        const matchRow = (item) => {
            const byId = rows.find((r) => String(r.id) === String(item.id));
            if (byId) {
                usedRows.add(String(byId.id));
                return byId;
            }
            const byPoint = rows.find((r) => !usedRows.has(String(r.id))
                && markerKind(r.marker_type).id === markerKind(item.marker_type).id
                && Math.abs(Number(r.x) - Number(item.x)) < 0.000001
                && Math.abs(Number(r.y) - Number(item.y)) < 0.000001);
            if (byPoint) {
                usedRows.add(String(byPoint.id));
                return byPoint;
            }
            return null;
        };
        const idMap = {};
        local.forEach((item) => {
            const row = matchRow(item);
            if (item && item.id && row && row.id) idMap[String(item.id)] = row.id;
        });
        usedRows.clear();
        currentMarkers = local
            .filter((item) => !deletedMarkerIds.has(String(item.id)))
            .map((item) => {
            const row = matchRow(item) || {};
            const parentId = item.parent_id
                ? (idMap[String(item.parent_id)] || item.parent_id)
                : null;
            return Object.assign({}, item, {
                id: row.id || item.id,
                x: item.x,
                y: item.y,
                size: item.size,
                width: item.width,
                height: item.height,
                color: item.color,
                parent_id: parentId,
                marker_type: item.marker_type,
                label: item.label,
                asset_reference_id: item.asset_reference_id,
                employee_reference_id: item.employee_reference_id
            });
        }).filter((item) => !deletedMarkerIds.has(String(item.id)) && !deletedMarkerIds.has(String(idMap[String(item.id)] || '')));
        Object.keys(idMap).forEach((oldId) => {
            if (deletedMarkerIds.has(oldId)) deletedMarkerIds.add(String(idMap[oldId]));
        });
        deletedMarkerIds = new Set([...deletedMarkerIds].filter((id) => !currentMarkers.some((m) => String(m.id) === id)));
        if (selectedMarker) {
            selectedMarker = currentMarkers.find((m) => String(m.id) === String(selectedMarker.id))
                || currentMarkers.find((m) => m.x === selectedMarker.x && m.y === selectedMarker.y)
                || selectedMarker;
        }
        if (lastParentId && idMap[String(lastParentId)]) lastParentId = idMap[String(lastParentId)];
        if (lastParentId && !currentMarkers.some((m) => String(m.id) === String(lastParentId) && isColorKind(m.marker_type))) {
            lastParentId = selectedMarker && isColorKind(selectedMarker.marker_type) ? selectedMarker.id : null;
        }
        if (viewer) {
            viewer.setMarkers(currentMarkers);
            if (selectedMarker) viewer.select(selectedMarker.id);
        }
        paintMarkerDetails();
        if (!opts.silent) showToast('Markers saved', 'success');
        setStatus(`${currentMarkers.length} marker(s) saved.`);
    } catch (err) {
        if (seq !== saveSeq) return;
        showToast(err.message, 'error');
        setStatus(err.message);
    }
}

export async function initProjectMapView() {
    initialized = true;
    bindParentPanelClicks();
    window.destroyProjectMapView = destroyProjectMapView;
    if (!window.__pmDeleteKeyBound) {
        window.__pmDeleteKeyBound = true;
        document.addEventListener('keydown', (evt) => {
            if (evt.key !== 'Delete' && evt.key !== 'Backspace') return;
            const view = document.getElementById('project-map-view');
            if (!view || view.classList.contains('hidden')) return;
            const tag = evt.target && evt.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            evt.preventDefault();
            deleteSelected();
        });
    }
    try {
        await loadLanding();
    } catch (err) {
        const el = root();
        if (el) el.innerHTML = `<div class="project-map-empty">${escapeHtml(err.message)}</div>`;
        showToast(err.message, 'error');
    }
}

window.initProjectMapView = initProjectMapView;
void initialized;
