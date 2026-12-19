import { describe, expect, it } from "vitest";
import { boundingBox, haversineKm, inBoundingBox, withinRadius } from "./haversine.js";

const london = { lat: 51.5074, lng: -0.1278 };
const paris = { lat: 48.8566, lng: 2.3522 };

describe("haversineKm", () => {
  it("is 0 for identical points", () => {
    expect(haversineKm(london, london)).toBe(0);
  });
  it("London to Paris is about 344 km", () => {
    expect(haversineKm(london, paris)).toBeCloseTo(344, 0);
  });
  it("is symmetric", () => {
    expect(haversineKm(london, paris)).toBeCloseTo(haversineKm(paris, london), 9);
  });
});

describe("boundingBox", () => {
  it("contains the center and a point inside the radius", () => {
    const box = boundingBox(london, 10);
    expect(inBoundingBox(london, box)).toBe(true);
    expect(inBoundingBox({ lat: 51.55, lng: -0.1 }, box)).toBe(true);
  });
  it("excludes far points", () => {
    expect(inBoundingBox(paris, boundingBox(london, 10))).toBe(false);
  });
});

describe("withinRadius", () => {
  it("filters and sorts by distance", () => {
    const items = [
      { id: "far", ...paris },
      { id: "mid", lat: 51.55, lng: -0.1 },
      { id: "near", lat: 51.51, lng: -0.13 },
    ];
    const result = withinRadius(items, london, 20);
    expect(result.map((r) => r.id)).toEqual(["near", "mid"]);
  });
});
