// @vitest-environment node
import type { Alias, UserConfig } from "vite";
import viteConfig from "./vite.config";

const aliases = ((viteConfig as UserConfig).resolve?.alias ?? []) as Alias[];
const replacementOf = (name: string) =>
  aliases.find(({ find }) => (find instanceof RegExp ? find.test(name) : find === name))
    ?.replacement;

describe("the aliases of the build", () => {
  it("replaces monaco-worker-manager and its worker with the vendored copy", () => {
    expect(replacementOf("monaco-worker-manager")).toMatch(
      /\/vendor\/monaco-worker-manager\/index\.ts$/,
    );
    expect(replacementOf("monaco-worker-manager/worker")).toMatch(
      /\/vendor\/monaco-worker-manager\/worker\.ts$/,
    );
  });
});
