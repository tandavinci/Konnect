// Colours copied from design/tokens.json (frontend npm run check:contrast fails if they drift).
// Read them through useTheme() or makeStyles(); there is no static colour object.
export interface ThemeColors {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  primary: string;
  primaryHover: string;
  onPrimary: string;
  navy: string;
  navyTint: string;
  onNavy: string;
  amber: string;
  onAmber: string;
  amberText: string;
  text: string;
  textMuted: string;
  link: string;
  success: string;
  warning: string;
  error: string;
  scrim: string;
}

export const darkColors: ThemeColors = {
  bg: '#000000',
  surface: '#0D0D0F',
  surface2: '#18181B',
  border: '#222326',
  borderStrong: '#62646C',
  primary: '#FE5000',
  primaryHover: '#E94800',
  onPrimary: '#000000',
  navy: '#13294B',
  navyTint: 'rgba(19,41,75,0.5)',
  onNavy: '#F7F6F2',
  amber: '#FF9E1B',
  onAmber: '#0A0A0C',
  amberText: '#FF9E1B',
  text: '#F7F6F2',
  textMuted: '#8E9099',
  link: '#FE5000',
  success: '#4ADE80',
  warning: '#FF9E1B',
  error: '#FF6B6B',
  scrim: 'rgba(0,0,0,0.7)',
};

export const lightColors: ThemeColors = {
  bg: '#FAF9F5',
  surface: '#FFFFFF',
  surface2: '#F3F1EA',
  border: '#E5E3DC',
  borderStrong: '#8E8B80',
  primary: '#FE5000',
  primaryHover: '#E94800',
  onPrimary: '#000000',
  navy: '#13294B',
  navyTint: 'rgba(19,41,75,0.08)',
  onNavy: '#FFFFFF',
  amber: '#FF9E1B',
  onAmber: '#0A0A0C',
  amberText: '#8A5A00',
  text: '#0A0A0C',
  textMuted: '#686A73',
  link: '#13294B',
  success: '#1B7F3B',
  warning: '#8A5A00',
  error: '#C62828',
  scrim: 'rgba(10,10,12,0.5)',
};
export const Fonts = {
  display: 'Fraunces_400Regular',
  displayBold: 'Fraunces_600SemiBold',
  ui: 'InstrumentSans_400Regular',
  uiMedium: 'InstrumentSans_500Medium',
  uiBold: 'InstrumentSans_700Bold',
};
export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 32,
};
export const FontSize = {
  xs: 11,
  sm: 13,
  md: 14,
  lg: 16,
  xl: 18,
  xxl: 24,
  title: 28,
};
export const BorderRadius = {
  sm: 2,
  md: 4,
  lg: 6,
  xl: 8,
  full: 999,
};
