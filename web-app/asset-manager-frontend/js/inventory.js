import { showToast, hasPermission, bindFrozenTableShell } from './utils.js?v=7.47';
import { HierarchyManager } from './hierarchy.js?v=6.69';
import {
    getEventDisplayName,
    getEventUi,
    presentEvent,
    normalizeEventType
} from './inventory-event-system.js?v=7.09';
import {
    OPERATIONAL_STATUS,
    isConsumed as isConsumedLifecycle
} from './lifecycle-model.js?v=7.09';
import { setupInventoryConversionUI } from './conversions.js?v=7.28';

const state = {
    initialized: false,
    folders: [],
    kinds: [],
    items: [],
    selectedNodeId: null,
    catalogMode: false,
    consumedMode: false,
    consumedItems: [],
    movementHistory: [],
    consumedFilters: { q: '', location: '' },
    catalog: [],
    pageSize: 25, // hierarchy cards
    holdingPageSize: 10, // assets / inventory rows painted per page
    pageByKey: {},
    viewMode: null // 'cards' | 'table' | null (auto: TABLE for leaf kinds, CARDS for folders/root)
};

window.currentInventorySidebar = window.currentInventorySidebar || null;

function isInventoryPreviewEnabled() {
    return true; // Always enabled on frontend; backend uses FEATURE_INVENTORY_ENABLED to opt-out globally.
}

function getEl(id) {
    return document.getElementById(id);
}

async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    const text = await response.text();
    let data = {};
    if (text) {
        try {
            data = JSON.parse(text);
        } catch (err) {
            data = { message: text };
        }
    }
    if (!response.ok) {
        throw new Error(data.error || data.message || text || `Request failed (${response.status})`);
    }
    return data;
}

function ensureModalShell() {
    if (getEl('inventoryCrudModal')) return;

    const modal = document.createElement('div');
    modal.id = 'inventoryCrudModal';
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 560px;">
            <span class="close-modal" id="closeInventoryCrudModal">&times;</span>
            <div id="inventoryCrudModalBody"></div>
        </div>
    `;
    document.body.appendChild(modal);

    const closeBtn = getEl('closeInventoryCrudModal');
    if (closeBtn) {
        closeBtn.onclick = () => {
            modal.style.display = 'none';
        };
    }

    modal.addEventListener('click', (event) => {
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    });
}

function buildHierarchyManager() {
    const mappedFolders = state.folders.map(folder => ({
        ...folder,
        ID: folder.ID || folder.id,
        Name: folder.Name || folder.name,
        ParentID: folder.ParentId || folder.parentid || null,
        Module: 'Inventory',
        Icon: folder.Icon || folder.icon || '📁',
        type: 'folder'
    }));

    const mappedKinds = state.kinds.map(kind => ({
        ...kind,
        ID: kind.ID || kind.id,
        Name: kind.Name || kind.name,
        ParentID: kind.ParentId || kind.parentid || kind.FolderId || kind.folderid || null,
        Module: 'Inventory',
        Icon: kind.Icon || kind.icon || '📦',
        type: 'kind'
    }));

    return new HierarchyManager([...mappedFolders, ...mappedKinds]);
}

function renderInventoryTree() {
    const treeHost = getEl('inventoryHierarchyTree');
    if (!treeHost) return;

    const manager = buildHierarchyManager();
    const activeId = state.selectedNodeId;
    const treeHtml = manager.generateSidebarHTML(manager.tree, 0, activeId);

    treeHost.innerHTML = `
        <div class="tree-node" style="user-select: none;">
            <div class="tree-item-wrapper ${!activeId && !state.catalogMode ? 'active' : ''}" data-role="inventory-root" style="padding-left: 12px;">
                <span class="tree-icon">📦</span>
                <span class="tree-link ${!activeId && !state.catalogMode ? 'active' : ''}" data-role="inventory-root">All Inventory</span>
            </div>
        </div>
        ${treeHtml || '<div style="padding: 12px; color: #666;">No inventory folders or categories yet.</div>'}
    `;

    const rootLink = treeHost.querySelector('[data-role="inventory-root"]');
    if (rootLink) {
        rootLink.onclick = (event) => {
            event.preventDefault();
            state.selectedNodeId = null;
            state.catalogMode = false;
            renderInventoryTree();
            renderInventoryItems();
        };
    }

    treeHost.querySelectorAll('.tree-link[data-id], .tree-item-wrapper[data-id]').forEach(node => {
        if (node.dataset.inventoryBound === 'true') return;
        node.dataset.inventoryBound = 'true';
        node.addEventListener('click', (event) => {
            event.preventDefault();
            const id = node.dataset.id;
            if (!id) return;
            state.selectedNodeId = id;
            state.catalogMode = false;
            renderInventoryTree();
            renderInventoryItems();
        });
    });
}

function renderInventoryOverviewWidget(items, title) {
    const inventoryView = getEl('inventory-view');
    const content = getEl('inventoryContent');
    if (!inventoryView || !content) return;

    let widget = getEl('inventoryOverviewWidget');
    if (!widget) {
        widget = document.createElement('div');
        widget.id = 'inventoryOverviewWidget';
        widget.style.display = 'none';
        widget.style.marginBottom = '18px';
        widget.style.padding = '15px';
        widget.style.background = '#f8f9fa';
        widget.style.borderRadius = '8px';
        widget.style.border = '1px solid #e0e0e0';

        if (content.parentElement) {
            content.parentElement.insertBefore(widget, content);
        } else {
            inventoryView.appendChild(widget);
        }
    }

    const totalItems = items.length;
    const totalQty = items.reduce((sum, item) => sum + Number(item.QuantityTotal || item.quantity_total || 0), 0);
    const availableQty = items.reduce((sum, item) => sum + Number(item.QuantityAvailable || item.quantity_available || 0), 0);
    const inStore = items.filter(i => String(i.Status || i.status || '').toLowerCase() === 'in store').length;
    const inUse = items.filter(i => ['in use', 'in-use'].includes(String(i.Status || i.status || '').toLowerCase())).length;
    const inProject = items.filter(i => ['in project', 'project'].includes(String(i.Status || i.status || '').toLowerCase())).length;
    const sets = items.filter(i => Number(i.IsSet ?? i.is_set ?? 0) === 1).length;

    widget.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 15px;">
            <div style="background: white; padding: 12px; border-radius: 6px; border-left: 4px solid #007bff; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="font-size: 11px; color: #666; text-transform: uppercase; font-weight: 700;">${escapeHtml(title)} Items</div>
                <div style="font-size: 26px; font-weight: 800; color: #1e293b; margin-top: 6px;">${totalItems.toLocaleString()}</div>
            </div>
            <div style="background: white; padding: 12px; border-radius: 6px; border-left: 4px solid #36b37e; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="font-size: 11px; color: #666; text-transform: uppercase; font-weight: 700;">Total Quantity</div>
                <div style="font-size: 26px; font-weight: 800; color: #1e293b; margin-top: 6px;">${totalQty.toLocaleString()}</div>
            </div>
            <div style="background: white; padding: 12px; border-radius: 6px; border-left: 4px solid #f59e0b; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="font-size: 11px; color: #666; text-transform: uppercase; font-weight: 700;">Available Quantity</div>
                <div style="font-size: 26px; font-weight: 800; color: #1e293b; margin-top: 6px;">${availableQty.toLocaleString()}</div>
            </div>
            <div style="background: white; padding: 12px; border-radius: 6px; border-left: 4px solid #7e22ce; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="font-size: 11px; color: #666; text-transform: uppercase; font-weight: 700;">Sets</div>
                <div style="font-size: 26px; font-weight: 800; color: #1e293b; margin-top: 6px;">${sets.toLocaleString()}</div>
            </div>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px;">
            <span style="background: #eef6ff; color: #0f5ea8; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 12px;">In Store: ${inStore}</span>
            <span style="background: #eef2ff; color: #4338ca; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 12px;">In Use: ${inUse}</span>
            <span style="background: #fff7e6; color: #b76a00; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 12px;">In Project: ${inProject}</span>
        </div>
    `;
}

function setWorkspaceChrome(mode = 'inventory') {
    const workspaceTitle = getEl('inventoryWorkspaceTitle');
    const workspaceBadge = getEl('inventoryWorkspaceBadge');
    const actions = getEl('inventoryWorkspaceActions');
    const showItemsBtn = getEl('btnInventoryShowItems');
    const consumedBtn = getEl('btnInventoryConsumed');
    const addFolderBtn = getEl('btnAddInventoryFolder');
    const addCategoryBtn = getEl('btnAddInventoryCategory');
    const addItemBtn = getEl('btnAddInventoryItem');

    if (mode === 'catalog') {
        if (workspaceTitle) workspaceTitle.textContent = 'Zoho Product Catalog';
        if (workspaceBadge) workspaceBadge.textContent = 'Read Only';
        if (workspaceBadge) workspaceBadge.style.background = '#fffbeb';
        if (workspaceBadge) workspaceBadge.style.color = '#b76a00';
        if (actions) actions.style.display = 'flex';
        if (showItemsBtn) showItemsBtn.style.display = '';
        if (consumedBtn) consumedBtn.style.display = '';
        if (addFolderBtn) addFolderBtn.style.display = 'none';
        if (addCategoryBtn) addCategoryBtn.style.display = 'none';
        if (addItemBtn) addItemBtn.style.display = 'none';
        return;
    }

    if (mode === 'consumed') {
        if (workspaceTitle) workspaceTitle.textContent = 'Consumed Inventory';
        if (workspaceBadge) workspaceBadge.textContent = 'Consumed';
        if (workspaceBadge) workspaceBadge.style.background = '#fef2f2';
        if (workspaceBadge) workspaceBadge.style.color = '#b91c1c';
        if (actions) actions.style.display = 'flex';
        if (showItemsBtn) showItemsBtn.style.display = '';
        if (consumedBtn) consumedBtn.style.display = '';
        if (addFolderBtn) addFolderBtn.style.display = 'none';
        if (addCategoryBtn) addCategoryBtn.style.display = 'none';
        if (addItemBtn) addItemBtn.style.display = 'none';
        return;
    }

    if (workspaceTitle) workspaceTitle.textContent = 'Inventory Workspace';
    if (workspaceBadge) workspaceBadge.textContent = 'Inventory';
    if (workspaceBadge) workspaceBadge.style.background = '#eef6ff';
    if (workspaceBadge) workspaceBadge.style.color = '#0f5ea8';
    if (actions) actions.style.display = 'flex';
    if (showItemsBtn) showItemsBtn.style.display = '';
    if (consumedBtn) consumedBtn.style.display = '';
    if (addFolderBtn) addFolderBtn.style.display = '';
    if (addCategoryBtn) addCategoryBtn.style.display = '';
    if (addItemBtn) addItemBtn.style.display = '';
}

function getSelectedNode() {
    if (!state.selectedNodeId) return null;
    const manager = buildHierarchyManager();
    return manager.findNode(state.selectedNodeId);
}

function matchesInventoryQuery(item, query) {
    if (!query) return true;
    // Normalize to the shape matchesQuery expects (PascalCase + lowercase mirrors)
    const shaped = {
        ID: item.ID || item.id,
        ItemName: item.ItemName || item.itemname || item.Name || item.name,
        Make: item.Make || item.make,
        Model: item.Model || item.model,
        SrNo: item.SrNo || item.srno || item.SerialNo || item.serialno,
        CurrentLocation: item.CurrentLocation || item.currentlocation,
        AssignedTo: item.AssignedTo || item.assignedto || item.assigned_to,
        Type: item.Type || item.type,
        Category: item.Category || item.category,
        Status: item.Status || item.status,
        Remarks: item.Remarks || item.remarks,
        ParentId: item.ParentId || item.parentid || item.ParentID
    };
    if (typeof window.matchesQuery === 'function') {
        return window.matchesQuery(shaped, query);
    }
    const q = String(query).toLowerCase();
    return Object.values(shaped).some((v) => v != null && String(v).toLowerCase().includes(q));
}

function getFilteredInventoryItems() {
    const searchQ = String(window.currentInventorySearchQuery || '').trim();
    // Global sidebar search: ignore hierarchy and match across all inventory holdings
    if (searchQ) {
        return (state.items || []).filter((item) => matchesInventoryQuery(item, searchQ));
    }

    if (!state.selectedNodeId) return [...state.items];

    const manager = buildHierarchyManager();
    const selectedNode = manager.findNode(state.selectedNodeId);
    if (!selectedNode) return [...state.items];

    const descendants = manager.getDescendants(selectedNode.ID, true);
    const folderIds = descendants.filter(node => node.type === 'folder').map(node => String(node.ID));
    const kindIds = descendants.filter(node => node.type === 'kind').map(node => String(node.ID));

    return state.items.filter(item => {
        const folderId = String(item.FolderId || item.folderid || '');
        const kindId = String(item.KindId || item.kindid || '');
        if (selectedNode.type === 'folder') {
            return folderIds.includes(folderId) || kindIds.includes(kindId);
        }
        return kindIds.includes(kindId);
    });
}

function getNodeLabel(node) {
    if (!node) return 'All Inventory';
    return node.Name || node.name || 'Inventory';
}

function getPageForKey(key) {
    return Math.max(1, Number(state.pageByKey[key] || 1));
}

function setPageForKey(key, page) {
    state.pageByKey[key] = Math.max(1, Number(page || 1));
}

function resetPagination(prefix = '') {
    if (!prefix) {
        state.pageByKey = {};
        return;
    }
    Object.keys(state.pageByKey).forEach(key => {
        if (key.startsWith(prefix)) {
            delete state.pageByKey[key];
        }
    });
}

function paginateRows(items, key, size) {
    const pageSize = Math.max(1, Number(size || state.pageSize));
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const currentPage = Math.min(getPageForKey(key), totalPages);
    setPageForKey(key, currentPage);
    const start = (currentPage - 1) * pageSize;
    return {
        pageItems: items.slice(start, start + pageSize),
        currentPage,
        totalPages,
        totalItems: items.length,
        key
    };
}

