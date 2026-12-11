// frontend/components/landing/landing-product.tsx
// Reproduction de l'écran Entreprises de l'app, avec des données d'exemple lisibles.

const menu = [
  ["Prospecter", ["Prospects", "Entreprises", "Carte Lead", "Agent IA", "Enrichissement"]],
  ["Engager", ["Séquences", "Emails"]],
] as const;

const sampleCompanies = [
  ["Atelier Nuage", "Lyon 3e", "24", "Agence web", "Recrute un développeur"],
  ["Studio Brume", "Villeurbanne", "12", "Création de sites", "Nouveau dirigeant"],
  ["Pixel Marée", "Lyon 7e", "38", "Agence digitale", "Levée de fonds"],
  ["Onde Courte", "Lyon 2e", "17", "Agence web", "Recrute un commercial"],
  ["Cap Rivage", "Écully", "45", "Conseil informatique", "Ouvre un bureau"],
] as const;

export function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span className={`lc-avatar ${size === "md" ? "lc-avatar-md" : ""}`} aria-hidden="true">
      {name[0]}
    </span>
  );
}

export function SignalTag({ children }: { children: string }) {
  return <span className="lc-signal">{children}</span>;
}

export function ProductScreen() {
  return (
    <div
      className="lc-app"
      role="img"
      aria-label="Écran Entreprises de Sonavit : la recherche « Agences web à Lyon, de 10 à 50 salariés, qui recrutent » trouve 128 entreprises, chacune avec sa ville, son effectif, son secteur et un signal récent."
    >
      <div className="lc-app-bar">
        <span className="lc-dot bg-[#ff5f57]" />
        <span className="lc-dot bg-[#febc2e]" />
        <span className="lc-dot bg-[#28c840]" />
        <span className="lc-app-url">app.sonavit.com/entreprises</span>
      </div>
      <div className="lc-app-body">
        <aside className="lc-app-menu">
          {menu.map(([title, items]) => (
            <div key={title} className="flex flex-col gap-1">
              <span className="px-3 pb-1 text-xs text-muted-foreground">{title}</span>
              {items.map((item) => (
                <span
                  key={item}
                  className={`rounded-[10px] px-3 py-2 text-sm ${item === "Entreprises" ? "bg-accent font-medium text-primary" : ""}`}
                >
                  {item}
                </span>
              ))}
            </div>
          ))}
        </aside>
        <div className="lc-app-main">
          <p className="font-display text-[32px] italic leading-none">Vos comptes cibles.</p>
          <div className="lc-app-search">
            <span className="min-w-0 flex-1 truncate">
              Agences web à Lyon, de 10 à 50 salariés, qui recrutent
            </span>
            <span className="lc-button lc-button-dark lc-button-sm">Chercher</span>
          </div>
          <p className="text-[13px] text-muted-foreground">
            128 entreprises trouvées · triées par signal récent
          </p>
          <table className="lc-app-table">
            <thead>
              <tr>
                <th>Entreprise</th>
                <th>Ville</th>
                <th>Effectif</th>
                <th>Secteur</th>
                <th>Signal</th>
              </tr>
            </thead>
            <tbody>
              {sampleCompanies.map(([name, city, size, sector, signal]) => (
                <tr key={name}>
                  <td>
                    <span className="flex items-center gap-3 font-medium">
                      <Avatar name={name} />
                      {name}
                    </span>
                  </td>
                  <td className="text-muted-foreground">{city}</td>
                  <td className="tabular-nums">{size}</td>
                  <td className="text-muted-foreground">{sector}</td>
                  <td>
                    <SignalTag>{signal}</SignalTag>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="lc-app-list">
            {sampleCompanies.slice(0, 3).map(([name, city, size, , signal]) => (
              <li key={name}>
                <span className="font-medium">{name}</span>
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {city} · {size} sal.
                  <SignalTag>{signal}</SignalTag>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
