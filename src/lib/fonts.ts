/** Fonturile incluse in public/fonts. Numele = numele complet pe care il cauta libass. */
export const FONTS = [
  { name: "Anton", file: "Anton-Regular.ttf" },
  { name: "Bebas Neue", file: "BebasNeue-Regular.ttf" },
  { name: "Archivo Black", file: "ArchivoBlack-Regular.ttf" },
  { name: "Poppins Bold", file: "Poppins-Bold.ttf" },
  { name: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf" },
  { name: "Poppins Black", file: "Poppins-Black.ttf" },
  // TikTok Sans (OFL, Google Fonts), instanta statica wght 800: fontul "Classic" din reel-urile competitorilor.
  { name: "TikTok Sans ExtraBold", file: "TikTokSans-ExtraBold.ttf" },
] as const;

export type FontName = (typeof FONTS)[number]["name"];
export const FONT_NAMES = FONTS.map((f) => f.name) as [FontName, ...FontName[]];

/** Inaltimea majusculelor in libass, ca fractie din marimea fontului (masurat cu ffmpeg/libass). */
export const CAP_RATIO: Record<FontName, number> = {
  Anton: 0.49,
  "Bebas Neue": 0.54,
  "Archivo Black": 0.51,
  "Poppins Bold": 0.4,
  "Poppins ExtraBold": 0.4,
  "Poppins Black": 0.4,
  "TikTok Sans ExtraBold": 0.515,
};