function renderPaginationControls(meta, label = 'items') {
    if (!meta || meta.totalPages <= 1) return '';
    return `
        <div class="inventory-pagination" data-pagination-key="${escapeHtml(meta.key)}" style="display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 14px;">
            <button class="action-button grey inventory-page-btn" data-pagination-key="${escapeHtml(meta.key)}" data-page="${meta.currentPage - 1}" ${meta.currentPage <= 1 ? 'disabled' : ''}>Prev</button>
            <span style="font-size: 12px; color: #667085; font-weight: 600;">Page ${meta.currentPage} of ${meta.totalPages} · ${meta.totalItems} ${label}</span>
            <button class="action-button blue inventory-page-btn" data-pagination-key="${escapeHtml(meta.key)}" data-page="${meta.currentPage + 1}" ${meta.currentPage >= meta.totalPages ? 'disabled' : ''}>Next</button>
        </div>
    `;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function formatInventoryStatus(status) {
    const normalized = String(status || 'In Store').trim();
    if (normalized.toLowerCase() === 'in store') return 'in-store';
    if (normalized.toLowerCase() === 'in use' || normalized.toLowerCase() === 'in-use') return 'in-use';
    if (normalized.toLowerCase() === 'in project' || normalized.toLowerCase() === 'project') return 'project';
    if (normalized.toLowerCase() === 'under inspection') return 'under-inspection';
    if (isConsumedLifecycle(normalized) || normalized.toLowerCase() === OPERATIONAL_STATUS.CONSUMED.toLowerCase()) return 'others';
    return 'others';
}

function populateInventoryHierarchyInSharedModal(existingItem = null) {
    const folderSelect = getEl('itemFolder');
    const kindSelect = getEl('itemKind');
    const brandSelect = getEl('itemBrandCategory');
    const idDisplay = getEl('kindIdentifierDisplay');

    if (!folderSelect || !kindSelect || !brandSelect) return;

    const folders = state.folders.map(folder => ({
        id: String(folder.ID || folder.id || ''),
        name: String(folder.Name || folder.name || '')
    })).filter(folder => folder.id && folder.name);

    const kinds = state.kinds.map(kind => ({
        id: String(kind.ID || kind.id || ''),
        name: String(kind.Name || kind.name || ''),
        folderid: String(kind.FolderId || kind.folderid || '')
    })).filter(kind => kind.id && kind.name);

    const selectedFolderId = String(existingItem?.FolderId || existingItem?.folderid || '');
    const selectedKindId = String(existingItem?.KindId || existingItem?.kindid || '');

    const rebuildKinds = (folderId, preferredKindId = '') => {
        kindSelect.innerHTML = '<option value="" disabled selected>Select Category...</option>';
        kinds.filter(kind => kind.folderid === String(folderId || '')).forEach(kind => {
            const opt = document.createElement('option');
            opt.value = kind.id;
            opt.textContent = kind.name;
            kindSelect.appendChild(opt);
        });
        kindSelect.disabled = !folderId;
        if (preferredKindId) kindSelect.value = preferredKindId;
    };

    folderSelect.innerHTML = '<option value="" disabled selected>Select Folder...</option>';
    folders.forEach(folder => {
        const opt = document.createElement('option');
        opt.value = folder.id;
        opt.textContent = folder.name;
        folderSelect.appendChild(opt);
    });
    folderSelect.value = selectedFolderId;

    brandSelect.innerHTML = '<option value="" selected>Generic / Default</option>';
    brandSelect.disabled = true;
    if (idDisplay) idDisplay.style.display = 'none';

    rebuildKinds(selectedFolderId, selectedKindId);

    const pathInput = getEl('itemFolderPath');
    const pathList = getEl('itemFolderPathList');
    if (pathInput && pathList) {
        pathList.innerHTML = kinds.map((kind) => {
            const folder = folders.find((item) => item.id === kind.folderid);
            return folder ? `<option value="${escapeHtml(`${folder.name} / ${kind.name}`)}"></option>` : '';
        }).join('');
        const folderName = folders.find((item) => item.id === selectedFolderId)?.name || '';
        const kindName = kinds.find((item) => item.id === selectedKindId)?.name || '';
        const stored = existingItem?.folder_path || existingItem?.folderPath || '';
        pathInput.value = stored || [folderName, kindName].filter(Boolean).join(' / ');
        pathInput.oninput = () => {
            const parts = String(pathInput.value || '').split(/[/|>]+/).map((part) => part.trim()).filter(Boolean);
            const folder = folders.find((item) => item.name.toLowerCase() === String(parts[0] || '').toLowerCase());
            const kind = folder
                ? kinds.find((item) => item.folderid === folder.id && item.name.toLowerCase() === String(parts[1] || '').toLowerCase())
                : null;
            if (folder) folderSelect.value = folder.id;
            rebuildKinds(folder ? folder.id : '', kind ? kind.id : '');
        };
    }

    folderSelect.onchange = () => {
        rebuildKinds(folderSelect.value, '');
        const pathInput = getEl('itemFolderPath');
        if (!pathInput) return;
        const folderName = folderSelect.selectedOptions[0]?.textContent || '';
        const kindName = kindSelect.selectedOptions[0]?.textContent || '';
        const parts = [folderName, kindName].map((part) => String(part || '').trim()).filter((part) => part && !part.startsWith('Select '));
        if (parts.length) pathInput.value = parts.join(' / ');
    };
    kindSelect.onchange = () => {
        brandSelect.innerHTML = '<option value="" selected>Generic / Default</option>';
        brandSelect.disabled = true;
    };
}

function openInventorySharedModal(existingItem = null) {
    if (typeof window.openAddItemModal !== 'function') {
        showToast('Shared asset modal is not available.', 'error');
        return;
    }

    window.openAddItemModal('Inventory');

    const form = getEl('addAssetItemForm');
    const modal = getEl('addAssetItemModal');
    const title = getEl('addItemModalTitle');
    const submitBtn = form?.querySelector('button[type="submit"]');
    const assetDbId = getEl('assetDbId');
    const editActions = getEl('editAssetActions');
    const childrenSection = getEl('childrenSection');
    const splitAssetsSection = getEl('splitAssetsSection');
    const qtyHistorySection = getEl('qtyHistorySection');
    const bulkActions = document.querySelector('#addAssetItemModal form > div[style*="position: sticky"] div:last-child');
    const btnOpenQtyHistory = getEl('btnOpenQtyHistory');
    const qtyFieldsContainer = getEl('qtyFieldsContainer');
    const qtyToggle = getEl('itemIsQtyTracked');
    const qtyTotalEl = getEl('itemQtyTotal');

    if (!form || !modal) return;

    const itemId = String(existingItem?.ID || existingItem?.id || '').trim();
    const isEdit = !!itemId;

    // ---------- 📅 INLINE QTY HISTORY BUTTON (next to Quantity Total) ----------
    const showInlineHistoryBtn = (visible) => {
        if (!btnOpenQtyHistory) return;
        btnOpenQtyHistory.style.display = (visible && isEdit) ? 'inline-flex' : 'none';
    };
    const updateHistoryBtnVisibility = () => {
        if (!qtyToggle) { showInlineHistoryBtn(true); return; }
        showInlineHistoryBtn(qtyToggle.checked);
    };
    if (btnOpenQtyHistory) {
        btnOpenQtyHistory.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isEdit) return;
            if (typeof window.showInventoryQuantityHistoryModal === 'function') {
                window.showInventoryQuantityHistoryModal(itemId);
            } else {
                import('./quantity-history-modal.js?v=7.04').then(() => {
                    if (window.showInventoryQuantityHistoryModal) window.showInventoryQuantityHistoryModal(itemId);
                }).catch(err => console.error('[QTY-HISTORY-BTN] import err', err));
            }
        };
    }
    if (qtyToggle) {
        qtyToggle.addEventListener('change', updateHistoryBtnVisibility);
    }
    // Show immediately by default on edit (since qty tracking default on)
    updateHistoryBtnVisibility();

    window.__inventoryModalActive = true;
    const sharedStatusSelect = getEl('itemStatus');
    if (sharedStatusSelect) {
        sharedStatusSelect.disabled = false;
        sharedStatusSelect.title = '';
        Array.from(sharedStatusSelect.options).forEach((opt) => {
            opt.disabled = false;
            opt.textContent = opt.value;
        });
    }
    form.dataset.entity = 'inventory';
    delete form.dataset.catalogZohoProductId;
    delete form.dataset.catalogUuid;
    form.dataset.inventoryEditId = itemId;
    form.dataset.inventoryPriorTotal = existingItem
        ? String(existingItem?.QuantityTotal ?? existingItem?.quantity_total ?? existingItem?.QtyOrdered ?? '')
        : '';
    form.dataset.inventoryAvailableCurrent = existingItem
        ? String(existingItem?.QuantityAvailable ?? existingItem?.quantity_available ?? 0)
        : '';
    form.dataset.inventoryWasQtyTracked = existingItem
        ? String(Number(existingItem?.IsQuantityTracked ?? existingItem?.is_quantity_tracked ?? 0))
        : '0';

    if (title) title.textContent = existingItem ? `Edit Inventory: ${existingItem.ID || existingItem.id}` : 'Add Inventory Item';
    if (submitBtn) submitBtn.textContent = existingItem ? 'Save Inventory Item' : 'Add Inventory Item';
    if (assetDbId) assetDbId.value = '';
    if (editActions) {
        editActions.style.display = isEdit ? 'flex' : 'none';
        const viewHistoryFullBtn = getEl('btnViewAssetHistory');
        if (viewHistoryFullBtn && isEdit) {
            viewHistoryFullBtn.href = `/asset/${encodeURIComponent(itemId)}`;
            viewHistoryFullBtn.textContent = '📜 View Full Inventory Details';
            viewHistoryFullBtn.target = '_blank';
        }
    }
    if (childrenSection) childrenSection.style.display = 'block';
    if (splitAssetsSection) splitAssetsSection.style.display = 'none';
    if (qtyHistorySection) qtyHistorySection.style.display = isEdit ? 'block' : 'none';
    if (bulkActions) bulkActions.style.display = 'none';

    populateInventoryHierarchyInSharedModal(existingItem);

    resetInventoryChildrenUI(existingItem);
    // Pre-render empty placeholder (will populate after API fetch below)
    renderInventoryQtyTimeline(existingItem, []);

    const setVal = (id, value) => {
        const el = getEl(id);
        if (el) el.value = value ?? '';
    };
    const setChecked = (id, checked) => {
        const el = getEl(id);
        if (el) el.checked = !!checked;
    };

    setVal('itemName', existingItem?.ItemName || existingItem?.itemname || '');
    (async () => {
        const host = document.getElementById('managedSetSection');
        let ms = existingItem?.managedSet || existingItem?.ManagedSet || null;
        if (!ms && itemId) {
            try {
                const r = await fetch(`/api/inventory/item-details/${encodeURIComponent(itemId)}`, { credentials: 'same-origin' });
                const j = await r.json();
                ms = j.item?.managedSet || j.item?.ManagedSet || null;
            } catch (_) { /* ignore */ }
        }
        if (typeof window.paintManagedSetSection === 'function') window.paintManagedSetSection(host, ms);
    })();
    setVal('itemDescription', existingItem?.ItemDescription || existingItem?.itemdescription || '');
    setVal('itemIcon', existingItem?.Icon || existingItem?.icon || '📦');
    if (window.updateIconPreview) window.updateIconPreview(existingItem?.Icon || existingItem?.icon || '📦');
    setVal('itemStatus', existingItem?.Status || existingItem?.status || 'In Store');
    setVal('itemMake', existingItem?.Make || existingItem?.make || '');
    setVal('itemModel', existingItem?.Model || existingItem?.model || '');
    setVal('itemSrNo', existingItem?.SrNo || existingItem?.srno || '');
    if (typeof window.bindSerialIdentityPanel === 'function') window.bindSerialIdentityPanel();
    if (itemId && typeof window.loadSerialIdentityPanel === 'function') {
        window.loadSerialIdentityPanel('INVENTORY', itemId);
    } else if (typeof window.hideSerialIdentityPanel === 'function') {
        window.hideSerialIdentityPanel();
    }
    setVal('itemLocation', existingItem?.CurrentLocation || existingItem?.currentlocation || 'Mumbai');
    setVal('itemDate', existingItem?.DispatchReceiveDt || existingItem?.dispatchreceivedt || '');
    setVal('itemPurchase', existingItem?.PurchaseDetails || existingItem?.purchasedetails || '');
    setVal('itemHsnCode', existingItem?.HSNCode || existingItem?.hsn_code || '');
    if (typeof window.bindHsnHistoryButton === 'function') window.bindHsnHistoryButton();
    setVal('itemRemarks', existingItem?.Remarks || existingItem?.remarks || '');
    setVal('itemWeight', existingItem?.Weight || existingItem?.weight || '');
    setVal('itemWarranty', existingItem?.warranty_months || 0);
    setVal('itemAMC', existingItem?.amc_months || 0);
    setVal('itemValue', existingItem?.AssetValue || existingItem?.asset_value || 0);
    setVal('itemCurrency', existingItem?.Currency || existingItem?.currency || 'INR');
    setVal('itemPurchaseDate', (typeof window.toDdMmYyyyInput === 'function'
        ? window.toDdMmYyyyInput(existingItem?.PurchaseDate || existingItem?.purchasedate || '')
        : (existingItem?.PurchaseDate || existingItem?.purchasedate || '')));
    setVal('itemParentId', existingItem?.ParentId || existingItem?.parentid || '');
    setVal('itemQtyUnit', existingItem?.quantity_unit || 'Nos');
    setVal('itemQtyTotal', existingItem?.QuantityTotal ?? existingItem?.quantity_total ?? '1');
    setVal('itemQtyPrecision', existingItem?.QuantityPrecision ?? existingItem?.quantity_precision ?? 0);
    setVal('itemQtyNote', existingItem?.quantity_note || '');
    if (typeof window.aeApplyQtyOverrideGuard === 'function') window.aeApplyQtyOverrideGuard({ isSplitChild: false });
    setVal('itemConvUnit', existingItem?.conversion_unit || '');
    setVal('itemConvFactor', existingItem?.conversion_factor ?? '');
    setVal('itemConvMode', existingItem?.conversion_mode || 'multiply');
    setVal('itemMAC', existingItem?.MACAddress || existingItem?.macaddress || '');
    setVal('itemIP', existingItem?.IPAddress || existingItem?.ipaddress || '');
    setVal('itemNetworkType', existingItem?.NetworkType || existingItem?.networktype || 'DHCP');
    setVal('itemPhysicalPort', existingItem?.PhysicalPort || existingItem?.physicalport || '');
    setVal('itemVLAN', existingItem?.VLAN || existingItem?.vlan || '');
    setVal('itemSocketID', existingItem?.SocketID || existingItem?.socketid || '');
    setVal('itemUserID', existingItem?.UserID || existingItem?.userid || '');

    setChecked('itemWarrantyTracking', (existingItem?.warranty_tracking ?? 1) !== 0);
    const existingTracked = Number(existingItem?.IsQuantityTracked ?? existingItem?.is_quantity_tracked ?? 1) !== 0;
    setChecked('itemIsQtyTracked', existingTracked);
    setChecked('itemIsSet', Number(existingItem?.IsSet ?? existingItem?.is_set ?? 0) === 1);

    if (qtyToggle) {
        qtyToggle.disabled = false;
        const onToggle = () => {
            if (qtyFieldsContainer) qtyFieldsContainer.style.display = qtyToggle.checked ? 'grid' : 'none';
            if (qtyToggle.checked) {
                const qtyUnitEl = getEl('itemQtyUnit');
                const qtyPrecisionEl = getEl('itemQtyPrecision');
                if (qtyUnitEl && !String(qtyUnitEl.value || '').trim()) qtyUnitEl.value = 'Nos';
                if (qtyTotalEl && !String(qtyTotalEl.value || '').trim()) qtyTotalEl.value = String(Math.max(1, Number(existingItem?.QuantityTotal ?? existingItem?.quantity_total ?? 1)));
                if (qtyPrecisionEl && !String(qtyPrecisionEl.value || '').trim()) qtyPrecisionEl.value = '0';
            }
            updateHistoryBtnVisibility();
        };
        qtyToggle.onchange = onToggle;
        onToggle();
    }

    const srNoInput = getEl('itemSrNo');
    const srNoBatch = getEl('itemSrNoBatch');
    const batchList = getEl('batchSnListContainer');
    const btnToggleBatch = getEl('btnToggleBatchMode');
    const isBatch = Number(existingItem?.IsBatch ?? existingItem?.is_batch ?? 0) === 1;
    if (srNoInput && srNoBatch && btnToggleBatch) {
        if (isBatch) {
            srNoInput.style.display = 'none';
            srNoBatch.style.display = 'block';
            srNoBatch.value = existingItem?.SrNo || existingItem?.srno || '';
            if (batchList) {
                batchList.style.display = 'none';
                batchList.innerHTML = '';
            }
            btnToggleBatch.style.display = 'block';
            btnToggleBatch.textContent = 'Disable Batch S/N';
        } else {
            srNoInput.style.display = 'block';
            srNoBatch.style.display = 'none';
            btnToggleBatch.style.display = 'block';
            btnToggleBatch.textContent = 'Enable Batch S/N';
        }
    }

    modal.style.display = 'flex';

    if (isEdit) {
        // ---------- LOAD QTY HISTORY EVENTS + CHILDREN ----------
        // Primary: /api/inventory/item-details/:id  (if server endpoint added later)
        // Fallback: /api/quantity/events?asset_id=<ID> (ALREADY EXISTS, used by showQuantityHistoryModal!)
        const primaryPromise = (async () => {
            try {
                const res = await fetch(`/api/inventory/item-details/${encodeURIComponent(itemId)}`, {
                    method: 'GET',
                    headers: { 'x-user': window.currentUser || window.username || '' }
                });
                if (!res.ok) return null;
                return await res.json();
            } catch (e) {
                return null;
            }
        })();

        const fallbackQtyPromise = (async () => {
            try {
                const res = await fetch(`/api/quantity/events?asset_id=${encodeURIComponent(itemId)}&limit=50`, {
                    method: 'GET',
                    headers: { 'x-user': window.currentUser || window.username || '' }
                });
                if (!res.ok) return [];
                const data = await res.json();
                const arr = data?.events || data?.rows || data?.data || data || [];
                return Array.isArray(arr) ? arr : [];
            } catch (e) {
                return [];
            }
        })();

        Promise.all([primaryPromise, fallbackQtyPromise]).then(([primaryData, fallbackQty]) => {
            // ---------- CHILDREN (from primary response only) ----------
            if (primaryData) {
                const children = Array.isArray(primaryData?.children) ? primaryData.children : [];
                resetInventoryChildrenUI(existingItem);
                const noQrChildren = children.filter(c => c.NoQR === 1 || c.NoQR === true || c.noqr === 1);
                const linkedChildren = children.filter(c => !(c.NoQR === 1 || c.NoQR === true || c.noqr === 1));
                noQrChildren.forEach(child => addInventoryChildField(child));
                linkedChildren.forEach(child => addInventoryLinkedItem(child));
            }

            // ---------- QTY EVENTS (primary > fallback) ----------
            const eventsFromPrimary = Array.isArray(primaryData?.quantityEvents) ? primaryData.quantityEvents : null;
            const qtyEvents = (eventsFromPrimary && eventsFromPrimary.length > 0)
                ? eventsFromPrimary
                : fallbackQty || [];

            renderInventoryQtyTimeline(existingItem, qtyEvents);
        }).catch(err => {
            console.warn('[Inventory Edit] Failed to load details/qty history:', err);
        });
    }
}
window.openInventorySharedModal = openInventorySharedModal;

