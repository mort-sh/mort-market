import { describe, expect, test } from "bun:test";
import { completeArgs } from "../src/extension";

describe("completeArgs", () => {
	test("offers subcommands for an empty or partial prefix", () => {
		expect(completeArgs("")?.map(i => i.label)).toEqual(["detail", "position", "cycle", "status"]);
		expect(completeArgs("po")?.map(i => i.label)).toEqual(["position"]);
	});

	test("completes values with the full replacement text and a trailing space", () => {
		expect(completeArgs("detail f")).toEqual([{ value: "detail full ", label: "full" }]);
	});

	test("returns null when there is nothing to offer", () => {
		expect(completeArgs("zzz")).toBeNull();
		expect(completeArgs("cycle x")).toBeNull();
	});
});
