// src/server/auth/avatar-url.test.ts

import { describe, expect, test } from "vitest";

import { assertHttpsAvatar } from "./avatar-url.server";

describe("assertHttpsAvatar", () => {
  test.each([undefined, null, "https://lh3.googleusercontent.com/a/photo.png"])(
    "accepte %s",
    (image) => {
      expect(() => assertHttpsAvatar({ image })).not.toThrow();
    },
  );

  test.each([
    "http://exemple.test/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//exemple.test/a.png",
    "/avatar.png",
    "",
    "https://",
    "https://" + "a".repeat(2050) + ".test",
  ])("refuse %s", (image) => {
    expect(() => assertHttpsAvatar({ image })).toThrow(
      "L'adresse de l'avatar doit commencer par https://.",
    );
  });

  test("contrôle aussi le nom de colonne avatarUrl", () => {
    expect(() => assertHttpsAvatar({ avatarUrl: "http://exemple.test/a.png" })).toThrow();
  });

  test("refuse une valeur qui n'est pas une chaîne", () => {
    expect(() => assertHttpsAvatar({ image: 42 })).toThrow();
  });
});