function resetInventoryChildrenUI(existingItem = null) {
    const childrenContainer = getEl('childrenListContainer');
    const linkedList = getEl('linkedComponentsList');
    const searchInput = getEl('linkComponentSearch');
    const resultsContainer = getEl('linkComponentResults');
    const btnAddChild = getEl('btnAddChildField');

    if (childrenContainer) childrenContainer.innerHTML = '';
    if (linkedList) linkedList.innerHTML = '';
    if (searchInput) searchInput.value = '';
    if (resultsContainer) {
        resultsContainer.innerHTML = '';
        resultsContainer.style.display = 'none';
    }

    if (btnAddChild) {
        btnAddChild.onclick = () => addInventoryChildField();
    }

    if (searchInput && resultsContainer && linkedList) {
        const currentId = String(existingItem?.ID || existingItem?.id || '');
        searchInput.oninput = () => {
            const query = String(searchInput.value || '').toLowerCase().trim();
            if (query.length < 2) {
                resultsContainer.style.display = 'none';
                return;
            }

            const matches = (state.items || []).filter(it => {
                const id = String(it.ID || it.id || '').toLowerCase();
                const name = String(it.ItemName || it.itemname || '').toLowerCase();
                const srno = String(it.SrNo || it.srno || '').toLowerCase();
                const make = String(it.Make || it.make || '').toLowerCase();
                const model = String(it.Model || it.model || '').toLowerCase();
                const parentId = String(it.ParentId || it.parentid || '');

                if (!id || id === String(currentId || '').toLowerCase()) return false;

                const hit = id.includes(query) || name.includes(query) || srno.includes(query) || make.includes(query) || model.includes(query);
                if (!hit) return false;

                if (parentId && parentId !== currentId) return false;
                return true;
            }).slice(0, 10);

            if (matches.length === 0) {
                resultsContainer.innerHTML = '<div style="padding: 5px 10px; font-size: 12px; color: #999;">No results</div>';
                resultsContainer.style.display = 'block';
                return;
            }

            resultsContainer.innerHTML = matches.map(m => {
                const id = escapeHtml(m.ID || m.id || '');
                const name = escapeHtml(m.ItemName || m.itemname || '');
                const sr = escapeHtml(m.SrNo || m.srno || '');
                return `
                    <div class="search-result-item" data-id="${id}" style="padding: 8px 12px; cursor: pointer; border-bottom: 1px solid #eee; font-size: 12px; display: flex; flex-direction: column; line-height: 1.3;">
                        <div style="display: flex; justify-content: space-between;">
                            <span style="font-weight: bold;">${name}</span>
                            <span style="color: #666; font-size: 11px;">${sr || 'No Serial'}</span>
                        </div>
                        <div style="font-size: 10px; color: #999;">ID: ${id}</div>
                    </div>
                `;
            }).join('');
            resultsContainer.style.display = 'block';

            resultsContainer.querySelectorAll('.search-result-item').forEach(node => {
                node.onclick = () => {
                    const id = node.getAttribute('data-id');
                    const match = matches.find(m => String(m.ID || m.id || '') === String(id || ''));
                    if (match) addInventoryLinkedItem(match);
                    searchInput.value = '';
                    resultsContainer.style.display = 'none';
                };
            });
        };

        if (!window.__inventoryChildrenSearchCloserBound) {
            window.__inventoryChildrenSearchCloserBound = true;
            document.addEventListener('click', (e) => {
                const currentSearch = document.getElementById('linkComponentSearch');
                const currentResults = document.getElementById('linkComponentResults');
                if (!currentSearch || !currentResults) return;
                if (!currentSearch.contains(e.target) && !currentResults.contains(e.target)) {
                    currentResults.style.display = 'none';
                }
            });
        }
    }
}

function addInventoryLinkedItem(item) {
    const linkedList = getEl('linkedComponentsList');
    if (!linkedList) return;

    const id = String(item?.ID || item?.id || '').trim();
    if (!id) return;
    const existing = Array.from(linkedList.querySelectorAll('.linked-component-tag')).some(el => el.getAttribute('data-id') === id);
    if (existing) return;

    const tag = document.createElement('div');
    tag.className = 'linked-component-tag';
    tag.setAttribute('data-id', id);
    tag.style = 'background: #e7f3ff; color: #0078d4; padding: 4px 10px; border-radius: 12px; font-size: 11px; display: flex; align-items: center; gap: 8px; border: 1px solid #0078d4;';

    const displayName = String(item.ItemName || item.itemname || 'Component');
    const displaySr = item.SrNo || item.srno ? `(${item.SrNo || item.srno})` : '';

    tag.innerHTML = `
        <div style="display: flex; flex-direction: column; line-height: 1.2;">
            <span style="font-weight: bold;">${escapeHtml(displayName)} ${escapeHtml(displaySr)}</span>
            <span style="font-size: 9px; opacity: 0.7;">ID: ${escapeHtml(id)}</span>
        </div>
        <span class="remove-link" style="cursor: pointer; font-weight: bold; font-size: 14px;">&times;</span>
    `;

    tag.querySelector('.remove-link').onclick = () => tag.remove();
    linkedList.appendChild(tag);
}

function addInventoryChildField(data = null) {
    const container = getEl('childrenListContainer');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'child-asset-row';
    row.style = 'display: grid; grid-template-columns: 1fr 1fr 1fr 1fr auto; gap: 10px; margin-bottom: 8px; align-items: center; background: #f8f9fa; padding: 8px; border-radius: 4px; border: 1px solid #e9ecef;';

    const compId = data?.ID || data?.id || '';

    row.innerHTML = `
        <input type="hidden" class="child-id" value="${escapeHtml(compId)}">
        <input type="text" class="child-name" placeholder="Component Name (e.g. RAM)" value="${escapeHtml(data?.ItemName || data?.itemname || '')}" style="padding: 5px; border: 1px solid #ccc; border-radius: 4px; font-size: 12px;">
        <input type="text" class="child-make" placeholder="Make" value="${escapeHtml(data?.Make || data?.make || '')}" style="padding: 5px; border: 1px solid #ccc; border-radius: 4px; font-size: 12px;">
        <input type="text" class="child-model" placeholder="Model" value="${escapeHtml(data?.Model || data?.model || '')}" style="padding: 5px; border: 1px solid #ccc; border-radius: 4px; font-size: 12px;">
        <input type="text" class="child-srno" placeholder="Serial No" value="${escapeHtml(data?.SrNo || data?.srno || '')}" style="padding: 5px; border: 1px solid #ccc; border-radius: 4px; font-size: 12px;">
        <button type="button" class="remove-child-btn" style="background: #dc3545; color: white; border: none; border-radius: 4px; padding: 4px 8px; cursor: pointer; font-size: 12px;">&times;</button>
    `;

    row.querySelector('.remove-child-btn').onclick = () => row.remove();
    container.appendChild(row);
}

function renderInventoryQtyTimeline(existingItem, events) {
    const historySection = getEl('qtyHistorySection');
    const timelineContainer = getEl('qtyHistoryTimeline');

    if (!historySection) return;
    historySection.style.display = 'block';

    const itemId = String(existingItem?.ID || existingItem?.id || '').trim();
    const historyHeader = historySection.querySelector('h4');
    if (historyHeader) {
        if (itemId) {
            const openHistoryFnExists = (typeof window.showInventoryQuantityHistoryModal === 'function' || typeof window.showQuantityHistoryModal === 'function');
            historyHeader.innerHTML = `Quantity History & Timeline
                <a href="#" onclick="${openHistoryFnExists ? `window.showInventoryQuantityHistoryModal('${escapeAttr(itemId)}');` : ''} return false;"
                   style="float: right; font-size: 11px; color: #0056b3; background: #e7f3ff; padding: 2px 8px; border-radius: 4px; text-decoration: none; border: 1px solid #b3d7ff; cursor: ${openHistoryFnExists ? 'pointer' : 'not-allowed'}; opacity: ${openHistoryFnExists ? 1 : 0.55};">
                   Open Full History
                </a>`;
        } else {
            historyHeader.textContent = 'Quantity History & Timeline';
        }
    }

    if (!timelineContainer) return;

    const safeEvents = Array.isArray(events) ? events : [];
    if (safeEvents.length === 0) {
        timelineContainer.innerHTML = '<div style="padding: 20px; text-align: center; color: #94a3b8; font-style: italic;">No quantity history recorded yet.</div>';
        return;
    }

    timelineContainer.innerHTML = safeEvents.map(e => {
        const presented = presentEvent(e);
        const date = new Date(presented.timestamp || '').toLocaleString();
        const type = normalizeEventType(presented.type || '');
        const displayName = presented.display_name || getEventDisplayName(type);
        const actor = presented.actor || '-';
        const note = presented.note || '';
        const metadata = presented.metadata || null;
        const ui = presented.ui || getEventUi(type);
        const color = ui.color || '#0078d4';
        const icon = ui.icon || '⚖️';

        const prev = presented.previous_value;
        const next = presented.new_value;
        let changeHtml = '';
        if (prev || next) {
            const rows = [];
            const keys = new Set([
                ...Object.keys(prev || {}),
                ...Object.keys(next || {})
            ]);
            keys.forEach((k) => {
                const a = prev ? prev[k] : undefined;
                const b = next ? next[k] : undefined;
                if (String(a) === String(b)) return;
                rows.push(`<div><b style="color: #1e293b;">${escapeHtml(k)}:</b> ${escapeHtml(a ?? '—')} → ${escapeHtml(b ?? '—')}</div>`);
            });
            if (rows.length) {
                changeHtml = `<div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed #e2e8f0; font-family: monospace; font-size: 11px; color: #475569;">${rows.join('')}</div>`;
            }
        } else if (metadata) {
            changeHtml = `
                    <div style="margin-top: 6px; padding-top: 6px; border-top: 1px dashed #e2e8f0; font-family: monospace; font-size: 11px; color: #475569;">
                        ${Object.entries(metadata)
                            .filter(([k]) => !['schema_version', 'entity_type', 'entity_id', 'previous_value', 'new_value'].includes(k))
                            .map(([k, v]) => `<div><b style="color: #1e293b;">${escapeHtml(k)}:</b> ${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : v)}</div>`)
                            .join('')}
                    </div>`;
        }

        return `
            <div style="padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0; border-left: 4px solid ${color}; background: #fff; font-size: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span>${icon}</span>
                        <span style="font-weight: 800; color: ${color}; font-size: 11px;">${escapeHtml(displayName)}</span>
                    </div>
                    <span style="color: #64748b; font-size: 11px;">${escapeHtml(date)}</span>
                </div>
                <div style="color: #1e293b; font-weight: 700; margin-bottom: 2px;">By ${escapeHtml(actor)}</div>
                ${note ? `<div style="color: #475569; font-style: italic; margin-top: 4px; padding: 4px 8px; background: #f8fafc; border-radius: 4px; border-left: 2px solid #cbd5e1;">"${escapeHtml(note)}"</div>` : ''}
                ${changeHtml}
            </div>
        `;
    }).join('');
}

