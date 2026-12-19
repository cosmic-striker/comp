// Test-only CommonJS require hook that transpiles TypeScript via Babel when the
// installed Node.js build lacks native TypeScript support.
// Usage: node -r ./tests/ts-hook.cjs --test tests/*.test.ts
const fs = require("fs");
const babel = require("@babel/core");

require.extensions[".ts"] = function (module, filename) {
  const src = fs.readFileSync(filename, "utf8");
  const out = babel.transformSync(src, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [
      ["@babel/preset-typescript", {}],
      ["@babel/preset-env", { targets: { node: "current" }, modules: "commonjs" }],
    ],
  });
  module._compile(out.code, filename);
};
