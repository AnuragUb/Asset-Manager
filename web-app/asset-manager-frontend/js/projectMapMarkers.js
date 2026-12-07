export const MARKER_KINDS = [
    { id: 'human', label: 'Human', icon: '/static/icons/project-map/human.svg', assign: 'employee' },
    { id: 'laptop', label: 'Laptop', icon: '/static/icons/project-map/laptop.svg', assign: 'asset' },
    { id: 'pc', label: 'PC', icon: '/static/icons/project-map/pc.svg', assign: 'asset' },
    { id: 'printer', label: 'Printer', icon: '/static/icons/project-map/printer.svg', assign: 'asset' },
    { id: 'wifi', label: 'Wifi', icon: '/static/icons/project-map/wifi.svg', assign: 'asset' },
    { id: 'keyboard', label: 'Keyboard', icon: '/static/icons/project-map/keyboard.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'mouse', label: 'Mouse', icon: '/static/icons/project-map/mouse.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'antivirus', label: 'Antivirus', icon: '/static/icons/project-map/antivirus.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'microsoft', label: 'Microsoft', icon: '/static/icons/project-map/microsoft.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'tally', label: 'Tally', icon: '/static/icons/project-map/tally.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'autocad', label: 'AutoCAD', icon: '/static/icons/project-map/autocad.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'adobe_pdf', label: 'Adobe PDF', icon: '/static/icons/project-map/adobe-pdf.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'mail', label: 'Mail', icon: '/static/icons/project-map/mail.svg', assign: 'asset', hidesWhenAttached: true },
    { id: 'color', label: 'Parent', icon: '/static/icons/project-map/color.svg', assign: 'none' }
];

export const COLOR_PRESETS = ['#2563EB', '#DC2626', '#16A34A', '#D97706', '#7C3AED', '#0891B2', '#111827'];

const KIND_BY_ID = Object.fromEntries(MARKER_KINDS.map((kind) => [kind.id, kind]));

export function markerKind(id) {
    return KIND_BY_ID[String(id || '').toLowerCase()] || KIND_BY_ID.laptop;
}

export function markerIcon(id) {
    return markerKind(id).icon;
}

export function isHumanKind(id) {
    return markerKind(id).id === 'human';
}

export function isColorKind(id) {
    return markerKind(id).id === 'color';
}

export function hidesWhenAttached(id) {
    return Boolean(markerKind(id).hidesWhenAttached);
}

export function clampMarkerSize(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 1;
    return Math.min(4, Math.max(0.2, n));
}
