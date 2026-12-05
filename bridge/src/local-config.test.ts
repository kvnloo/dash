import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { factoryRepoDir, loadLocalEnv, ownerName, parseEnvFile, zer0DataDir } from "./local-config";

describe("local config (.env.local)", () => {
  test("parses comments, export, quotes and trailing comments", () => {
    expect(parseEnvFile("# c\nexport A=1\nB='two words'\nC=\"x # y\"\nD=v # note\n\nbad line\n")).toEqual({ A: "1", B: "two words", C: "x # y", D: "v" });
  });

  test("fills only unset keys; set variables win", () => {
    const dir = mkdtempSync(join(tmpdir(), "dash-env-"));
    const file = join(dir, ".env.local");
    writeFileSync(file, "DASH_ZER0_DATA=/srv/zer0/data\nDASH_OWNER_NAME=Local\n");
    const env: Record<string, string | undefined> = { DASH_OWNER_NAME: "Shell" };
    expect(loadLocalEnv(env, file)).toEqual(["DASH_ZER0_DATA"]);
    expect(env).toEqual({ DASH_OWNER_NAME: "Shell", DASH_ZER0_DATA: "/srv/zer0/data" });
    expect(loadLocalEnv({}, join(dir, "missing"))).toEqual([]);
  });

  test("portable defaults without any local file", () => {
    expect(zer0DataDir({ HOME: "/home/user" })).toBe("/home/user/.local/share/zer0");
    expect(zer0DataDir({ HOME: "/home/user", XDG_DATA_HOME: "/xdg" })).toBe("/xdg/zer0");
    expect(zer0DataDir({ DASH_ZER0_DATA: "/srv/z" })).toBe("/srv/z");
    expect(factoryRepoDir({ HOME: "/home/user" })).toBe("/home/user/zer0/oss-factory");
    expect(ownerName({})).toBe("The owner");
    expect(ownerName({ DASH_OWNER_NAME: "A. Person" })).toBe("A. Person");
  });
});
