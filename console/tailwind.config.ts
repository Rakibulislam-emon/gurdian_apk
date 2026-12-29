import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#05080D",
          900: "#090E16",
          850: "#0C121C",
          800: "#111927",
          700: "#172233",
          600: "#223047",
        },
        line: {
          DEFAULT: "rgba(148, 172, 205, 0.14)",
          strong: "rgba(148, 172, 205, 0.28)",
        },
        mist: {
          50: "#EEF3F9",
          100: "#DCE5F0",
          200: "#C2CFE0",
          300: "#A7B7CC",
          400: "#8B9DB5",
          500: "#6C7F98",
          600: "#53657C",
        },
        signal: {
          DEFAULT: "#5FE3A1",
          soft: "rgba(95, 227, 161, 0.12)",
          line: "rgba(95, 227, 161, 0.35)",
        },
        warn: {
          DEFAULT: "#F4B860",
          soft: "rgba(244, 184, 96, 0.12)",
          line: "rgba(244, 184, 96, 0.35)",
        },
        danger: {
          DEFAULT: "#FF6B6B",
          deep: "#E5484D",
          soft: "rgba(255, 107, 107, 0.12)",
          line: "rgba(255, 107, 107, 0.38)",
        },
        trail: "#5CC8FF",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        panel: "inset 0 1px 0 0 rgba(255,255,255,0.035), 0 28px 60px -36px rgba(0,0,0,0.9)",
        alarm: "0 0 0 1px rgba(255,107,107,0.35), 0 18px 50px -20px rgba(229,72,77,0.55)",
      },
      keyframes: {
        "status-pulse": {
          "0%, 100%": { opacity: "1", transform: "scale(1)" },
          "50%": { opacity: "0.35", transform: "scale(0.82)" },
        },
        "radar-sweep": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "alarm-flash": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
      animation: {
        "status-pulse": "status-pulse 2s ease-in-out infinite",
        "radar-sweep": "radar-sweep 3.6s linear infinite",
        "alarm-flash": "alarm-flash 1.1s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
