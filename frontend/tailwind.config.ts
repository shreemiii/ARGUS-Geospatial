import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        argus: {
          bg: "#061229",
          panel: "#0a1a38",
          panelMuted: "#0f2650",
          border: "#28497f",
          text: "#ebf4fd",
          muted: "#b9cbe4",
          accent: "#e8c26a",
          good: "#4fd495",
          warn: "#edbf65",
          danger: "#ff7f7f",
        },
      },
      boxShadow: {
        panel: "0 18px 50px rgba(2, 5, 12, 0.55)",
        workspace: "0 40px 120px rgba(0, 0, 0, 0.45)",
      },
      transitionTimingFunction: {
        argus: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
