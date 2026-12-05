import { describe, expect, it } from "vitest";
import { buildKoboLaunchUrl, extractSubmission, normalizeVisitRef, responseEntries } from "@/lib/kobo/payload";
import { isAuthorizedWebhook } from "@/lib/kobo/webhook-auth";

const opts = { visitRefField: "visit_ref", visitTypeField: "visit_type" };

describe("Kobo payloads", () => {
  it("normalizes typed visit references", () => {
    expect(normalizeVisitRef("mv-1a2b3c4d")).toBe("MV-1A2B3C4D");
    expect(normalizeVisitRef(" MV 1A2B 3C4D ")).toBe("MV-1A2B3C4D");
    expect(normalizeVisitRef("1a2b3c4d")).toBe("MV-1A2B3C4D");
    expect(normalizeVisitRef("hello")).toBeNull();
    expect(normalizeVisitRef(undefined)).toBeNull();
  });

  it("extracts the delivery key, reference and visit type (both branches)", () => {
    const individual = extractSubmission(
      { _id: 4411, _xform_id_string: "aAbC", _submission_time: "2026-12-04T05:12:44", "intro/visit_ref": "MV-1A2B3C4D", "intro/visit_type": "individual" },
      opts,
    );
    expect(individual).toEqual({
      assetUid: "aAbC", submissionId: "4411", visitRef: "MV-1A2B3C4D", visitType: "individual", submittedAt: "2026-12-04T05:12:44.000Z",
    });
    const support = extractSubmission({ _id: 4412, _xform_id_string: "aAbC", visit_ref: "MV-1A2B3C4D", visit_type: "support" }, opts);
    expect(support.visitType).toBe("support");
    expect(extractSubmission({ _xform_id_string: "aAbC" }, opts).submissionId).toBe("");
  });

  it("drops Kobo metadata from report entries", () => {
    const entries = responseEntries({
      _id: 1, "meta/instanceID": "uuid:x", "formhub/uuid": "f", __version__: "v",
      "grp/class_observed": "3", "grp/notes": "Good reading", empty: "",
      "children": [{ "children/name": "A" }],
    });
    expect(entries).toEqual([
      { question: "Class observed", answer: "3" },
      { question: "Notes", answer: "Good reading" },
      { question: "Children #1 · Name", answer: "A" },
    ]);
  });

  it("builds the launch URL with an Enketo prefill when configured", () => {
    expect(buildKoboLaunchUrl("https://ee-eu.kobotoolbox.org/x/F3VfB7Fn", "MV-1", "")).toBe("https://ee-eu.kobotoolbox.org/x/F3VfB7Fn");
    const url = new URL(buildKoboLaunchUrl("https://ee-eu.kobotoolbox.org/x/F3VfB7Fn", "MV-1", "/aAbC/visit_ref")!);
    expect(url.searchParams.get("d[/aAbC/visit_ref]")).toBe("MV-1");
    expect(buildKoboLaunchUrl("", "MV-1", "")).toBeNull();
  });
});

describe("webhook authentication", () => {
  const header = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString("base64")}`;
  it("requires configured matching Basic credentials", () => {
    expect(isAuthorizedWebhook(header("kobo", "s3cret"), "kobo", "s3cret")).toBe(true);
    expect(isAuthorizedWebhook(header("kobo", "wrong"), "kobo", "s3cret")).toBe(false);
    expect(isAuthorizedWebhook(null, "kobo", "s3cret")).toBe(false);
    expect(isAuthorizedWebhook(header("", ""), "", "")).toBe(false);
  });
});
