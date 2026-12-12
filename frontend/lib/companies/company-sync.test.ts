import { describe, expect, it, vi } from "vitest";

vi.mock("@server/companies/companies.functions", () => ({
  createCompany: vi.fn(),
  listCompanies: vi.fn(),
}));

import { companyInputSchema, companyPatchSchema } from "@shared/domain/company";
import { companyFromServer, toCompanyInput, toCompanyPatch } from "./company-sync";

describe("company-sync", () => {
  it("envoie des champs acceptés par le serveur, sans « — » ni lien invalide", () => {
    const input = toCompanyInput({
      name: "  Acme ",
      domain: "acme.fr",
      industry: "—",
      location: "Lyon",
      size: "—",
      revenue: "",
      employees: 12.7,
      intent: "hot",
      linkedin: "linkedin.com/company/acme",
      website: "https://acme.fr",
      companyLogoUrl: "data:image/png;base64,AAAA",
    });
    expect(input).toMatchObject({
      name: "Acme",
      industry: "",
      location: "Lyon",
      employees: 12,
      website: "https://acme.fr",
      companyLogoUrl: "data:image/png;base64,AAAA",
    });
    expect(input).not.toHaveProperty("linkedin");
    expect(companyInputSchema.safeParse(input).success).toBe(true);
  });

  it("un patch n'envoie que les champs modifiés et efface un lien vidé", () => {
    const patch = toCompanyPatch({ saved: true, website: undefined, notes: "" });
    expect(patch).toEqual({ saved: true, website: null, notes: null });
    expect(companyPatchSchema.safeParse(patch).success).toBe(true);
    expect(toCompanyPatch({ tags: ["a"] })).toEqual({ tags: ["a"] });
  });

  it("affiche « — » pour les champs vides du serveur", () => {
    const c = companyFromServer({
      id: "1",
      name: "Acme",
      domain: "",
      industry: "",
      location: "Paris",
      size: "",
      revenue: "",
      employees: 0,
      intent: "warm",
    });
    expect(c).toMatchObject({ industry: "—", location: "Paris", size: "—", revenue: "—" });
  });
});
