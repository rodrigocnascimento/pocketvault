// Ícones geométricos (traço) por categoria de hardware. viewBox 24, stroke currentColor 1.75.

import type { IconType } from '../data/systemsMetadata';

const PATHS: Record<IconType, string> = {
  all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  controller:
    '<path d="M7.5 7.5h9a4.5 4.5 0 0 1 4.4 3.6l.9 4.6a2.6 2.6 0 0 1-4.6 2.1L15.6 16H8.4l-1.6 1.8a2.6 2.6 0 0 1-4.6-2.1l.9-4.6a4.5 4.5 0 0 1 4.4-3.6z"/><path d="M8 10.5v3M6.5 12h3"/><circle cx="15.5" cy="11" r=".6" fill="currentColor"/><circle cx="17.5" cy="13" r=".6" fill="currentColor"/>',
  'handheld-vertical':
    '<rect x="6" y="2.5" width="12" height="19" rx="2"/><rect x="8.5" y="5" width="7" height="6" rx=".8"/><path d="M9 15v3M7.5 16.5h3"/><circle cx="15.5" cy="15.5" r=".7" fill="currentColor"/><circle cx="14" cy="17.5" r=".7" fill="currentColor"/>',
  'handheld-wide':
    '<rect x="1.8" y="6.5" width="20.4" height="11" rx="3"/><rect x="7.5" y="8.5" width="9" height="7" rx=".8"/><path d="M4.2 12h2M5.2 11v2"/><circle cx="18.6" cy="11" r=".7" fill="currentColor"/><circle cx="19.6" cy="13" r=".7" fill="currentColor"/>',
  'dual-screen':
    '<rect x="5" y="2" width="14" height="9" rx="1.5"/><rect x="7.5" y="4" width="9" height="5" rx=".6"/><rect x="5" y="13" width="14" height="9" rx="1.5"/><rect x="9" y="15" width="6" height="4.5" rx=".6"/><path d="M6.6 17.2h1.4"/>',
  cartridge: '<path d="M5 3h14v13l-2 2v3H7v-3l-2-2z"/><rect x="8" y="5.5" width="8" height="6" rx=".8"/><path d="M9 18v3M12 18v3M15 18v3"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 5.5a6.5 6.5 0 0 1 6.5 6.5"/>',
  arcade: '<rect x="3.5" y="14.5" width="17" height="6" rx="1.5"/><path d="M10 14.5V9.6"/><circle cx="10" cy="7" r="2.8"/><circle cx="15" cy="17.5" r=".8" fill="currentColor"/><circle cx="17.6" cy="17.5" r=".8" fill="currentColor"/>',
  computer: '<rect x="3" y="3.5" width="18" height="11" rx="1.5"/><path d="M9 17.5h6M12 14.5v3"/><path d="M4 21h16"/>',
  fantasy: '<path d="M12 2.5l2.4 5 5.4.8-3.9 3.8.9 5.4L12 15l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/><path d="M5 21h14"/>',
  folder: '<path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
};

export function systemIcon(type: IconType, size = 18): SVGSVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg class="sys-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[type]}</svg>`;
  return tpl.content.firstElementChild as SVGSVGElement;
}
