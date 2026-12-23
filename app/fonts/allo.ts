import localFont from "next/font/local";

/**
 * Allo, the only typeface of Stagebook (https://allo.joshpuckett.me, SIL Open Font License, see allo-OFL.txt).
 * Made smaller for phones: weights 400 to 800 and roundness 50 to 100, with the size axis kept.
 * How each kind of text uses it is set in app/foundation.css.
 */
const allo = localFont({ src: "./allo-latin.woff2", weight: "400 800", display: "swap", variable: "--font-allo" });

/** The other alphabets Allo has. A phone only fetches this file when a name needs it. */
const more = localFont({
  src: "./allo-more.woff2", weight: "400 800", display: "swap", variable: "--font-allo-more", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-0130,U+0132-0148,U+014A-0151,U+0154-017F,U+0192,U+01A0-01A1,U+01AF-01B0,U+0218-021B,U+0237,U+0251,U+0254,U+0259,U+026A,U+0283,U+028A,U+0292,U+02BC,U+02C4-02C5,U+02C8,U+02CC,U+02D0,U+02DD,U+02E2,U+02EE,U+0300-0304,U+0306-030A,U+030C,U+031B,U+0323,U+0327-0328,U+03B8,U+03C0,U+0400-045F,U+0490-0491,U+058F,U+060B,U+09F3,U+0E3F,U+17DB,U+1D43,U+1D49,U+1D52,U+1D58,U+1E24-1E25,U+1E36-1E37,U+1E80-1E85,U+1E9E,U+1EA0-1EF9,U+2002-2003,U+2007-200B,U+202F,U+2032-2033,U+2070,U+2074-2079,U+2080-2089,U+20A1,U+20A6,U+20A9-20AB,U+20AD-20AE,U+20B1-20B2,U+20B4-20B5,U+20B8-20BA,U+20BC-20C0,U+2103,U+2109,U+2116,U+2153-2154,U+215B-215E,U+2194-2199,U+21A9,U+21B5,U+21BA-21BB,U+21D0,U+21D2,U+21D4,U+21E5,U+21E7,U+221E,U+2248,U+2260,U+2264-2265,U+22EF,U+2303-2304,U+2315,U+2318,U+2325-2326,U+232B,U+238B,U+23CE,U+2423,U+25A0-25A1,U+25B2,U+25B4,U+25B6,U+25B8,U+25BC,U+25BE,U+25C0,U+25C2,U+25C6,U+25CB,U+25CF,U+2605,U+2665,U+26A0,U+2713,U+2715,U+2717,U+276E-276F" }],
});

export const fontClasses = allo.variable + " " + more.variable;
