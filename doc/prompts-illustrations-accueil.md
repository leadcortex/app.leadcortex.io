# Prompts ChatGPT · illustrations de la page d'accueil

Méthode : ouvre **une seule conversation ChatGPT**, colle d'abord le **prompt 0 (style)**, puis les autres un par un dans la même conversation. Toutes les images gardent ainsi le même style. Tu redessines ensuite chaque image dans Illustrator en SVG.

Fichiers attendus (je les branche dans le code dès qu'ils sont là) : `public/images/site/accueil/<nom>.svg`, avec le nom indiqué sur chaque prompt.

Si une image ne va pas, relance avec une des **corrections rapides** en bas de page.

---

## 0. Style (à coller en premier)

```
Pour toute cette conversation, tu vas créer des illustrations pour la page d'accueil d'un logiciel de prospection commerciale B2B appelé Sonavit (son univers est la mer : sonar, phare, port, bateaux, côte).

Style à respecter dans TOUTES les images :
- Illustration vectorielle isométrique (angle 30°), vue de haut en 3/4, comme une maquette d'architecte en coupe.
- Aplats de couleur, aucun dégradé, aucune texture, aucun flou, aucune ombre portée réaliste. Ombres seulement en aplat plus foncé sur les faces des volumes.
- Contours fins et réguliers bleu nuit (#1F2228), même épaisseur partout.
- Palette stricte : bleu vif #1F63DE (éléments importants), bleu moyen #8FB0F0, bleu très clair #E3EBFC, blanc #FFFFFF, gris très clair #F3F5F9, bleu nuit #1F2228. Un seul vert #2E9E62, uniquement pour les coches de validation. Pas d'autre couleur (ni orange, ni beige, ni violet).
- Fond blanc uni.
- Chaque objet est bien séparé des autres, avec un espace vide autour : aucun objet ne se chevauche, ne se touche ou ne fusionne avec un autre. Formes simples et lisibles, peu de détails, faciles à redessiner à la main.
- Petits personnages stylisés sans visage détaillé (comme les illustrations de magazines d'architecture), en bleu et blanc.
- AUCUN texte, aucune lettre, aucun chiffre, aucun logo de marque dans l'image. Les écrans et documents montrent seulement des barres grises à la place du texte.
- Laisse de grandes zones blanches vides là où je le demande : j'y placerai du texte moi-même.

Réponds juste « OK » et attends mes demandes.
```

---

## 1. Hero, version ordinateur · `hero.svg`

```
Image 1 (format paysage 16:9) : la grande illustration du haut de page. Elle explique le logiciel sans texte, comme un plan.

Une côte vue en isométrique. En bas à gauche, un phare posé sur un rocher, avec une antenne de sonar au sommet qui émet trois ondes concentriques bleu vif vers la droite.
Les ondes passent au-dessus d'une petite ville de bureaux (8 à 10 petits immeubles simples de tailles différentes). Trois de ces immeubles sont repérés par le sonar : toit bleu vif et petit fanion bleu.
Un quai en zigzag (comme une route qui serpente) relie quatre étapes, posées comme des maquettes en coupe, ouvertes sur le dessus, bien espacées :
1. Un bureau avec un grand écran qui affiche une seule barre de recherche vide et une personne qui tape au clavier.
2. Un petit bâtiment d'archives avec des tiroirs ouverts d'où sortent des fiches cartonnées qui volent vers l'écran.
3. Une table avec une personne qui relit une lettre à l'écran ; une grosse coche verte à côté.
4. Un ponton au bord de l'eau d'où partent trois enveloppes pliées en bateaux en papier, qui naviguent vers une table de rendez-vous (deux personnes qui se serrent la main, un calendrier posé sur la table).
L'eau est une surface bleu très clair avec quelques vagues dessinées en lignes fines.
À côté de chaque étape, garde une zone blanche vide (environ un quart de la largeur de l'étape) pour que j'y écrive un titre court.
Le haut de l'image reste blanc et vide sur un tiers de la hauteur.
```

## 2. Hero, version téléphone · `hero-mobile.svg`

```
Image 2 (format portrait 4:5) : la même scène que l'image 1, réorganisée en hauteur pour un téléphone.
Le quai descend en zigzag du haut vers le bas : en haut le phare-sonar et la ville, puis les quatre étapes l'une sous l'autre (écran de recherche, archives, relecture avec coche verte, ponton avec bateaux en papier et rendez-vous).
Chaque étape a une zone blanche vide à sa gauche ou à sa droite, en alternance, pour du texte.
```

---

## 3. Étape 1 · Décrire sa cible · `etape-phrase.svg`

```
Image 3 (format carré) : une seule scène isométrique.
Un bureau ouvert en coupe. Une personne assise tape sur un clavier. Au-dessus de l'écran flotte une grande bulle de dialogue rectangulaire (coins presque droits) avec trois barres grises (une phrase).
De la bulle descendent trois petites étiquettes rectangulaires séparées (bleu vif, bleu moyen, bleu clair) qui tombent dans un entonnoir.
Sous l'entonnoir, une pile de quatre petites cartes d'entreprise (un petit immeuble dessiné sur chaque carte).
Objets bien séparés, fond blanc, aucun texte.
```

## 4. Étape 2 · Les fiches se remplissent seules · `etape-registre.svg`

```
Image 4 (format carré) : une seule scène isométrique.
À gauche, un bâtiment public d'archives (style mairie simple, colonnes, sans drapeau ni écriture) ouvert en coupe, avec des étagères de tiroirs.
Des fiches cartonnées sortent des tiroirs et suivent une ligne pointillée jusqu'à une grande fiche d'entreprise posée à droite.
La grande fiche montre : une icône de petit immeuble en haut, puis cinq lignes de barres grises, dont trois sont en train de se remplir en bleu vif.
Objets bien séparés, fond blanc, aucun texte.
```

## 5. Étape 3 · Vous relisez, puis vous envoyez · `etape-message.svg`

```
Image 5 (format carré) : une seule scène isométrique.
Une personne debout devant un grand écran qui affiche une lettre (barres grises). À côté de l'écran, deux grands boutons rectangulaires en volume : un blanc et un bleu vif avec une coche verte.
À droite, une boîte aux lettres posée au bord d'un petit ponton ; une enveloppe pliée en bateau en papier part sur l'eau bleu très clair.
Objets bien séparés, fond blanc, aucun texte.
```

---

## 6. Pour qui · Seul · `pour-qui-solo.svg`

```
Image 6 (format carré, petite scène) : une pièce isométrique ouverte en coupe, comme une maquette.
Une seule personne à un bureau avec un ordinateur portable, une tasse, une plante. Par la fenêtre, on voit un petit voilier.
Ambiance calme, objets bien séparés, aucun texte.
```

## 7. Pour qui · À deux · `pour-qui-duo.svg`

```
Image 7 (format carré, même style que l'image 6) : une pièce isométrique un peu plus grande.
Deux personnes à deux bureaux face à face ; entre elles, un tableau blanc avec une liste (barres grises) et des cases cochées.
Objets bien séparés, aucun texte.
```

## 8. Pour qui · Équipe commerciale · `pour-qui-equipe.svg`

```
Image 8 (format carré, même style) : un plateau de bureaux isométrique en coupe.
Quatre personnes à des postes alignés, un écran mural qui montre un graphique en barres qui monte, une petite salle de réunion vitrée sur le côté.
Objets bien séparés, aucun texte.
```

## 9. Pour qui · Équipe technique · `pour-qui-tech.svg`

```
Image 9 (format carré, même style) : une pièce isométrique en coupe.
Deux personnes devant des écrans qui affichent des lignes de code (barres de couleur), une petite baie de serveurs, et un câble qui sort de la pièce et se branche dans un gros connecteur rectangulaire bleu vif posé à l'extérieur.
Objets bien séparés, aucun texte.
```

---

## 10. Tarifs · trois tailles de bateau · `tarif-1.svg`, `tarif-2.svg`, `tarif-3.svg`

```
Image 10 (format paysage 3:1) : trois bateaux isométriques côte à côte sur un fond blanc, bien espacés, posés sur un petit carré d'eau bleu très clair chacun.
De gauche à droite : un grand navire avec plusieurs cabines (équipe), un voilier moyen avec deux personnes (duo), une petite barque avec une personne (seul).
Même échelle pour l'eau, les bateaux grandissent de droite à gauche. Aucun texte.
```

---

## 11. Docs · Bien démarrer · `doc-demarrer.svg`

```
Image 11 (format 4:3) : une petite scène isométrique. Un ponton d'embarquement avec une bouée, une boussole posée sur une caisse, et une barque prête à partir.
Objets bien séparés, aucun texte.
```

## 12. Docs · Recherche en une phrase · `doc-recherche.svg`

```
Image 12 (format 4:3) : une petite scène isométrique. Une personne au bout d'une jetée regarde dans une longue-vue ; au loin, trois petits immeubles dont un avec un toit bleu vif.
Objets bien séparés, aucun texte.
```

## 13. Docs · Le registre public · `doc-registre.svg`

```
Image 13 (format 4:3) : une petite scène isométrique. Une bibliothèque d'archives en coupe avec des étagères de classeurs, une échelle, et une personne qui sort une fiche.
Objets bien séparés, aucun texte.
```

---

## 14. Appel final · `appel-final.svg`

```
Image 14 (format paysage 21:9) : une bande horizontale isométrique.
À gauche, le phare-sonar sur son rocher avec ses ondes ; à droite, un port avec trois petits bateaux et une table de rendez-vous sur le quai.
Tout le centre de l'image (environ la moitié de la largeur) reste blanc et vide : j'y mettrai le titre et le bouton.
Aucun texte.
```

---

## 15. Icônes isométriques · `icone-<nom>.svg`

```
Image 15 : une planche de 9 petites icônes isométriques, disposées en grille 3 x 3 avec beaucoup d'espace entre elles, même taille, même style, posées chacune sur un petit carré bleu très clair :
1. une loupe (recherche)
2. une carte pliée avec un repère (carte des prospects)
3. un petit robot simple à tête carrée (agent IA)
4. une fiche cartonnée avec des lignes qui se remplissent (enrichissement)
5. trois enveloppes reliées par une ligne pointillée (séquence)
6. une enveloppe ouverte (e-mail)
7. deux personnes reliées par un lien (réseau professionnel)
8. une bulle de discussion (messagerie)
9. un calendrier avec une case cochée en vert (rendez-vous)
Aucun texte, aucun logo de marque.
```

---

## 16. Bandeau du bas de page (facultatif) · `footer-cote.svg`

```
Image 16 (format très large 6:1) : une ligne de côte isométrique très simple vue de loin : quelques petits immeubles, le phare-sonar, l'eau en lignes fines. Tout en bleu très clair et blanc, très discret, pour être posé en fond derrière le bas de page.
Aucun texte.
```

---

## Corrections rapides (à coller si besoin)

- `Sépare davantage tous les objets : aucun ne doit en toucher un autre.`
- `Supprime tout texte, toute lettre et tout chiffre de l'image.`
- `Simplifie : moins de détails, formes plus grandes, contours plus réguliers.`
- `Respecte strictement la palette : uniquement #1F63DE, #8FB0F0, #E3EBFC, #FFFFFF, #F3F5F9, #1F2228 et le vert #2E9E62 pour les coches.`
- `Agrandis les zones blanches vides prévues pour le texte.`
- `Garde exactement le même angle isométrique et la même épaisseur de trait que les images précédentes.`
