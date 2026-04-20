/** @type {import('tailwindcss').Config} */
export default {
  content: ["./app/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class", // 修正：允许使用 class 切换深色模式
  theme: {
    extend: {},
  },
  plugins: [],
};
