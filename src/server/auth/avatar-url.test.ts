// src/server/auth/avatar-url.test.ts

import { describe, expect, test } from "vitest";

import { assertHttpsAvatar, isUploadedAvatar } from "./avatar-url.server";

describe("isUploadedAvatar", () => {
  test("accepte une image en data URL", () => {
    expect(isUploadedAvatar("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
  });

  test.each([
    null,
    "https://exemple.fr/a.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:text/html;base64,PGI+",
    "data:image/png;base64,abc<script>",
    "data:image/png;base64," + "A".repeat(200_000),
  ])("refuse %s", (value) => {
    expect(isUploadedAvatar(value)).toBe(false);
  });
});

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
