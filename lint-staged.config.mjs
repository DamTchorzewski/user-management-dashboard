// Runs on `git commit` (husky pre-commit) for the staged files only.
const config = {
  "*.{ts,tsx,js,mjs}": ["eslint --fix", "prettier --write"],
  "*.{md,json,yml,yaml,css,html}": "prettier --write",
};

export default config;
