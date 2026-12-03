// mis-de-cote/frontend/components/people/actions-hors-mvp.tsx
// Boutons de la section Prospects retirés pour le MVP parce qu'ils ne faisaient
// qu'afficher un message (aucun traitement réel). Code d'origine conservé ici.
// Pour les rebrancher : un vrai module d'enrichissement (mis-de-cote/.../enrichment)
// et un serveur de séquences capable d'inscrire des prospects.

/* Liste (frontend/routes/app/people/route.tsx) :

  const bulkEnrich = useCallback(() => {
    addActivity("Enrichissement lancé", `${selectedIds.size} prospects`);
    toast.success(`Enrichissement lancé pour ${selectedIds.size} prospect(s)`);
    setSelectedIds(new Set());
  }, [selectedIds.size, addActivity]);

  // Barre de sélection (bureau)
  <button onClick={() => toast.success(`${selectedIds.size} ajouté(s) à une séquence`)}>
    <Send className="size-3.5" /> Séquence
  </button>
  <button onClick={bulkEnrich}>
    <Sparkles className="size-3.5" /> Enrichir
  </button>

  // Barre mobile : { label: "Enrichir", icon: Sparkles, onClick: bulkEnrich }
  // Feuille d'actions mobile : « Ajouter à une séquence » et « Enrichir »
  // Menu contextuel : onEnrich: bulkEnrich, onSequence: () => toast.success("Ajouté à une séquence")

  // Colonnes Téléphone / Email : bouton « Trouver »
  getPeopleColumns(prefs, {
    onFindEmail: (_id) => toast.success("Recherche d'email lancée en arrière-plan"),
    onFindPhone: (_id) => toast.success("Recherche de numéro lancée"),
  }, toggleLeadSaved)
  // people-columns.tsx affiche de nouveau « Trouver » dès que ces deux actions sont fournies.

Fiche (frontend/routes/app/people/$id.tsx) :
  - « Envoyer » de l'email ajoutait un faux message dans la boîte locale (store.sendEmail).
    Remplacé par l'ouverture de la messagerie (mailto:) + note dans le journal.
  - Softphone simulé : mis-de-cote/frontend/components/people/call-dialog.tsx.
    Remplacé par un lien tel: + journal d'appel.
*/

export {};