function normalizeDisplayIcon(icon, fallbackEmoji = '📦') {
    const displayImg = String(icon || '').trim();
    if (!displayImg) return { type: 'emoji', value: fallbackEmoji };
    const isUrl = displayImg.startsWith('/') || displayImg.startsWith('http');
    if (isUrl) return { type: 'url', value: displayImg };
    const isEmoji = /[^\x00-\x7F]/.test(displayImg);
    if (isEmoji) return { type: 'emoji', value: displayImg };
    const isMaterialIcon = /^[a-z0-9_]+$/i.test(displayImg);
    if (isMaterialIcon) return { type: 'material', value: displayImg };
    return { type: 'emoji', value: displayImg };
}

function renderIconHtml(icon, fallbackEmoji) {
    const normalized = normalizeDisplayIcon(icon, fallbackEmoji);
    if (normalized.type === 'url') {
        return `<img src="${escapeHtml(normalized.value)}" style="width: 48px; height: 48px; object-fit: contain;" onerror="this.src='/static/icons/package.svg';">`;
    }
    if (normalized.type === 'material') {
        return `<i class="material-icons" style="font-size: 48px; color: #007bff;">${escapeHtml(normalized.value)}</i>`;
    }
    return `<span style="font-size: 40px; line-height: 48px; display: block; text-align: center;">${escapeHtml(normalized.value)}</span>`;
}

function computeNodeStats(node, manager) {
    const nodeDescendants = manager.getDescendants(node.ID, true);
    const folderIds = nodeDescendants.filter(d => d.type === 'folder').map(d => String(d.ID));
    const kindIds = nodeDescendants.filter(d => d.type === 'kind').map(d => String(d.ID));

    const items = state.items.filter(item => {
        const folderId = String(item.FolderId || item.folderid || '');
        const kindId = String(item.KindId || item.kindid || '');
        if (node.type === 'folder') {
            return folderIds.includes(folderId) || kindIds.includes(kindId);
        }
        return kindIds.includes(kindId);
    });

    return {
        itemCount: items.length,
        totalQty: items.reduce((sum, item) => sum + Number(item.QuantityTotal || item.quantity_total || 0), 0),
        availableQty: items.reduce((sum, item) => sum + Number(item.QuantityAvailable || item.quantity_available || 0), 0)
    };
}

