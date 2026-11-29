import { GeistMono } from "geist/font/mono";

/** Self-hosted via @fontsource — avoids next/font/google build fetches. */
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-ext-400.css";
import "@fontsource/inter/latin-ext-500.css";
import "@fontsource/inter/latin-ext-600.css";

import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";

import "@fontsource/cairo/arabic-300.css";
import "@fontsource/cairo/arabic-400.css";
import "@fontsource/cairo/arabic-500.css";
import "@fontsource/cairo/arabic-600.css";
import "@fontsource/cairo/arabic-700.css";
import "@fontsource/cairo/latin-300.css";
import "@fontsource/cairo/latin-400.css";
import "@fontsource/cairo/latin-500.css";
import "@fontsource/cairo/latin-600.css";
import "@fontsource/cairo/latin-700.css";
import "@fontsource/cairo/latin-ext-300.css";
import "@fontsource/cairo/latin-ext-400.css";
import "@fontsource/cairo/latin-ext-500.css";
import "@fontsource/cairo/latin-ext-600.css";
import "@fontsource/cairo/latin-ext-700.css";

import "@fontsource/noto-kufi-arabic/arabic-400.css";
import "@fontsource/noto-kufi-arabic/arabic-500.css";
import "@fontsource/noto-kufi-arabic/arabic-600.css";
import "@fontsource/noto-kufi-arabic/arabic-700.css";
import "@fontsource/noto-kufi-arabic/latin-400.css";
import "@fontsource/noto-kufi-arabic/latin-500.css";
import "@fontsource/noto-kufi-arabic/latin-600.css";
import "@fontsource/noto-kufi-arabic/latin-700.css";

export const geistMono = GeistMono;

/** CSS variable class for mono; family names for the rest live in globals.css. */
export const fontClassName = geistMono.variable;
