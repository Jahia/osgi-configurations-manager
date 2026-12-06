// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveConfig, transformWithOxc, type OxcOptions } from "vite";
import vitestConfig from "./vitest.config";

// The module's own code compiles JSX to React.createElement, so it needs only the shared react
// entry. The webpack bundle imported react/jsx-runtime, which its federation did not share, and
// died on first render while the build, tsc and the unit tests passed. The Vite federation
// plugin shares react/jsx-runtime from the host react, and the bundled Moonstone imports it.

const sourceDir = join(process.cwd(), "src/javascript");
const sources = (readdirSync(sourceDir, { recursive: true }) as string[]).filter(
  (file) => /\.[jt]sx?$/.test(file) && !/\.test\.[jt]sx?$/.test(file),
);

const compile = async (oxc: OxcOptions | false | undefined, config: string) => {
  if (!oxc) {
    throw new Error(`${config} sets no oxc options`);
  }
  const { code } = await transformWithOxc('export const a = <a href="x"/>;', "a.jsx", oxc);
  return code;
};

describe("JSX runtime", () => {
  it("compiles JSX to React.createElement with the resolved build configuration", async () => {
    // Resolved with its plugins, so a plugin that changes the JSX options is seen too.
    const { oxc } = await resolveConfig(
      { configFile: "vite.config.ts", logLevel: "silent" },
      "build",
    );
    const code = await compile(oxc, "vite.config.ts");

    expect(code).toContain("React.createElement");
    expect(code).not.toMatch(/react\/jsx-(dev-)?runtime/);
  });

  it("compiles JSX to React.createElement with the Vitest configuration", async () => {
    const code = await compile(vitestConfig.oxc, "vitest.config.ts");

    expect(code).toContain("React.createElement");
    expect(code).not.toMatch(/react\/jsx-(dev-)?runtime/);
  });

  it("keeps react/jsx-runtime out of every source file", () => {
    const offenders = sources.filter((file) =>
      /react\/jsx-(dev-)?runtime/.test(readFileSync(join(sourceDir, file), "utf8")),
    );

    expect(offenders).toEqual([]);
  });
});
