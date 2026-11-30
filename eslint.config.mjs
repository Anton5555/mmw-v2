import nextPlugin from "@next/eslint-plugin-next";
import reactPlugin from "eslint-plugin-react";
import hooksPlugin from "eslint-plugin-react-hooks";
import oxlint from "eslint-plugin-oxlint";
import tseslint from "typescript-eslint";

// oxlint (.oxlintrc.json) runs first and owns every rule it implements; the
// oxlint plugin below turns those off here. ESLint keeps only what oxlint
// can't check: @next/next/no-location-assign-relative-destination.
export default tseslint.config(
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "generated/**",
      // Vendored agent skills, not app code.
      ".agents/**",
      ".claude/**",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: {
      "@next/next": nextPlugin,
      react: reactPlugin,
      "react-hooks": hooksPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
      ...hooksPlugin.configs.recommended.rules,
      // `_`-prefixed names are intentionally unused (e.g. kept for API compatibility).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["scripts/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["**/generated/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  ...oxlint.buildFromOxlintConfigFile("./.oxlintrc.json"),
  {
    // Not implemented in oxlint, and they only validate React Compiler options
    // and "use memo if(...)" gating directives — this repo uses neither. Keeping
    // them would run the React Compiler over every file (~1.7s) to check nothing.
    rules: {
      "react-hooks/config": "off",
      "react-hooks/gating": "off",
    },
    // Disable comments now mostly target rules oxlint runs, which oxlint honors.
    linterOptions: { reportUnusedDisableDirectives: "off" },
  }
);
