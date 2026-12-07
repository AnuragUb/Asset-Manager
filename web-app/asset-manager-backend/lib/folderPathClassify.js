/**
 * Parse a holding's folder_path into parent folder, type, category, sub-category, make.
 *
 * Example: Cineom Assets / Hardware / Accessories / Cable boots / Canare
 *   parent_folder = Cineom Assets (root folder)
 *   type          = Hardware (first nested folder)
 *   category      = Accessories (kind_role CATEGORY, or next path segment)
 *   sub_category  = Cable boots (nested CATEGORY)
 *   make          = Canare (kind_role MAKE)
 *
 * Login module (IT / Service / …) lives on folders/kinds.module, never on assets.category.
 */

const LOGIN_MODULES = new Set([
  'it',
  'service',
  'in-house',
  'rental',
  'inventory',
  'logistics',
  'operations'
]);

function splitFolderPath(text) {
  return String(text || '')
    .split(/[/|\\>]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function nameKey(value) {
  return String(value || '').trim().toLowerCase();
}

function isLoginModuleName(name) {
  return LOGIN_MODULES.has(nameKey(name));
}

function folderName(row) {
  return String(row?.name || row?.Name || '').trim();
}

function kindName(row) {
  return String(row?.name || row?.Name || '').trim();
}

function kindRoleOf(row) {
  return String(row?.kind_role || row?.kindRole || row?.KindRole || '').trim().toUpperCase();
}

function rowModule(row) {
  return String(row?.module || row?.Module || '').trim();
}

function buildClassifyIndex(folders, kinds) {
  const folderByName = new Map();
  (folders || []).forEach((folder) => {
    const name = folderName(folder);
    if (name) folderByName.set(nameKey(name), folder);
  });
  const kindByName = new Map();
  (kinds || []).forEach((kind) => {
    const name = kindName(kind);
    if (name) kindByName.set(nameKey(name), kind);
  });
  return { folderByName, kindByName };
}

function inferModule(segments, index) {
  if (!segments.length || !index) return '';
  const rootFolder = index.folderByName.get(nameKey(segments[0]));
  const fromFolder = rowModule(rootFolder);
  if (fromFolder) return fromFolder;
  for (const seg of segments) {
    const fromKind = rowModule(index.kindByName.get(nameKey(seg)));
    if (fromKind) return fromKind;
  }
  return '';
}

function classifyFolderPath(folderPath, folders, kinds, index) {
  const segments = splitFolderPath(folderPath);
  const idx = index || buildClassifyIndex(folders, kinds);

  const folderSegs = [];
  const kindSegs = [];
  let seenKind = false;
  for (const seg of segments) {
    const key = nameKey(seg);
    const folderHit = idx.folderByName.has(key);
    const kindHit = idx.kindByName.has(key);
    if (!seenKind && folderHit) {
      folderSegs.push(seg);
      continue;
    }
    if (kindHit) {
      seenKind = true;
      kindSegs.push({ name: seg, kind: idx.kindByName.get(key) });
      continue;
    }
    if (!seenKind) folderSegs.push(seg);
    else kindSegs.push({ name: seg, kind: null });
  }

  const parent_folder = folderSegs[0] || '';
  let type = folderSegs.length > 1 ? folderSegs[1] : '';

  const categoryKinds = kindSegs.filter((entry) => entry.kind && kindRoleOf(entry.kind) === 'CATEGORY');
  const cats = kindSegs.filter((entry) => !entry.kind || kindRoleOf(entry.kind) === 'CATEGORY' || kindRoleOf(entry.kind) === '');
  const makes = kindSegs.filter((entry) => entry.kind && kindRoleOf(entry.kind) === 'MAKE');

  let category = '';
  let sub_category = '';
  let make = '';
  if (categoryKinds.length) {
    category = categoryKinds[0].name;
    if (categoryKinds.length > 1) sub_category = categoryKinds[categoryKinds.length - 1].name;
  } else if (cats.length) {
    category = cats[0].name;
    if (cats.length > 2) sub_category = cats[1].name;
  }
  if (makes.length) {
    make = makes[makes.length - 1].name;
  } else if (kindSegs.length > 1 && category && kindSegs[kindSegs.length - 1].name !== category) {
    const last = kindSegs[kindSegs.length - 1];
    if (!last.kind || kindRoleOf(last.kind) !== 'CATEGORY') make = last.name;
  }

  // Path segments that were not found as kinds still sit on the folder list.
  // Example: Cineom Assets / IT & Computing Devices / Monitor / Konvision
  if (!category) {
    const rest = folderSegs.slice(2);
    if (rest.length) {
      category = rest[0];
      if (rest.length === 2) make = rest[1];
      if (rest.length > 2) {
        sub_category = rest[1];
        make = rest[rest.length - 1];
      }
    } else if (folderSegs.length === 2 && !idx.folderByName.has(nameKey(folderSegs[1]))) {
      category = folderSegs[1];
      type = '';
    }
  }

  return {
    folder_path: segments.join(' / '),
    parent_folder,
    type,
    category,
    sub_category,
    make,
    module: inferModule(segments, idx)
  };
}

function modulesMatch(left, right) {
  const a = nameKey(left);
  const b = nameKey(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if ((a === 'service' && b === 'in-house') || (a === 'in-house' && b === 'service')) return true;
  return false;
}

function assetMatchesModule(asset, loginModule, folders, kinds, index) {
  const want = String(loginModule || '').trim();
  if (!want || nameKey(want) === 'all') return true;
  const stamped = asset?.PathModule || asset?.path_module;
  if (stamped) return modulesMatch(stamped, want);
  const path = asset?.folder_path || asset?.FolderPath || asset?.folderPath || '';
  if (path) {
    const classified = classifyFolderPath(path, folders, kinds, index);
    if (classified.module) return modulesMatch(classified.module, want);
  }
  const stored = String(asset?.Category || asset?.category || '').trim();
  if (isLoginModuleName(stored)) return modulesMatch(stored, want);
  return true;
}

function applyClassificationToRecord(target, classified) {
  if (!target || !classified) return target;
  // Snake_case only — these keys are written to Postgres.
  // Do not add ParentFolder / PathModule: normalizeDBData lowercases
  // them to parentfolder / pathmodule, which are not columns.
  if (classified.parent_folder) target.parent_folder = classified.parent_folder;
  if (classified.type) target.type = classified.type;
  if (classified.category) target.category = classified.category;
  if (classified.sub_category) target.sub_category = classified.sub_category;
  if (classified.make) target.make = classified.make;
  return target;
}

function overlayClassificationOnAsset(asset, folders, kinds, index) {
  const path = asset?.folder_path || asset?.FolderPath || asset?.folderPath;
  if (!path || !asset) return asset;
  const classified = classifyFolderPath(path, folders, kinds, index);
  applyClassificationToRecord(asset, classified);
  if (classified.folder_path) {
    asset.folder_path = classified.folder_path;
    asset.FolderPath = classified.folder_path;
  }
  if (classified.parent_folder) asset.ParentFolder = classified.parent_folder;
  if (classified.type) asset.Type = classified.type;
  if (classified.category) asset.Category = classified.category;
  if (classified.sub_category) asset.SubCategory = classified.sub_category;
  if (classified.make) asset.Make = classified.make;
  if (classified.module) asset.PathModule = classified.module;
  return asset;
}

module.exports = {
  splitFolderPath,
  isLoginModuleName,
  buildClassifyIndex,
  classifyFolderPath,
  assetMatchesModule,
  applyClassificationToRecord,
  overlayClassificationOnAsset
};
