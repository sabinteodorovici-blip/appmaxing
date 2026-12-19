/** Fonturile incluse in public/fonts. Numele = numele complet pe care il cauta libass. */
export const FONTS = [
  { name: "Anton", file: "Anton-Regular.ttf" },
  { name: "Bebas Neue", file: "BebasNeue-Regular.ttf" },
  { name: "Archivo Black", file: "ArchivoBlack-Regular.ttf" },
  { name: "Poppins Bold", file: "Poppins-Bold.ttf" },
  { name: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf" },
  { name: "Poppins Black", file: "Poppins-Black.ttf" },
] as const;

export type FontName = (typeof FONTS)[number]["name"];
export const FONT_NAMES = FONTS.map((f) => f.name) as [FontName, ...FontName[]];
