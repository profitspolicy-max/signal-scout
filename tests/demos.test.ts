import { describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/lib/db";
import * as repo from "@/lib/repo";
import { generateReviewsDemo, generateWebsiteDemo, parseLlmJson, stripForbiddenDashes } from "@/lib/demos";

vi.mock("@/lib/anthropic", () => ({
  claudeComplete: vi.fn(async (system: string) => {
    if (system.includes("owner replies")) {
      return JSON.stringify(["Vielen Dank für das tolle Feedback! Wir freuen uns sehr.", "Danke, dass Sie sich die Zeit genommen haben. Bis bald!"]);
    }
    return JSON.stringify({
      hero: { headline: "Piercing mit Sorgfalt in Mitte", subheadline: "Individuell, hygienisch, entspannt.", cta: "Termin anfragen" },
      about: "Ein kleines Studio in Berlin Mitte.",
      services: [
        { title: "Ohr Piercings", description: "Von Helix bis Conch." },
        { title: "Beratung", description: "Ehrlich und kostenlos." },
        { title: "Schmuckwechsel", description: "Sanft und steril." },
      ],
    });
  }),
}));

function seedBiz(db: ReturnType<typeof createTestDb>) {
  const id = repo.insertBusiness(
    { operatorId: repo.getDefaultOperatorId(db), name: "Demo Studio", category: "piercing", district: "Mitte", address: "Teststr. 1", phone: "+49 30 123", email: "", websiteUrl: "", source: "manual" },
    db,
  );
  const recent = new Date().toISOString();
  repo.insertReview({ businessId: id, author: "", rating: 5, text: "Super sauber und freundlich, komme wieder.", reviewDate: recent, ownerResponse: "", language: "de" }, db);
  repo.insertReview({ businessId: id, author: "", rating: 5, text: "Tolle Beratung, sehr professionell und angenehm.", reviewDate: recent, ownerResponse: "", language: "de" }, db);
  return id;
}

describe("parseLlmJson / stripForbiddenDashes", () => {
  it("parses fenced JSON", () => {
    expect(parseLlmJson<string[]>('```json\n["a","b"]\n```')).toEqual(["a", "b"]);
    expect(parseLlmJson<{ x: number }>("Here you go:\n{\"x\":1}").x).toBe(1);
  });
  it("kills em and en dashes", () => {
    const em = String.fromCharCode(0x2014);
    const en = String.fromCharCode(0x2013);
    const out = stripForbiddenDashes(`a ${em} b ${en} c`);
    expect(out).not.toMatch(new RegExp(`[${em}${en}]`));
  });
});

describe("demo generators (mocked LLM, in-memory db)", () => {
  it("reviews demo: one reply per unanswered review, payload persisted", async () => {
    const db = createTestDb();
    const id = seedBiz(db);
    const p = await generateReviewsDemo(id, db);
    expect(p.items).toHaveLength(2);
    expect(p.items[0]!.reply.length).toBeGreaterThan(10);
    expect(repo.getDemo(id, "reviews", db)).not.toBeNull();
    for (const item of p.items) expect(item.reply).not.toMatch(/[–—]/);
  });

  it("reviews demo refuses when nothing is unanswered", async () => {
    const db = createTestDb();
    const id = repo.insertBusiness(
      { operatorId: repo.getDefaultOperatorId(db), name: "Empty", category: "", district: "", address: "x", phone: "", email: "", websiteUrl: "", source: "manual" },
      db,
    );
    await expect(generateReviewsDemo(id, db)).rejects.toThrow(/No unanswered reviews/);
  });

  it("website demo: real reviews become testimonials, contact from record only", async () => {
    const db = createTestDb();
    const id = seedBiz(db);
    const p = await generateWebsiteDemo(id, {}, db);
    expect(p.hero.headline.length).toBeGreaterThan(5);
    expect(p.services.length).toBeGreaterThanOrEqual(2);
    expect(p.testimonials).toHaveLength(2);
    expect(p.testimonials.some((t) => t.text.includes("sauber"))).toBe(true);
    expect(p.contact.phone).toBe("+49 30 123");
    expect(repo.getDemo(id, "website", db)).not.toBeNull();
  });

  it("website demo: gallery/team pass through, junk URLs dropped, kept on regenerate", async () => {
    const db = createTestDb();
    const id = seedBiz(db);
    const p = await generateWebsiteDemo(
      id,
      { gallery: ["https://example.com/a.jpg", "javascript:alert(1)"], team: [{ name: "Alex M.", role: "Piercer" }] },
      db,
    );
    expect(p.gallery).toEqual(["https://example.com/a.jpg"]);
    expect(p.team).toEqual([{ name: "Alex M.", role: "Piercer" }]);
    // regenerate without extras keeps them
    const p2 = await generateWebsiteDemo(id, {}, db);
    expect(p2.gallery).toEqual(["https://example.com/a.jpg"]);
    expect(p2.team).toHaveLength(1);
  });
});
