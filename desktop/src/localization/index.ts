import {fa} from './fa';

export const locale = 'fa-IR' as const;
export const s = fa;
export {ltr} from './fa';

// XAML resolves this family from the packaged font directory, not installed fonts.
const fontFamily = 'ms-appx:///Assets/Fonts/#Vazirmatn';
export const typography = {
  text: {fontFamily, fontWeight: '400' as const, textAlign: 'right' as const},
  technical: {fontFamily, fontWeight: '400' as const, textAlign: 'left' as const},
  regular: {fontWeight: '400' as const},
  medium: {fontWeight: '500' as const},
  semibold: {fontWeight: '600' as const},
  bold: {fontWeight: '700' as const},
};