function renderInventoryNodeCards(nodes, manager) {
    if (!nodes.length) return '';

    return nodes.map(node => {
        const stats = computeNodeStats(node, manager);
        const borderColor = stats.itemCount > 0 ? '#007bff' : '#ddd';
        const isKind = node.type === 'kind';
        const fallbackEmoji = isKind ? '📦' : '📂';
        const iconHtml = renderIconHtml(node.DisplayImage || node.Icon, fallbackEmoji);

        return `
            <div class="asset-card inventory-node-card" data-node-id="${escapeHtml(node.ID)}" style="position: relative; cursor: pointer; border-top: 3px solid ${borderColor};">
                <div class="asset-card-icon">
                    ${iconHtml}
                </div>
                <div class="asset-card-header">
                    <span class="asset-card-title">${escapeHtml(node.Name)}</span>
                    <div style="font-size: 11px; color: #334155; font-weight: 700; margin-top: 4px;">
                        Total Items: ${stats.itemCount.toLocaleString()}
                    </div>
                    <div style="font-size: 11px; color: #0078d4; font-weight: 600; margin-top: 2px; display: flex; flex-direction: column; gap: 2px;">
                        <span>Total Quantity: ${stats.totalQty.toLocaleString()}</span>
                        <span style="color: #15803d;">Available Quantity: ${stats.availableQty.toLocaleString()}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function renderInventoryItemCards(items) {
    if (!items.length) return '';

    return items.map(item => {
        const itemName = escapeHtml(item.ItemName || item.itemname || '-');
        const status = escapeHtml(item.Status || item.status || 'In Store');
        const statusClass = formatInventoryStatus(status);
        const iconHtml = renderIconHtml(item.Icon, '📦');

        const total = Number(item.QuantityTotal || item.quantity_total || 0);
        const available = Number(item.QuantityAvailable || item.quantity_available || 0);
        const fromCatalog = String(item.zoho_product_id || item.ZohoProductId || '').trim() !== '' || String(item.catalog_uuid || item.CatalogUUID || '').trim() !== '';

        return `
            <div class="asset-card inventory-item-card" data-item-id="${escapeHtml(item.ID || item.id || '')}" style="cursor: pointer;">
                <div class="asset-card-icon" style="font-size: 24px;">
                    ${iconHtml.replace('48px', '32px').replace('40px', '24px').replace('48px', '32px')}
                </div>
                <div class="asset-card-header">
                    <span class="asset-card-title">${itemName}</span>
                    <div style="display: flex; align-items: center; gap: 8px; margin-top: 2px;">
                        <span class="status-badge ${statusClass}">${status}</span>
                        ${fromCatalog ? `<span class="status-badge" style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a;">Catalog</span>` : ''}
                    </div>
                    <div style="font-size: 11px; color: #666; margin-top: 8px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
                        <button type="button" class="inv-row-qty-usage" data-id="${escapeAttr(item.ID || item.id || '')}" title="Where currently used"
                            style="color:#0078d4;background:#eff6ff;padding:2px 8px;border-radius:6px;border:1px solid #bfdbfe;font-size:11px;font-weight:700;cursor:pointer;">
                            Total Quantity: ${total} ▾
                        </button>
                        <span><strong>Available Quantity:</strong> ${available}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * TABLE list view for inventory items - matches the datatable column layout the user
 * referenced in "Mouse Inventory" kind modal (ID | Icon | Item Name | Status | Make |
 * Model | Serial No | Location | Assigned To | Purchase Date | Warranty | Quantity | Parent ID)
 * Plus action buttons: Edit | 📅 History | Details | QR
 */
function renderInventoryItemsTable(items) {
    if (!items || !items.length) {
        return `
            <div class="card-panel" style="padding: 30px; text-align: center; color: #667085;">
                No assets / inventory items found for this kind.
            </div>
        `;
    }

    const fmtDate = (v) => {
        if (!v) return '-';
        if (typeof window.formatDisplayDate === 'function') return escapeHtml(window.formatDisplayDate(v));
        const text = String(v).trim();
        const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
        return escapeHtml(text);
    };

    const rows = items.map(item => {
        const id = item.ID || item.id || '';
        const itemName = escapeHtml(item.ItemName || item.itemname || '-');
        const status = escapeHtml(item.Status || item.status || 'In Store');
        const statusClass = formatInventoryStatus(status);
        const iconHtml = renderIconHtml(item.Icon, '📦').replace('48px', '28px').replace('40px', '22px').replace('48px', '28px');
        const make = escapeHtml(item.Make || item.make || '-');
        const model = escapeHtml(item.Model || item.model || '-');
        const srnoRaw = item.SerialNo || item.serialno || item.SrNo || item.srno || '';
        const srnoCell = (typeof window.serialsTableCellHtml === 'function')
            ? window.serialsTableCellHtml('INVENTORY', id, srnoRaw)
            : `<span style="font-family: monospace; font-size: 11px;">${escapeHtml(srnoRaw || '-')}</span>`;
        const location = escapeHtml(item.CurrentLocation || item.currentlocation || '-');
        const assigned = escapeHtml(item.AssignedTo || item.assignedto || item.assigned_to || '-');
        const purchase = fmtDate(item.PurchaseDate || item.purchasedate);
        const warranty = escapeHtml(item.WarrantyMonths != null ? `${item.WarrantyMonths}M` : (item.warranty_months != null ? `${item.warranty_months}M` : '-'));
        const total = Number(item.QuantityTotal || item.quantity_total || 0);
        const parentId = escapeHtml(item.ParentID || item.parentid || '-');
        const idAttr = escapeAttr(id);
        const isQtyTracked = Boolean(item.IsQuantityTracked === 1 || item.is_quantity_tracked === 1 || item.QuantityRootId || item.quantity_root_id);
        const isConsumed = isConsumedLifecycle(item);

        return `
            <tr class="inventory-table-row" data-item-id="${idAttr}" style="cursor: pointer;">
                <td style="font-family: monospace; font-size: 11px; white-space: nowrap;">${escapeHtml(id)}</td>
                <td style="text-align:center;">${iconHtml}</td>
                <td>
                    <div style="font-weight: 600;">${itemName}</div>
                    ${isQtyTracked ? `<button type="button" class="inv-row-qty-history" data-id="${idAttr}" style="margin-top:3px; color: #4338ca; background: #e0e7ff; padding: 2px 6px; border-radius: 4px; border: 1px solid #c7d2fe; font-size: 10px; font-weight: 700; cursor: pointer;">📅 History</button>` : ''}
                </td>
                <td><span class="status-badge ${statusClass}">${status}</span></td>
                <td>${make}</td>
                <td>${model}</td>
                <td>${srnoCell}</td>
                <td>${location}</td>
                <td>${assigned}</td>
                <td style="white-space: nowrap;">${purchase}</td>
                <td>${warranty}</td>
                <td style="text-align: right;">
                    <button type="button" class="inv-row-qty-usage" data-id="${idAttr}" title="Where currently used"
                        style="display:inline-flex;align-items:center;gap:4px;color:#0078d4;background:#eff6ff;padding:4px 8px;border-radius:6px;border:1px solid #bfdbfe;font-size:11px;font-weight:700;cursor:pointer;">
                        <strong>${total}</strong>
                        <span style="font-size:10px;opacity:0.85;">▾ use</span>
                    </button>
                </td>
                <td style="font-family: monospace; font-size: 11px;">${parentId}</td>
                <td style="white-space: nowrap;">
                    <div style="display: flex; gap: 4px; flex-wrap: nowrap;">
                        <button type="button" class="inv-row-edit" data-id="${idAttr}" title="Edit" style="background: #dbeafe; color: #1e40af; border: 1px solid #bfdbfe; padding: 3px 7px; border-radius: 4px; cursor: pointer; font-weight: 600; font-size: 11px;">Edit</button>
                        ${(!isConsumed && isQtyTracked && hasPermission('inventory.adjust')) ? `<button type="button" class="inv-row-consume" data-id="${idAttr}" title="Consume quantity" style="background: #fee2e2; color: #991b1b; border: 1px solid #fecaca; padding: 3px 7px; border-radius: 4px; cursor: pointer; font-weight: 600; font-size: 11px;">Consume</button>` : ''}
                        <button type="button" class="inv-row-details" data-id="${idAttr}" title="View Full Details" style="background: #e0e7ff; color: #4338ca; border: 1px solid #c7d2fe; padding: 3px 7px; border-radius: 4px; cursor: pointer; font-weight: 600; font-size: 11px;">Details</button>
                        <button type="button" class="inv-row-print-qr" data-id="${idAttr}" title="Print QR / Label" style="background: #cffafe; color: #0e7490; border: 1px solid #a5f3fc; padding: 3px 7px; border-radius: 4px; cursor: pointer; font-weight: 600; font-size: 11px;">🖨️ QR</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    return `
        <div class="frozen-table-shell">
            <div class="frozen-table-head-host"></div>
            <div class="frozen-table-body">
            <table id="inventoryItemsDataTable" style="width: 100%; border-collapse: collapse; min-width: 1600px;">
                <thead>
                    <tr>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">ID</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Icon</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Item Name</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Status</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Make</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Model</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Serial No</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Location</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Assigned To</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Purchase Date</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Warranty</th>
                        <th style="text-align: right; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Total Quantity</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Parent ID</th>
                        <th style="text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px;">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
            </table>
            </div>
        </div>
    `;
}

function renderInventoryItems() {
    const title = getEl('inventoryPanelTitle');
    const subtitle = getEl('inventoryPanelSubtitle');
    const stats = getEl('inventoryStats');
    const content = getEl('inventoryContent');
    if (!title || !subtitle || !stats || !content) return;

    if (state.catalogMode) {
        renderCatalogView();
        return;
    }

    if (state.consumedMode) {
        renderConsumedInventoryView();
        return;
    }

    setWorkspaceChrome('inventory');
    const searchQ = String(window.currentInventorySearchQuery || '').trim();
    const selectedNode = searchQ ? null : getSelectedNode();
    const manager = buildHierarchyManager();
    const items = getFilteredInventoryItems().sort((a, b) => String(a.ItemName || a.itemname || '').localeCompare(String(b.ItemName || b.itemname || '')));

    title.textContent = searchQ
        ? `Search results`
        : getNodeLabel(selectedNode);
    subtitle.textContent = searchQ
        ? `${items.length} inventory match${items.length === 1 ? '' : 'es'} for “${searchQ}”`
        : (selectedNode
            ? 'Inventory records linked to this hierarchy node.'
            : 'Standalone inventory workspace for 9090.');

    const displayNodes = searchQ ? [] : (selectedNode ? (selectedNode.children || []) : (manager.tree || []));
    const isLeafKind = !searchQ && selectedNode && selectedNode.type === 'kind' && (!selectedNode.children || selectedNode.children.length === 0);
    // Root, the first folder, categories, and makes can all switch. Table lists holdings in that scope.
    const allowHoldingsTable = items.length > 0;

    // ---- View Mode Resolution: TABLE for leaf lists and search, CARDS until the user picks Table ----
    const autoMode = (searchQ || isLeafKind) ? 'table' : 'cards';
    let viewMode = state.viewMode || autoMode;
    if (!allowHoldingsTable && !isLeafKind && viewMode === 'table' && displayNodes.length > 0) {
        viewMode = 'cards';
    }
    const showHoldingsTable = allowHoldingsTable && viewMode === 'table' && !isLeafKind;
    const showItems = searchQ || isLeafKind || showHoldingsTable || (!selectedNode && items.length > 0 && viewMode !== 'table');

    const nodePageMeta = paginateRows(displayNodes, `nodes:${selectedNode ? selectedNode.ID : 'root'}`);
    const nodeCardsHtml = nodePageMeta.pageItems.length ? renderInventoryNodeCards(nodePageMeta.pageItems, manager) : '';
    const uncategorized = !searchQ && !selectedNode
        ? items.filter(item => !String(item.FolderId || item.folderid || '').trim() && !String(item.KindId || item.kindid || '').trim())
        : [];
    const itemSource = (searchQ || isLeafKind || showHoldingsTable) ? items : uncategorized;
    const itemPageKey = searchQ ? `search:${searchQ}` : ((isLeafKind || showHoldingsTable) ? `items:${selectedNode?.ID || 'root'}` : 'uncategorized:root');
    const itemPageMeta = showItems ? paginateRows(itemSource, itemPageKey, state.holdingPageSize) : null;
    const pageItems = itemPageMeta?.pageItems || [];
    const itemCardsHtml = itemPageMeta && viewMode === 'cards' ? renderInventoryItemCards(pageItems) : '';
    const itemTableHtml = itemPageMeta && viewMode === 'table' ? renderInventoryItemsTable(pageItems) : '';
    const uncategorizedPageMeta = !searchQ && !selectedNode && !showHoldingsTable && uncategorized.length > 0 ? paginateRows(uncategorized, 'uncategorized:root', state.holdingPageSize) : null;
    const uncategorizedHtml = uncategorizedPageMeta && viewMode === 'cards' ? renderInventoryItemCards(uncategorizedPageMeta.pageItems) : (uncategorizedPageMeta && viewMode === 'table' ? renderInventoryItemsTable(uncategorizedPageMeta.pageItems) : '');
    const haveAnyItemsToShow = Boolean(itemCardsHtml || itemTableHtml || uncategorizedHtml);
    // Child cards do not paint holdings, so the switch has to stay up on folders and the inventory home.
    const showViewToggle = haveAnyItemsToShow || allowHoldingsTable;

    // ---- Top bar: Overview toggle + CARDS / TABLE view toggle when items shown ----
    const widget = getEl('inventoryOverviewWidget');
    const widgetVisible = widget && widget.style.display !== 'none';
    const arrow = widgetVisible ? '▲' : '▼';
    const bg = widgetVisible ? '#f0f7ff' : 'white';
    const color = widgetVisible ? '#007bff' : '#555';
    const border = widgetVisible ? '#b3d7ff' : '#e0e0e0';
    const activeTabBg = '#1d4ed8';
    const activeTabFg = 'white';
    const inactiveTabBg = 'white';
    const inactiveTabFg = '#475569';
    const cardsActive = viewMode === 'cards';
    const tableActive = viewMode === 'table';
    const viewToggleHtml = showViewToggle ? `
        <div style="display: inline-flex; align-items: center; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
            <button type="button" id="btnInvViewCards" style="
                display: inline-flex; align-items: center; gap: 4px;
                padding: 4px 12px; font-size: 11px; font-weight: 700; cursor: pointer;
                border: none; background: ${cardsActive ? activeTabBg : inactiveTabBg}; color: ${cardsActive ? activeTabFg : inactiveTabFg};
            ">🗂️ Cards</button>
            <button type="button" id="btnInvViewTable" style="
                display: inline-flex; align-items: center; gap: 4px;
                padding: 4px 12px; font-size: 11px; font-weight: 700; cursor: pointer;
                border: none; background: ${tableActive ? activeTabBg : inactiveTabBg}; color: ${tableActive ? activeTabFg : inactiveTabFg};
            ">📋 Table</button>
        </div>
    ` : '';

    stats.innerHTML = `
        ${searchQ ? `<span style="background:#e7f3ff;color:#0078d4;padding:2px 8px;border-radius:12px;font-size:11px;display:inline-flex;align-items:center;gap:5px;border:1px solid #0078d4;">🔍 "${escapeHtml(searchQ)}" <span id="btnClearInvSearch" style="cursor:pointer;font-weight:bold;">&times;</span></span>` : ''}
        ${viewToggleHtml}
        <div id="btnToggleInventoryOverview" style="
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background: ${bg};
            padding: 4px 10px;
            border-radius: 6px;
            cursor: pointer;
            border: 1px solid ${border};
            color: ${color};
            user-select: none;
            box-shadow: 0 1px 2px rgba(0,0,0,0.05);
        ">
            <span style="font-weight: 600; font-size: 11px;">Inventory Overview</span>
            <span id="toggleInventoryArrow" style="font-size: 9px; color: #777;">${arrow}</span>
        </div>
    `;

    renderInventoryOverviewWidget(items, title.textContent || 'Inventory');
    const toggle = getEl('btnToggleInventoryOverview');
    getEl('btnClearInvSearch')?.addEventListener('click', (e) => {
        e.stopPropagation();
        window.currentInventorySearchQuery = '';
        const input = document.getElementById('globalSidebarSearch') || document.querySelector('.sidebar-search input');
        if (input) input.value = '';
        renderInventoryItems();
    });
    if (toggle) {
        toggle.onclick = (e) => {
            e.stopPropagation();
            const w = getEl('inventoryOverviewWidget');
            if (!w) return;
            const isHidden = w.style.display === 'none';
            w.style.display = isHidden ? 'block' : 'none';
            renderInventoryItems();
        };
    }
    const btnCards = getEl('btnInvViewCards');
    if (btnCards) btnCards.onclick = (e) => { e.stopPropagation(); state.viewMode = 'cards'; renderInventoryItems(); };
    const btnTable = getEl('btnInvViewTable');
    if (btnTable) btnTable.onclick = (e) => { e.stopPropagation(); state.viewMode = 'table'; renderInventoryItems(); };

    if (!nodeCardsHtml && !haveAnyItemsToShow) {
        content.innerHTML = `
            <div class="card-panel" style="padding: 30px; text-align: center; color: #667085;">
                No inventory folders, categories, or items yet.
            </div>
        `;
        return;
    }

    const itemsSectionTitle = !selectedNode && uncategorizedPageMeta && !showHoldingsTable ? 'Uncategorized Inventory Items' : ((isLeafKind || showHoldingsTable) ? `${escapeHtml(title.textContent || 'Inventory Items')}` : '');
    const itemsInnerHtml = (viewMode === 'table' ? itemTableHtml : itemCardsHtml) || uncategorizedHtml;
    const paginationKeyForItems = (uncategorizedPageMeta ? uncategorizedPageMeta : itemPageMeta);
    const visibleNodeCardsHtml = showHoldingsTable ? '' : nodeCardsHtml;

    content.innerHTML = `
        ${visibleNodeCardsHtml ? `<div><div class="asset-grid" style="height: auto; width: 100%;">${visibleNodeCardsHtml}</div>${renderPaginationControls(nodePageMeta, 'nodes')}</div>` : ''}
        ${haveAnyItemsToShow ? `
            <div class="${viewMode === 'table' ? 'frozen-table-section' : ''}" style="margin-top: 18px;">
                ${itemsSectionTitle ? `<div style="margin: 0 0 10px 0; font-weight: 700; color: #475569; font-size: 13px; flex-shrink: 0;">${itemsSectionTitle}</div>` : ''}
                ${viewMode === 'cards' ? `<div class="asset-grid" style="height: auto; width: 100%;">${itemsInnerHtml}</div>` : itemsInnerHtml}
                ${renderPaginationControls(paginationKeyForItems, 'items')}
            </div>
        ` : ''}
    `;

    content.querySelectorAll('.inventory-node-card').forEach(card => {
        card.addEventListener('click', async () => {
            const nodeId = card.getAttribute('data-node-id');
            if (!nodeId) return;
            if (typeof window.openInventoryNode === 'function') {
                await window.openInventoryNode(nodeId);
            } else {
                state.selectedNodeId = nodeId;
                renderInventoryItems();
            }
            if (typeof window.renderSidebarTree === 'function') {
                await window.renderSidebarTree();
            }
        });
    });

    content.querySelectorAll('.inventory-item-card').forEach(card => {
        card.addEventListener('click', () => {
            const itemId = card.getAttribute('data-item-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId));
            if (!item) return;
            openInventorySharedModal(item);
        });
    });

    // ---- TABLE view row handlers ----
    content.querySelectorAll('.frozen-table-shell').forEach((shell) => bindFrozenTableShell(shell));

    content.querySelectorAll('tr.inventory-table-row').forEach(tr => {
        tr.addEventListener('click', () => {
            const itemId = tr.getAttribute('data-item-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId));
            if (!item) return;
            openInventorySharedModal(item);
        });
    });
    content.querySelectorAll('.inv-row-edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId));
            if (!item) return;
            openInventorySharedModal(item);
        });
    });
    content.querySelectorAll('.inv-row-consume').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId));
            if (!item) return;
            openConsumeMovementModal(item);
        });
    });
    content.querySelectorAll('.inv-row-details').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const href = `/asset/${encodeURIComponent(itemId)}`;
            window.open(href, '_blank', 'noopener,noreferrer');
        });
    });
    content.querySelectorAll('.inv-row-qty-history').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            if (typeof window.showInventoryQuantityHistoryModal === 'function') {
                window.showInventoryQuantityHistoryModal(itemId);
            } else {
                import('./quantity-history-modal.js?v=7.04').then(() => {
                    if (typeof window.showInventoryQuantityHistoryModal === 'function') window.showInventoryQuantityHistoryModal(itemId);
                }).catch(err => console.error('[QTY-HISTORY-ROW] import err', err));
            }
        });
    });
    content.querySelectorAll('.inv-row-qty-usage').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId))
                || state.consumedItems.find(entry => String(entry.ID || entry.id) === String(itemId));
            const open = () => window.showQuantityUsageModal('INVENTORY', itemId, item);
            if (typeof window.showQuantityUsageModal === 'function') open();
            else {
                import('./quantity-usage-modal.js?v=7.112').then(() => open())
                    .catch(err => console.error('[INV-QTY-USAGE] import err', err));
            }
        });
    });
    if (typeof window.bindSerialsBrowseButtons === 'function') {
        window.bindSerialsBrowseButtons(content);
    } else {
        import('./serialIdentityUi.js?v=7.112').then((m) => {
            if (m.bindSerialsBrowseButtons) m.bindSerialsBrowseButtons(content);
        }).catch(() => {});
    }
    content.querySelectorAll('.inv-row-print-qr').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const item = state.items.find(entry => String(entry.ID || entry.id) === String(itemId));
            if (!item) return;
            if (typeof window.openInventoryPrintPreview === 'function') {
                window.openInventoryPrintPreview([item]);
            } else if (typeof window.openPrintPreview === 'function') {
                    window.openPrintPreview([item]);
                } else {
                    alert('Print preview not available.');
                }
            });
    });

    content.querySelectorAll('.inventory-page-btn').forEach(button => {
        button.addEventListener('click', (event) => {
            event.preventDefault();
            const key = button.getAttribute('data-pagination-key');
            const page = Number(button.getAttribute('data-page') || 1);
            if (!key || Number.isNaN(page) || page < 1) return;
            setPageForKey(key, page);
            renderInventoryItems();
        });
    });
}

async function renderCatalogView(forceReload = false) {
    const title = getEl('inventoryPanelTitle');
    const subtitle = getEl('inventoryPanelSubtitle');
    const stats = getEl('inventoryStats');
    const content = getEl('inventoryContent');
    if (!title || !subtitle || !stats || !content) return;

    setWorkspaceChrome('catalog');
    title.textContent = 'Zoho Reference Catalog';
    subtitle.textContent = 'Catalog products open in a read-only view and can be converted into inventory.';

    if (!state.catalog.length || forceReload) {
        const data = await fetchJson('/api/zoho/catalog');
        state.catalog = data.catalog || [];
    }

    stats.innerHTML = `
        <span style="background: #fffbeb; color: #b76a00; padding: 4px 10px; border-radius: 999px; font-weight: 600;">${state.catalog.length} Catalog Products</span>
    `;

    const catalogPageMeta = paginateRows(state.catalog || [], 'catalog');

    content.innerHTML = `
        <div class="asset-grid" style="height: auto; width: 100%;">
            ${(catalogPageMeta.pageItems || []).map(item => `
                <div class="asset-card catalog-item" data-zoho-product-id="${escapeHtml(item.zoho_product_id || '')}" style="cursor: pointer; border-top: 3px solid #f59e0b; min-height: 140px; display: flex; flex-direction: column; justify-content: flex-start;">
                    <div class="asset-card-icon" style="font-size: 28px; background: #fffbeb; color: #b76a00;">🏷️</div>
                    <div class="asset-card-header" style="margin-top: 12px; min-width: 0;">
                        <span class="asset-card-title" style="white-space: normal; overflow-wrap: anywhere; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;" title="${escapeHtml(item.product_name || '')}">
                            ${escapeHtml(item.product_name || '')}
                        </span>
                    </div>
                </div>
            `).join('')}
        </div>
        ${renderPaginationControls(catalogPageMeta, 'catalog items')}
    `;

    content.querySelectorAll('.catalog-item').forEach(card => {
        card.addEventListener('click', () => {
            const zohoProductId = String(card.getAttribute('data-zoho-product-id') || '').trim();
            const item = (state.catalog || []).find(p => String(p.zoho_product_id || '') === zohoProductId);
            if (!item) return;
            openCatalogProductModal(item);
        });
    });

    content.querySelectorAll('.inventory-page-btn').forEach(button => {
        button.addEventListener('click', async (event) => {
            event.preventDefault();
            const key = button.getAttribute('data-pagination-key');
            const page = Number(button.getAttribute('data-page') || 1);
            if (!key || Number.isNaN(page) || page < 1) return;
            setPageForKey(key, page);
            await renderCatalogView(false);
        });
    });
}

function ensureCatalogProductModal() {
    if (getEl('catalogProductModal')) return;

    const modal = document.createElement('div');
    modal.id = 'catalogProductModal';
    modal.className = 'modal';
    modal.style.display = 'none';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 720px;">
            <span class="close-modal" id="closeCatalogProductModal">&times;</span>
            <div id="catalogProductModalBody"></div>
        </div>
    `;
    document.body.appendChild(modal);

    const closeBtn = getEl('closeCatalogProductModal');
    if (closeBtn) {
        closeBtn.onclick = () => {
            modal.style.display = 'none';
        };
    }
    modal.addEventListener('click', (event) => {
        if (event.target === modal) modal.style.display = 'none';
    });
}

function openCatalogProductModal(item) {
    ensureCatalogProductModal();
    const modal = getEl('catalogProductModal');
    const body = getEl('catalogProductModalBody');
    if (!modal || !body) return;

    const zohoId = String(item?.zoho_product_id || '');
    const sku = String(item?.sku || '');
    const productName = String(item?.product_name || '');
    const make = String(item?.make || '');
    const model = String(item?.model || '');
    const hsn = String(item?.hsn_code || '');
    const description = String(item?.description || '');
    const unitPrice = Number(item?.unit_price || 0);

    body.innerHTML = `
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px;">
            <div style="min-width: 0;">
                <div style="font-weight: 900; font-size: 18px; color: #111827; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(productName)}
                </div>
                <div style="margin-top: 4px; font-size: 12px; color: #6b7280; font-family: monospace;">
                    SKU: ${escapeHtml(sku || 'N/A')} • Zoho Record ID: ${escapeHtml(zohoId || 'N/A')}
                </div>
            </div>
            <div style="font-weight: 900; color: #059669; font-size: 18px; white-space: nowrap;">
                ₹${Number(unitPrice || 0).toLocaleString()}
            </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
            <div class="form-group">
                <label>Make</label>
                <input type="text" value="${escapeHtml(make)}" disabled>
            </div>
            <div class="form-group">
                <label>Model</label>
                <input type="text" value="${escapeHtml(model)}" disabled>
            </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
            <div class="form-group">
                <label>HSN Code</label>
                <input type="text" value="${escapeHtml(hsn)}" disabled>
            </div>
            <div class="form-group">
                <label>Unit Price</label>
                <input type="text" value="₹${Number(unitPrice || 0).toLocaleString()}" disabled>
            </div>
        </div>

        <div class="form-group">
            <label>Description</label>
            <textarea rows="4" disabled style="resize: vertical;">${escapeHtml(description)}</textarea>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px;">
            <button class="action-button grey" id="btnCloseCatalogProduct">Close</button>
            <button class="action-button" id="btnViewCatalogInZoho" style="background: #f3f4f6; color: #4b5563;">View in Zoho</button>
            <button class="action-button blue" id="btnCreateProductFromCatalog">Create Product</button>
        </div>
    `;

    getEl('btnCloseCatalogProduct')?.addEventListener('click', (e) => {
        e.preventDefault();
        modal.style.display = 'none';
    });

    getEl('btnViewCatalogInZoho')?.addEventListener('click', (e) => {
        e.preventDefault();
        if (!zohoId) return;
        const url = (typeof buildZohoProductUiUrl === 'function')
            ? buildZohoProductUiUrl(zohoId)
            : `https://crm.zoho.in/crm/org60021949576/tab/Products/${zohoId}`;
        if (url) window.open(url, '_blank');
    });

    getEl('btnCreateProductFromCatalog')?.addEventListener('click', async (e) => {
        e.preventDefault();
        if (!zohoId) {
            showToast('This catalog row has no Zoho Product ID.', 'error');
            return;
        }
        try {
            const token = localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;
            const created = await fetchJson('/api/products/from-catalog', {
                method: 'POST',
                headers,
                body: JSON.stringify({ zoho_product_id: zohoId })
            });
            const productId = created.product?.id || created.id || '';
            showToast(productId
                ? `Product ${productId} created. Publish from the Product workspace.`
                : 'Product created. Publish from the Product workspace.', 'success');
            modal.style.display = 'none';
        } catch (err) {
            showToast(err.message || 'Could not create Product from catalog.', 'error');
        }
    });

    modal.style.display = 'flex';
}

function openInventoryFromCatalog(catalogItem) {
    showToast('Catalog cannot create Inventory. Create a Product from catalog, then use Receipt Notes (procurement) or Physical Intake (existing / non-procurement stock).', 'info');
    return;
    openInventorySharedModal(null);

    const form = getEl('addAssetItemForm');
    const modal = getEl('addAssetItemModal');
    const title = getEl('addItemModalTitle');
    const submitBtn = form?.querySelector('button[type="submit"]');
    if (form) {
        form.dataset.entity = 'inventory';
        form.dataset.catalogZohoProductId = String(catalogItem?.zoho_product_id || '');
        form.dataset.catalogUuid = catalogItem?.zoho_product_id ? `ZCAT-${String(catalogItem.zoho_product_id)}` : '';
    }

    const setVal = (id, value) => {
        const el = getEl(id);
        if (el) el.value = value ?? '';
    };
    const setChecked = (id, checked) => {
        const el = getEl(id);
        if (el) el.checked = !!checked;
    };

    setVal('itemName', catalogItem?.product_name || '');
    setVal('itemDescription', '');
    setVal('itemMake', catalogItem?.make || '');
    setVal('itemModel', catalogItem?.model || '');
    setVal('itemHsnCode', catalogItem?.hsn_code || '');
    setVal('itemValue', Number(catalogItem?.unit_price || 0));

    setVal('itemQtyTotal', '1');
    if (typeof window.aeApplyQtyOverrideGuard === 'function') window.aeApplyQtyOverrideGuard({ isSplitChild: false });
    setVal('itemQtyUnit', 'Nos');
    setVal('itemQtyPrecision', '0');
    setChecked('itemIsQtyTracked', false);

    const folderSelect = getEl('itemFolder');
    const kindSelect = getEl('itemKind');
    if (folderSelect && kindSelect) {
        const inboxFolder = (state.folders || []).find(f => String(f.ID || f.id) === 'IF-INBOX');
        const miscKind = (state.kinds || []).find(k => String(k.ID || k.id) === 'IK-MISC');

        if (inboxFolder) {
            folderSelect.value = String(inboxFolder.ID || inboxFolder.id);
            folderSelect.dispatchEvent(new Event('change'));
        }
        if (miscKind) {
            kindSelect.value = String(miscKind.ID || miscKind.id);
        }
    }

    if (form) form.dataset.entity = 'inventory';
    if (title) title.textContent = 'Add Inventory Item from Zoho Catalog';
    if (submitBtn) submitBtn.textContent = 'Add Inventory Item';
}

function openCrudModal(type, existingItem = null) {
    ensureModalShell();
    const modal = getEl('inventoryCrudModal');
    const body = getEl('inventoryCrudModalBody');
    if (!modal || !body) return;

    const folderList = state.folders.map(folder => ({
        id: String(folder.ID || folder.id || ''),
        name: String(folder.Name || folder.name || '')
    })).filter(f => f.id && f.name);

    const kindList = state.kinds.map(kind => ({
        id: String(kind.ID || kind.id || ''),
        name: String(kind.Name || kind.name || ''),
        folderid: String(kind.FolderId || kind.folderid || '')
    })).filter(k => k.id && k.name);

    const getContextDefaults = () => {
        const nodeId = window.currentInventorySidebar?.type === 'node' ? window.currentInventorySidebar.id : state.selectedNodeId;
        if (!nodeId) return { folderId: '', kindId: '' };

        const folderMatch = folderList.find(f => f.id === String(nodeId));
        if (folderMatch) return { folderId: folderMatch.id, kindId: '' };

        const kindMatch = kindList.find(k => k.id === String(nodeId));
        if (kindMatch) return { folderId: kindMatch.folderid, kindId: kindMatch.id };

        return { folderId: '', kindId: '' };
    };

    const buildFolderOptions = (selectedId = '') => {
        const placeholder = `<option value="">-- Select Folder --</option>`;
        return placeholder + folderList.map(folder => {
            const selected = String(selectedId) === folder.id ? ' selected' : '';
            return `<option value="${folder.id}"${selected}>${escapeHtml(folder.name)}</option>`;
        }).join('');
    };

    const buildKindOptions = (selectedFolderId = '', selectedKindId = '') => {
        const placeholder = `<option value="">-- Select Category --</option>`;
        const filtered = selectedFolderId
            ? kindList.filter(k => k.folderid === String(selectedFolderId))
            : [];

        return placeholder + filtered.map(kind => {
            const selected = String(selectedKindId) === kind.id ? ' selected' : '';
            return `<option value="${kind.id}"${selected}>${escapeHtml(kind.name)}</option>`;
        }).join('');
    };

    if (type === 'folder') {
        const folderOptions = ['<option value="">None</option>']
            .concat(folderList.map(folder => `<option value="${folder.id}">${escapeHtml(folder.name)}</option>`))
            .join('');

        body.innerHTML = `
            <h3>Add Inventory Folder</h3>
            <form id="inventoryCrudForm">
                <div class="form-group">
                    <label for="inventoryFolderName">Folder Name</label>
                    <input type="text" id="inventoryFolderName" required>
                </div>
                <div class="form-group">
                    <label for="inventoryFolderParent">Parent Folder</label>
                    <select id="inventoryFolderParent">${folderOptions}</select>
                </div>
                <div class="form-group">
                    <label for="inventoryFolderIcon">Icon</label>
                    <input type="text" id="inventoryFolderIcon" value="📦">
                </div>
                <button type="submit" class="action-button blue" style="width: 100%;">Save Folder</button>
            </form>
        `;
    } else if (type === 'kind') {
        const folderOptions = buildFolderOptions('');
        const kindOptions = ['<option value="">None</option>']
            .concat(kindList.map(kind => `<option value="${kind.id}">${escapeHtml(kind.name)}</option>`))
            .join('');

        body.innerHTML = `
            <h3>Add Inventory Category</h3>
            <form id="inventoryCrudForm">
                <div class="form-group">
                    <label for="inventoryKindName">Category Name</label>
                    <input type="text" id="inventoryKindName" required>
                </div>
                <div class="form-group">
                    <label for="inventoryKindFolder">Folder</label>
                    <select id="inventoryKindFolder" required>${folderOptions}</select>
                </div>
                <div class="form-group">
                    <label for="inventoryKindParent">Parent Category</label>
                    <select id="inventoryKindParent">${kindOptions}</select>
                </div>
                <div class="form-group">
                    <label for="inventoryKindIcon">Icon</label>
                    <input type="text" id="inventoryKindIcon" value="📦">
                </div>
                <button type="submit" class="action-button blue" style="width: 100%;">Save Category</button>
            </form>
        `;

        const forcedParentKindId = String(window.contextMenuTargetInventoryParentKindId || '');
        const forcedFolderIdDirect = String(window.contextMenuTargetInventoryFolderId || '');
        const forcedParent = forcedParentKindId ? kindList.find(k => k.id === forcedParentKindId) : null;
        const forcedFolderId = forcedFolderIdDirect || (forcedParent ? forcedParent.folderid : '');

        const folderSelect = getEl('inventoryKindFolder');
        const parentSelect = getEl('inventoryKindParent');
        if (folderSelect && forcedFolderId) folderSelect.value = forcedFolderId;
        if (parentSelect && forcedParentKindId) parentSelect.value = forcedParentKindId;
        window.contextMenuTargetInventoryFolderId = null;
        window.contextMenuTargetInventoryParentKindId = null;
    } else {
        const defaults = existingItem
            ? {
                folderId: String(existingItem.FolderId || existingItem.folderid || ''),
                kindId: String(existingItem.KindId || existingItem.kindid || '')
            }
            : getContextDefaults();
        const folderOptions = buildFolderOptions(defaults.folderId);
        const kindOptions = buildKindOptions(defaults.folderId, defaults.kindId);
        const itemId = existingItem ? escapeHtml(existingItem.ID || existingItem.id || '') : '';
        const itemNameValue = escapeHtml(existingItem?.ItemName || existingItem?.itemname || '');
        const itemDescriptionValue = escapeHtml(existingItem?.ItemDescription || existingItem?.itemdescription || '');
        const itemMakeValue = escapeHtml(existingItem?.Make || existingItem?.make || '');
        const itemModelValue = escapeHtml(existingItem?.Model || existingItem?.model || '');
        const itemLocationValue = escapeHtml(existingItem?.CurrentLocation || existingItem?.currentlocation || 'Mumbai');
        const itemStatusValue = String(existingItem?.Status || existingItem?.status || 'In Store');
        const itemTotalValue = Number(existingItem?.QuantityTotal || existingItem?.quantity_total || 1);
        const itemAvailableValue = Number(existingItem?.QuantityAvailable || existingItem?.quantity_available || 1);
        const itemTrackedValue = Number(existingItem?.IsQuantityTracked ?? existingItem?.is_quantity_tracked ?? 1);
        const itemSetValue = Number(existingItem?.IsSet ?? existingItem?.is_set ?? 0);

        body.innerHTML = `
            <h3>${existingItem ? 'Edit Inventory Item' : 'Add Inventory Item'}</h3>
            <form id="inventoryCrudForm">
                ${existingItem ? `
                    <div class="form-group">
                        <label for="inventoryItemId">Inventory ID</label>
                        <input type="text" id="inventoryItemId" value="${itemId}" readonly style="background: #f8fafc; color: #64748b; font-family: monospace;">
                    </div>
                    <div id="inventoryProvenanceSection"></div>
                ` : ''}
                <div class="form-group">
                    <label for="inventoryItemName">Item Name</label>
                    <input type="text" id="inventoryItemName" value="${itemNameValue}" required>
                </div>
                <div class="form-group">
                    <label for="inventoryItemDescription">Description</label>
                    <input type="text" id="inventoryItemDescription" value="${itemDescriptionValue}">
                </div>
                <div class="form-group">
                    <label for="inventoryItemPath">Folder Path</label>
                    <input type="text" id="inventoryItemPath" list="inventoryItemPathList" required value="${escapeHtml([
                        folderList.find((folder) => folder.id === String(defaults.folderId))?.name,
                        kindList.find((kind) => kind.id === String(defaults.kindId))?.name
                    ].filter(Boolean).join(' / ') || String(existingItem?.folder_path || existingItem?.folderPath || ''))}" placeholder="Stores / Cables">
                    <datalist id="inventoryItemPathList">${kindList.map((kind) => {
                        const folder = folderList.find((item) => item.id === kind.folderid);
                        return folder ? `<option value="${escapeHtml(`${folder.name} / ${kind.name}`)}"></option>` : '';
                    }).join('')}</datalist>
                    <input type="hidden" id="inventoryItemFolder" value="${escapeHtml(defaults.folderId)}">
                    <input type="hidden" id="inventoryItemKind" value="${escapeHtml(defaults.kindId)}">
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div class="form-group">
                        <label for="inventoryItemMake">Make</label>
                        <input type="text" id="inventoryItemMake" value="${itemMakeValue}">
                    </div>
                    <div class="form-group">
                        <label for="inventoryItemModel">Model</label>
                        <input type="text" id="inventoryItemModel" value="${itemModelValue}">
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div class="form-group">
                        <label for="inventoryItemLocation">Current Location</label>
                        <input type="text" id="inventoryItemLocation" value="${itemLocationValue}">
                    </div>
                    <div class="form-group">
                        <label for="inventoryItemStatus">Status</label>
                        <select id="inventoryItemStatus">
                            <option value="In Store" ${itemStatusValue === 'In Store' ? 'selected' : ''}>In Store</option>
                            <option value="In Use" ${itemStatusValue === 'In Use' ? 'selected' : ''}>In Use</option>
                            <option value="In Project" ${itemStatusValue === 'In Project' ? 'selected' : ''}>In Project</option>
                        </select>
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
                    <div class="form-group">
                        <label for="inventoryItemTotal">Total</label>
                        <input type="number" id="inventoryItemTotal" min="0" step="1" value="${itemTotalValue}">
                    </div>
                    <div class="form-group">
                        <label for="inventoryItemAvailable">Available</label>
                        <input type="number" id="inventoryItemAvailable" min="0" step="1" value="${itemAvailableValue}">
                    </div>
                    <div class="form-group">
                        <label>Reserved</label>
                        <input type="text" value="${Number(existingItem?.quantity_reserved ?? existingItem?.QuantityReserved ?? 0)}" disabled>
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div class="form-group">
                        <label for="inventoryItemTracked">Quantity Tracked</label>
                        <select id="inventoryItemTracked">
                            <option value="1" ${itemTrackedValue === 1 ? 'selected' : ''}>Yes</option>
                            <option value="0" ${itemTrackedValue === 0 ? 'selected' : ''}>No</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="inventoryItemSet">Inventory Set</label>
                        <select id="inventoryItemSet">
                            <option value="0" ${itemSetValue === 0 ? 'selected' : ''}>No</option>
                            <option value="1" ${itemSetValue === 1 ? 'selected' : ''}>Yes</option>
                        </select>
                    </div>
                </div>
                ${existingItem ? `
                <div id="invBreakLineageSection" style="display:none; border:1px solid #c7d2fe; background:#eef2ff; padding:12px; border-radius:8px;">
                    <h4 style="margin:0 0 8px 0; color:#3730a3;">Break Quantity / Make Individual</h4>
                    <p id="invBreakLineageSummary" style="margin:0 0 10px 0; font-size:12px; color:#4338ca;"></p>
                    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:end;">
                        <div>
                            <label for="invBreakAmountInput" style="font-size:11px;">Break quantity</label>
                            <input type="number" id="invBreakAmountInput" min="0" step="any" style="width:110px; padding:6px;">
                        </div>
                        <button type="button" id="invBtnBreakQuantity" class="btn-action" style="background:#4f46e5; color:white; border:none; padding:8px 12px; border-radius:4px; font-weight:700; cursor:pointer;">Break Quantity</button>
                        <button type="button" id="invBtnMakeIndividual" class="btn-action" style="background:#0f766e; color:white; border:none; padding:8px 12px; border-radius:4px; font-weight:700; cursor:pointer;">Make Individual</button>
                    </div>
                    <div id="invBreakChildrenList" style="margin-top:10px; display:flex; flex-direction:column; gap:6px;"></div>
                </div>
                <div id="invReserveSection" style="display:none; border:1px solid #e0e7ff; background:#f8fafc; padding:12px; border-radius:8px; margin-top:12px;"></div>
                <div id="invConvertSection" style="display:none; border:1px solid #99f6e4; background:#f0fdfa; padding:12px; border-radius:8px; margin-top:12px;"></div>` : ''}
                <button type="submit" class="action-button blue" style="width: 100%;">${existingItem ? 'Save Inventory Item' : 'Add Inventory Item'}</button>
            </form>
        `;
    }

    const form = getEl('inventoryCrudForm');
    if (form) {
        const pathInput = getEl('inventoryItemPath');
        if (type === 'item' && pathInput) {
            const applyInventoryPath = () => {
                const parts = String(pathInput.value || '').split(/[/|>]+/).map((part) => part.trim()).filter(Boolean);
                const folder = folderList.find((item) => item.name.toLowerCase() === String(parts[0] || '').toLowerCase());
                const kind = folder
                    ? kindList.find((item) => item.folderid === folder.id && item.name.toLowerCase() === String(parts[1] || '').toLowerCase())
                    : null;
                const folderHidden = getEl('inventoryItemFolder');
                const kindHidden = getEl('inventoryItemKind');
                if (folderHidden) folderHidden.value = folder ? folder.id : '';
                if (kindHidden) kindHidden.value = kind ? kind.id : '';
            };
            pathInput.addEventListener('input', applyInventoryPath);
            pathInput.addEventListener('change', applyInventoryPath);
            applyInventoryPath();
        }

        if (type === 'item' && existingItem && typeof window.setupBreakLineageUI === 'function') {
            window.setupBreakLineageUI({
                holdingType: 'INVENTORY',
                record: existingItem,
                sectionId: 'invBreakLineageSection',
                summaryId: 'invBreakLineageSummary',
                amountId: 'invBreakAmountInput',
                breakBtnId: 'invBtnBreakQuantity',
                makeBtnId: 'invBtnMakeIndividual',
                listId: 'invBreakChildrenList'
            }).catch((err) => console.error('Inventory break UI error:', err));
        }
        if (type === 'item' && existingItem) {
            setupInventoryConversionUI({ record: existingItem, sectionId: 'invConvertSection' })
                .catch((err) => console.error('Inventory conversion UI error:', err));
            if (typeof window.setupReserveUI === 'function') {
                window.setupReserveUI({
                    resourceType: 'INVENTORY',
                    resourceId: existingItem.id || existingItem.ID,
                    productId: existingItem.product_id || existingItem.productId,
                    productName: existingItem.itemname || existingItem.ItemName,
                    available: existingItem.quantity_available ?? existingItem.QuantityAvailable,
                    wholeRecord: false,
                    hostId: 'invReserveSection'
                });
            }
            const intakeId = existingItem.physical_intake_id || existingItem.physicalIntakeId;
            const provHost = getEl('inventoryProvenanceSection');
            if (intakeId && provHost && typeof window.loadPhysicalIntakeProvenance === 'function') {
                window.loadPhysicalIntakeProvenance(intakeId).then((intake) => {
                    if (!intake || typeof window.renderPhysicalIntakeProvenanceHtml !== 'function') return;
                    provHost.innerHTML = window.renderPhysicalIntakeProvenanceHtml(intake, { compact: true });
                    if (typeof window.bindPhysicalIntakePoLink === 'function') {
                        window.bindPhysicalIntakePoLink(provHost, intake);
                    }
                }).catch(() => {});
            }
        }

        form.onsubmit = async (event) => {
            event.preventDefault();
            let createdId = null;
            let createdType = type;
            try {
                if (type === 'folder') {
                    const res = await fetchJson('/api/inventory/folders', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            Name: getEl('inventoryFolderName')?.value,
                            ParentID: getEl('inventoryFolderParent')?.value || null,
                            Icon: getEl('inventoryFolderIcon')?.value || '📦'
                        })
                    });
                    createdId = String(res.ID || res.id || res.folder?.ID || res.folder?.id || '');
                } else if (type === 'kind') {
                    const folderValue = getEl('inventoryKindFolder')?.value || '';
                    if (!folderValue) {
                        showToast('Folder is required.', 'error');
                        return;
                    }
                    const res = await fetchJson('/api/inventory/kinds', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            Name: getEl('inventoryKindName')?.value,
                            FolderID: folderValue,
                            ParentID: getEl('inventoryKindParent')?.value || null,
                            Icon: getEl('inventoryKindIcon')?.value || '📦'
                        })
                    });
                    createdId = String(res.ID || res.id || res.kind?.ID || res.kind?.id || '');
                } else {
                    const folderValue = getEl('inventoryItemFolder')?.value || '';
                    const kindValue = getEl('inventoryItemKind')?.value || '';
                    const folderPath = String(getEl('inventoryItemPath')?.value || '').trim();
                    if (!folderValue || !kindValue) {
                        showToast('Folder Path must be an existing folder and category. Example: Stores / Cables', 'error');
                        return;
                    }
                    if (!existingItem) {
                        showToast('Procurement stock is created through Receipt Notes. Existing / non-procurement stock is registered with Physical Intake.', 'info');
                        return;
                    }
                    const itemUrl = `/api/inventory/items/${encodeURIComponent(existingItem.ID || existingItem.id)}`;
                    const itemResponse = await window.aeFetchWithOverride(itemUrl, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' }
                    }, {
                            ItemName: getEl('inventoryItemName')?.value,
                            ItemDescription: getEl('inventoryItemDescription')?.value || '',
                            FolderID: folderValue,
                            KindID: kindValue,
                            FolderPath: folderPath,
                            Make: getEl('inventoryItemMake')?.value || '',
                            Model: getEl('inventoryItemModel')?.value || '',
                            CurrentLocation: getEl('inventoryItemLocation')?.value || 'Mumbai',
                            Status: getEl('inventoryItemStatus')?.value || 'In Store',
                            QuantityTotal: Number(getEl('inventoryItemTotal')?.value || 0),
                            QuantityAvailable: Number(getEl('inventoryItemAvailable')?.value || 0),
                            IsQuantityTracked: Number(getEl('inventoryItemTracked')?.value || 0),
                            IsSet: Number(getEl('inventoryItemSet')?.value || 0),
                            IsBatch: Number(existingItem?.IsBatch ?? existingItem?.is_batch ?? 0),
                            Remarks: getEl('inventoryItemRemarks')?.value || getEl('itemRemarks')?.value || ''
                    });
                    if (!itemResponse) return;
                    if (!itemResponse.ok) throw new Error(await window.aeReadResponseError(itemResponse));
                    createdId = String(existingItem.ID || existingItem.id);
                }

                modal.style.display = 'none';
                showToast(existingItem ? 'Inventory item updated' : `Inventory ${type} saved`, 'success');
                await loadInventoryWorkspace();
                // Auto-drill into the newly created folder/kind (matches Assets module drill-in behavior)
                if (!existingItem && (createdType === 'folder' || createdType === 'kind') && createdId) {
                    state.selectedNodeId = createdId;
                    state.viewMode = null; // reset so auto mode kicks in (leaf kinds → table)
                    renderInventoryTree();
                    renderInventoryItems();
                } else if (createdType === 'item' && createdId) {
                    // Flash items view after item save (already onscreen, just re-render for fresh data)
                    renderInventoryItems();
                }
            } catch (error) {
                showToast(error.message, 'error');
            }
        };
    }

    modal.style.display = 'flex';
}

