import { useSettingsStore } from '@/store/settings';

export async function pickBackgroundImage() {
  const settings = useSettingsStore.getState();
  const dusk = settings.backgroundImagePath !== 'Dusk.svg';
  const sky = dusk ? ['#182840', '#d68274'] : ['#10485a', '#9edbc2'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
    <defs><linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/>
    </linearGradient></defs>
    <rect width="1600" height="900" fill="url(#sky)"/>
    <circle cx="1170" cy="350" r="135" fill="#fff3d3" opacity=".78"/>
    <path d="M0 570 360 300 735 641 900 492 1100 590 1420 385 1600 510V900H0Z" fill="#182d46" opacity=".48"/>
    <path d="M0 435 390 620 604 560 920 715 1220 580 1600 715V900H0Z" fill="#0a2239" opacity=".8"/>
  </svg>`;
  return {
    backgroundImage: 'data:image/svg+xml,' + encodeURIComponent(svg),
    backgroundImagePath: dusk ? 'Dusk.svg' : 'Lagoon.svg',
  };
}