function authHeaders(extra = {}) {
    const token = localStorage.getItem('token');
    const headers = { ...extra };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}

async function loadConsumedWorkspace() {
    const params = new URLSearchParams();
    if (state.consumedFilters.q) params.set('q', state.consumedFilters.q);
    if (state.consumedFilters.location) params.set('location', state.consumedFilters.location);
    const qs = params.toString() ? `?${params}` : '';
    const [consumedData, movementsData] = await Promise.all([
        fetchJson(`/api/inventory/consumed${qs}`, { headers: authHeaders() }),
        fetchJson('/api/inventory/movements?type=CONSUME&limit=100', { headers: authHeaders() })
    ]);
    state.consumedItems = consumedData.items || [];
    state.movementHistory = movementsData.movements || [];
}

function downloadConsumedReport() {
    const rows = state.consumedItems || [];
    const header = ['ID', 'Item Name', 'Status', 'Location', 'Total Quantity', 'Available Quantity', 'Make', 'Model', 'Last Updated'];
    const lines = [header.join(',')];
    rows.forEach((item) => {
        const cols = [
            item.ID || item.id || '',
            item.ItemName || item.itemname || '',
            item.Status || item.status || 'Consumed',
            item.CurrentLocation || item.currentlocation || '',
            item.QuantityTotal ?? item.quantity_total ?? 0,
            item.QuantityAvailable ?? item.quantity_available ?? 0,
            item.Make || item.make || '',
            item.Model || item.model || '',
            item.LastUpdated || item.lastupdated || ''
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        lines.push(cols.join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consumed-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function openConsumeMovementModal(item) {
    const itemId = String(item.ID || item.id || '');
    const name = item.ItemName || item.itemname || itemId;
    const available = Number(item.QuantityAvailable ?? item.quantity_available ?? 0);
    const unit = item.QuantityUnit || item.quantity_unit || 'Nos';

    let modal = getEl('inventoryConsumeModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'inventoryConsumeModal';
        modal.className = 'modal';
        modal.style.cssText = 'display:none; position:fixed; inset:0; background:rgba(15,23,42,0.45); z-index:10050; align-items:center; justify-content:center;';
        modal.innerHTML = `
            <div style="background:#fff; border-radius:10px; width:min(440px,92vw); padding:20px; box-shadow:0 20px 50px rgba(0,0,0,0.2);">
                <h3 style="margin:0 0 8px 0;">Consume Inventory</h3>
                <p id="inventoryConsumeSubtitle" style="margin:0 0 14px 0; color:#64748b; font-size:13px;"></p>
                <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px;">Amount</label>
                <input id="inventoryConsumeAmount" type="number" min="0" step="any" class="form-input" style="width:100%; margin-bottom:12px;" />
                <p style="margin:0 0 12px 0; font-size:12px; color:#475569; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:8px 10px;">Consumed stock leaves the tally permanently. Use a Delivery Challan if it is going to a customer or site. The reason is recorded in quantity history.</p>
                <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px;">Reason</label>
                <input id="inventoryConsumeReason" type="text" maxlength="1000" class="form-input" style="width:100%; margin-bottom:12px;" placeholder="Required — e.g. used for studio rigging" />
                <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px;">Notes</label>
                <textarea id="inventoryConsumeNote" class="form-input" rows="3" style="width:100%; margin-bottom:16px;" placeholder="Optional note"></textarea>
                <div style="display:flex; gap:8px; justify-content:flex-end;">
                    <button type="button" class="action-button grey" id="inventoryConsumeCancel">Cancel</button>
                    <button type="button" class="action-button" id="inventoryConsumeSubmit" style="background:#dc2626; color:#fff;">Consume</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        getEl('inventoryConsumeCancel').onclick = () => { modal.style.display = 'none'; };
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
    }

    getEl('inventoryConsumeSubtitle').textContent = `${name} · Available Quantity: ${available} ${unit}`;
    getEl('inventoryConsumeAmount').value = available > 0 ? String(available) : '1';
    getEl('inventoryConsumeNote').value = '';
    getEl('inventoryConsumeReason').value = '';
    modal.style.display = 'flex';

    getEl('inventoryConsumeSubmit').onclick = async () => {
        const amount = Number(getEl('inventoryConsumeAmount').value);
        const note = getEl('inventoryConsumeNote').value || null;
        const reason = getEl('inventoryConsumeReason').value.trim();
        if (reason.length < 5) {
            showToast('Enter a reason of at least 5 characters', 'warning');
            return;
        }
        try {
            await fetchJson('/api/inventory/movements', {
                method: 'POST',
                headers: authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ type: 'CONSUME', itemId, amount, note, reason })
            });
            modal.style.display = 'none';
            showToast('Quantity consumed', 'success');
            await loadInventoryWorkspace();
            if (state.consumedMode) {
                await loadConsumedWorkspace();
                renderConsumedInventoryView();
            }
        } catch (err) {
            showToast(err.message || 'Consume failed', 'error');
        }
    };
}

function renderConsumedInventoryView() {
    const title = getEl('inventoryPanelTitle');
    const subtitle = getEl('inventoryPanelSubtitle');
    const stats = getEl('inventoryStats');
    const content = getEl('inventoryContent');
    if (!title || !subtitle || !stats || !content) return;

    setWorkspaceChrome('consumed');
    const items = state.consumedItems || [];
    const movements = state.movementHistory || [];
    const totalQty = items.reduce((sum, item) => sum + Number(item.QuantityTotal || item.quantity_total || 0), 0);
    const availableQty = items.reduce((sum, item) => sum + Number(item.QuantityAvailable || item.quantity_available || 0), 0);

    title.textContent = 'Consumed Inventory';
    subtitle.textContent = 'Items with status Consumed — existing inventory status model (no separate entity).';

    stats.innerHTML = `
        <button type="button" class="action-button grey" id="btnConsumedReport" style="font-size:12px;">📊 Report</button>
        <span style="background:#fef2f2; color:#b91c1c; padding:4px 10px; border-radius:999px; font-weight:700; font-size:12px;">Consumed: ${items.length}</span>
        <span style="background:#eef6ff; color:#0f5ea8; padding:4px 10px; border-radius:999px; font-weight:700; font-size:12px;">Total Quantity: ${totalQty}</span>
        <span style="background:#f0fdf4; color:#166534; padding:4px 10px; border-radius:999px; font-weight:700; font-size:12px;">Available Quantity: ${availableQty}</span>
    `;

    const consumedPage = paginateRows(items, 'consumed', state.holdingPageSize);
    const historyRows = movements.slice(0, 25).map((m) => {
        const prevA = m.previous_quantity?.available ?? '—';
        const nextA = m.new_quantity?.available ?? '—';
        return `
            <tr>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(m.movement_label || m.movement_type)}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0; white-space:nowrap; font-size:12px;">${escapeHtml(m.timestamp || '—')}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0;">${escapeHtml(m.user || '—')}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0; font-family:monospace; font-size:11px;">${escapeHtml(m.entity_id || '—')}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0; text-align:right;">${escapeHtml(String(prevA))}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0; text-align:right;">${escapeHtml(String(nextA))}</td>
                <td style="padding:8px; border-bottom:1px solid #e2e8f0; color:#64748b; font-size:12px;">${escapeHtml(m.notes || '—')}</td>
            </tr>
        `;
    }).join('');

    content.innerHTML = `
        <div class="card-panel" style="margin-bottom:16px; display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
            <input type="search" id="consumedSearch" placeholder="Search consumed items..." value="${escapeHtml(state.consumedFilters.q || '')}"
                style="padding:8px 12px; border:1px solid #ddd; border-radius:4px; min-width:220px;" />
            <input type="text" id="consumedLocationFilter" placeholder="Filter by location..." value="${escapeHtml(state.consumedFilters.location || '')}"
                style="padding:8px 12px; border:1px solid #ddd; border-radius:4px; min-width:180px;" />
            <button type="button" class="action-button blue" id="btnConsumedApplyFilters">Filter</button>
            <button type="button" class="action-button grey" id="btnConsumedClearFilters">Clear</button>
        </div>
        ${items.length ? `<div class="frozen-table-section">${renderInventoryItemsTable(consumedPage.pageItems)}${renderPaginationControls(consumedPage, 'items')}</div>` : `
            <div class="card-panel" style="padding:30px; text-align:center; color:#667085;">
                No consumed inventory items found.
            </div>
        `}
        <div class="card-panel" style="margin-top:16px; padding:0; overflow-x:auto;">
            <div style="padding:12px 16px; border-bottom:1px solid #e2e8f0; font-weight:700;">Consume Movement History</div>
            <table style="width:100%; border-collapse:collapse; min-width:900px;">
                <thead>
                    <tr style="background:#f8fafc;">
                        <th style="text-align:left; padding:8px;">Movement Type</th>
                        <th style="text-align:left; padding:8px;">Timestamp</th>
                        <th style="text-align:left; padding:8px;">User</th>
                        <th style="text-align:left; padding:8px;">Entity</th>
                        <th style="text-align:right; padding:8px;">Previous Qty (Avail)</th>
                        <th style="text-align:right; padding:8px;">New Qty (Avail)</th>
                        <th style="text-align:left; padding:8px;">Notes</th>
                    </tr>
                </thead>
                <tbody>
                    ${historyRows || `<tr><td colspan="7" style="padding:16px; text-align:center; color:#94a3b8;">No CONSUME movements yet.</td></tr>`}
                </tbody>
            </table>
        </div>
    `;

    content.querySelectorAll('.frozen-table-shell').forEach((shell) => bindFrozenTableShell(shell));

    // Reuse table action wiring for consumed rows (lookup from consumedItems)
    content.querySelectorAll('.inv-row-edit, .inv-row-details, .inv-row-qty-history, .inv-row-qty-usage, .inv-row-print-qr, .inv-row-consume').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const itemId = btn.getAttribute('data-id');
            if (!itemId) return;
            const item = state.consumedItems.find((entry) => String(entry.ID || entry.id) === String(itemId))
                || state.items.find((entry) => String(entry.ID || entry.id) === String(itemId));
            if (btn.classList.contains('inv-row-edit') && item) openInventorySharedModal(item);
            if (btn.classList.contains('inv-row-details')) window.open(`/asset/${encodeURIComponent(itemId)}`, '_blank', 'noopener,noreferrer');
            if (btn.classList.contains('inv-row-qty-history') && typeof window.showInventoryQuantityHistoryModal === 'function') {
                window.showInventoryQuantityHistoryModal(itemId);
            }
            if (btn.classList.contains('inv-row-qty-usage')) {
                const open = () => window.showQuantityUsageModal('INVENTORY', itemId, item);
                if (typeof window.showQuantityUsageModal === 'function') open();
                else {
                    import('./quantity-usage-modal.js?v=7.96').then(() => open()).catch(() => {});
                }
            }
            if (btn.classList.contains('inv-row-print-qr')) {
                if (typeof window.openInventoryPrintPreview === 'function') {
                    window.openInventoryPrintPreview([item || { ID: itemId }]);
                } else if (typeof window.printAssetLabel === 'function') {
                    window.printAssetLabel(itemId);
                }
            }
        });
    });
    if (typeof window.bindSerialsBrowseButtons === 'function') {
        window.bindSerialsBrowseButtons(content);
    }
    content.querySelectorAll('.inventory-page-btn').forEach((button) => {
        button.addEventListener('click', (event) => {
            event.preventDefault();
            const key = button.getAttribute('data-pagination-key');
            const page = Number(button.getAttribute('data-page') || 1);
            if (!key || Number.isNaN(page) || page < 1) return;
            setPageForKey(key, page);
            renderConsumedInventoryView();
        });
    });
    getEl('btnConsumedReport')?.addEventListener('click', downloadConsumedReport);
    getEl('btnConsumedApplyFilters')?.addEventListener('click', async () => {
        state.consumedFilters.q = getEl('consumedSearch')?.value || '';
        state.consumedFilters.location = getEl('consumedLocationFilter')?.value || '';
        await loadConsumedWorkspace();
        renderConsumedInventoryView();
    });
    getEl('btnConsumedClearFilters')?.addEventListener('click', async () => {
        state.consumedFilters = { q: '', location: '' };
        await loadConsumedWorkspace();
        renderConsumedInventoryView();
    });
    const searchEl = getEl('consumedSearch');
    if (searchEl) {
        searchEl.addEventListener('keydown', async (e) => {
            if (e.key === 'Enter') {
                state.consumedFilters.q = searchEl.value || '';
                state.consumedFilters.location = getEl('consumedLocationFilter')?.value || '';
                await loadConsumedWorkspace();
                renderConsumedInventoryView();
            }
        });
    }
}

async function openConsumedInventoryView() {
    state.catalogMode = false;
    state.consumedMode = true;
    state.selectedNodeId = null;
    await loadConsumedWorkspace();
    renderConsumedInventoryView();
}

async function loadInventoryWorkspace() {
    if (!isInventoryPreviewEnabled()) return;

    const [foldersData, kindsData, itemsData] = await Promise.all([
        fetchJson('/api/inventory/folders'),
        fetchJson('/api/inventory/kinds'),
        fetchJson('/api/inventory/items')
    ]);

    state.folders = foldersData.folders || [];
    state.kinds = kindsData.kinds || [];
    state.items = itemsData.items || [];
    window.allInventoryFolders = state.folders;
    window.allInventoryKinds = state.kinds;
    window.allInventoryItems = state.items;

    if (typeof window.renderSidebarTree === 'function') {
        await window.renderSidebarTree();
    }
    if (state.consumedMode) {
        await loadConsumedWorkspace();
        setWorkspaceChrome('consumed');
        renderConsumedInventoryView();
        return;
    }
    setWorkspaceChrome('inventory');
    renderInventoryTree();
    await renderInventoryItems();
}

export function initInventoryView() {
    if (!isInventoryPreviewEnabled()) return;

    // Inventory nav always opens holdings, never the Zoho catalog workspace.
    state.catalogMode = false;
    state.consumedMode = false;
    if (window.currentInventorySidebar && window.currentInventorySidebar.type === 'catalog') {
        window.currentInventorySidebar = { type: 'root' };
    }

    const navInventory = getEl('nav-inventory');
    if (navInventory) navInventory.style.display = '';

    if (typeof window.syncGlobalSearchPlaceholder === 'function') {
        window.syncGlobalSearchPlaceholder();
    }

    const openPending = async () => {
        await loadInventoryWorkspace();
        const pending = window.__lifecyclePending && window.__lifecyclePending.view === 'inventory-view'
            ? window.__lifecyclePending
            : null;
        const hash = String(window.location.hash || '');
        const idFromHash = new URLSearchParams(hash.split('?')[1] || '').get('id');
        const id = (pending && pending.open) || idFromHash;
        if (pending) window.__lifecyclePending = null;
        if (!id) return;
        const item = (state.items || []).find((row) => String(row.id || row.ID) === String(id));
        if (item) openCrudModal('item', item);
    };

    if (state.initialized) {
        openPending().catch(err => showToast(err.message, 'error'));
        return;
    }

    state.initialized = true;
    ensureModalShell();

    getEl('btnInventoryReload')?.addEventListener('click', () => {
        loadInventoryWorkspace().catch(err => showToast(err.message, 'error'));
    });
    getEl('btnInventoryShowItems')?.addEventListener('click', () => {
        state.catalogMode = false;
        state.consumedMode = false;
        renderInventoryTree();
        renderInventoryItems();
    });
    getEl('btnInventoryConsumed')?.addEventListener('click', () => {
        openConsumedInventoryView().catch(err => showToast(err.message, 'error'));
    });
    getEl('btnAddInventoryFolder')?.addEventListener('click', () => openCrudModal('folder'));
    getEl('btnAddInventoryCategory')?.addEventListener('click', () => openCrudModal('kind'));
    getEl('btnAddInventoryItem')?.addEventListener('click', () => {
        if (typeof window.switchDashboardSubView === 'function') {
            window.switchDashboardSubView('physical-intakes-view');
        }
        const nav = document.getElementById('nav-physical-intakes');
        if (nav) nav.click();
        if (typeof window.startPhysicalIntake === 'function') {
            setTimeout(() => window.startPhysicalIntake(), 0);
        }
    });

    openPending().catch(err => showToast(err.message, 'error'));
}

window.loadInventoryWorkspace = loadInventoryWorkspace;
window.openInventoryItemModal = openInventorySharedModal;
window.renderInventoryItems = renderInventoryItems;
window.applyInventorySearch = function applyInventorySearch(query) {
    window.currentInventorySearchQuery = String(query || '').trim();
    if (state.catalogMode || state.consumedMode) {
        state.catalogMode = false;
        state.consumedMode = false;
        setWorkspaceChrome('inventory');
    }
    renderInventoryItems();
};
window.initInventoryView = initInventoryView;
window.openConsumedInventoryView = openConsumedInventoryView;
window.openInventoryRoot = async () => {
    if (!isInventoryPreviewEnabled()) return;
    if (!state.initialized) initInventoryView();
    state.catalogMode = false;
    state.consumedMode = false;
    state.selectedNodeId = null;
    resetPagination();
    window.currentInventorySidebar = { type: 'root' };
    await loadInventoryWorkspace();
};
window.openInventoryNode = async (nodeId) => {
    if (!isInventoryPreviewEnabled()) return;
    if (!state.initialized) initInventoryView();
    state.catalogMode = false;
    state.consumedMode = false;
    state.selectedNodeId = nodeId || null;
    resetPagination('items:');
    resetPagination('nodes:');
    window.currentInventorySidebar = { type: 'node', id: nodeId || null };
    await loadInventoryWorkspace();
};
window.refreshInventoryCatalog = async () => {
    if (!isInventoryPreviewEnabled()) return;
    state.catalogMode = true;
    state.consumedMode = false;
    resetPagination('catalog');
    window.currentInventorySidebar = { type: 'catalog' };
    await renderCatalogView(true);
};
window.openInventoryCatalog = async () => {
    if (!isInventoryPreviewEnabled()) return;
    if (!state.initialized) initInventoryView();
    state.selectedNodeId = null;
    state.catalogMode = true;
    state.consumedMode = false;
    resetPagination('catalog');
    window.currentInventorySidebar = { type: 'catalog' };
    await renderCatalogView();
};
