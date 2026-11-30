# Conformité RGAA 4.1.2 — La bonne alternance — périmètre, score et défauts connus

Deux périmètres, à ne jamais confondre :
- **Périmètre de contrôle** : **toutes les pages de l'application Next.js** telle qu'elle est dans le repo, pas l'échantillon de pages d'un audit. Toutes sont vérifiées et leurs défauts signalés, administration comprise.
- **Périmètre de score** : le périmètre de contrôle **moins l'espace d'administration** (§ 1). Seules ces pages comptent dans le taux de conformité et dans les points gagnés ou perdus. Un défaut sur une page d'administration est signalé avec la mention « hors score (administration) » et ne change aucun chiffre.

Sources des statuts et défauts connus :
- **Dernière mesure** : grille DGEFP « Grille-RGAA-DGEFP-20261021.xlsx » (21/10/2026), non versionnée, à demander à la mission apprentissage. Seul le **statut global de chaque critère** (C / NC / NA) en est repris. Elle a été mesurée sur un échantillon de pages : son découpage par page n'est pas utilisé ici et ne doit pas l'être.
- **Défauts détaillés** : rapport « Audit RGAA 4.1 – DGEFP – 25/11/2025 » (Audit-Web), non versionné. Seuls les défauts dont le critère est encore NC en 10/2026 sont repris (§ 4), rattachés aux **composants et routes actuels**. Leur description date de 2025 : **toujours les confronter au code actuel avant de les reporter.**

## 1. Périmètres : toutes les pages contrôlées, l'administration hors score

### Inventaire (à recalculer à chaque revue, jamais figé)

Depuis la racine du repo `labonnealternance` :

```bash
# Toutes les pages : route ↦ score|hors-score ↦ fichier (groupes de routes "(…)" retirés)
find ui/app -name 'page.tsx' | sort | while read -r f; do
  r=$(printf '%s' "$f" | sed -E 's#^ui/app##; s#/\([^/]+\)##g; s#/page\.tsx$##')
  case "$f" in */administration/*) c="hors-score";; *) c="score";; esac
  printf '%s\t%s\t%s\n' "${r:-/}" "$c" "$f"; done
# États rendus aux usagers, à contrôler comme des pages (404, erreur, chargement)
find ui/app \( -name 'not-found.tsx' -o -name 'error.tsx' -o -name 'global-error.tsx' -o -name 'loading.tsx' \) | sort
```

Au 30/11/2026 : **127 pages contrôlées**, dont **100 comptées dans le score** et 27 pages d'administration hors score, plus 11 fichiers d'état (`not-found`, `error`, `global-error`, `loading`), aucun sous l'administration. Ces nombres sont indicatifs : citer ceux que la commande renvoie.

### Règles de périmètre

| Cas | Contrôlé et signalé | Compté dans le score |
|---|---|---|
| Pages publiques : accueil, recherche, détails formation / offre, candidature (`/postuler`), éditorial, guides, `/alternance/*`, landing pages, pages Notion, `/plan-du-site`, `/1jeune1solution*`, `/test-widget` | Oui | Oui |
| Pages arrivées par mail : `/formulaire-intention`, `/detail-rendez-vous/[id]`, `/desinscription`, `/optout/*`, `/premium/*`, `/rdva`, `espace-pro/(from-mail)/*` | Oui | Oui |
| Espace pro authentifié **CFA, entreprise, OPCO** : `/espace-pro/cfa/*`, `/espace-pro/entreprise/*`, `/espace-pro/opco/*` | Oui (contrôle statique toujours, runtime si un compte de test est fourni) | Oui |
| Création de compte, authentification, widget de dépôt d'offre (`/espace-pro/creation/*`, `/espace-pro/authentification/*`, `/espace-pro/widget/*`), impression d'offre | Oui | Oui |
| États `not-found`, `error`, `global-error`, `loading` | Oui | Oui |
| **`/espace-pro/administration/*`** (accès réservé `AUTHTYPE.ADMIN` par `isUnallowedPathForUser` dans `ui/proxy.ts`) | **Oui** (runtime avec un compte admin de test, sinon statique) | **Non — seule exclusion du score** |
| Composant rendu **uniquement** par des pages d'administration | Oui | Non |
| Composant partagé entre une page d'administration et une page comptée (ex. `components/DepotOffre`, `FormulaireEditionOffreStep1.tsx`) | Oui | Oui, au titre des pages comptées qui le rendent |
| Routes techniques sans UI : `bff/`, `healthcheck/`, `robots.ts`, `manifest.ts`, sitemaps, `llms.txt` | Sans objet | Sans objet |

Si la règle d'accès de `ui/proxy.ts` change (nouveau rôle admin, nouveau préfixe), relire `isUnallowedPathForUser` et ajuster la liste hors score : seule une page réservée aux administrateurs en relève.

Une route dynamique (`[id]`, `[slug]`) compte pour **une page par gabarit**. Au runtime, en contrôler une instance (URL du sitemap ou identifiant demandé à l'utilisateur).

## 2. Statut des critères — dernière mesure (grille DGEFP du 21/10/2026)

| Indicateur | 11/2025 | 10/2026 |
|---|---|---|
| Taux de conformité global (critères C / (C + NC)) | 48,33 % (29 / 60) | **81,97 %** (50 / 61) |
| Critères conformes / non conformes / non applicables | 29 / 31 / 46 | 50 / 11 / 45 |

Critères NC au 21/10/2026 (11) : **5.6, 7.1, 7.3, 9.1, 9.3, 10.2, 10.3, 10.13, 12.1, 12.2, 13.1**.

Ce statut a été établi sur un échantillon ; le périmètre de score de ce skill est l'application entière hors administration. Conséquences :
- Un critère **C** dans la grille est **présumé C**, pas acquis : un défaut trouvé sur n'importe quelle page du périmètre de score le rend NC, que la page ait été vue par l'audit ou non.
- Un critère **NC** ne bascule en C que lorsqu'**aucune page du périmètre de score** ne porte plus le défaut, pas seulement les pages où il a été relevé.

## 3. Calcul du score et des points à gagner

- **Statut d'un critère** : NC si au moins une page du périmètre de score est NC ; C si aucune page NC et au moins une C ; NA si NA partout. Dénominateur : critères C + NC (61 à la dernière mesure). Les pages d'administration n'entrent ni dans le statut ni dans le dénominateur : un critère NC **uniquement** sur l'administration reste C pour le score.
- **Bascule NC → C = +1,64 pt** sur le taux global (100 / 61). Elle exige que le critère soit conforme sur **toutes** les pages du périmètre de score : le vérifier en passant les sondes du critère sur tous les fichiers UI (`ui/app`, `ui/components`, styles), administration comprise, ou par `/audit-rgaa <critère>`, puis classer chaque occurrence : page comptée ou administration. Une occurrence restante sur l'administration n'empêche pas la bascule ; elle est signalée « hors score ». Tant que ce contrôle n'est pas fait, écrire « bascule : non établie », jamais « oui ». Une correction partielle vaut 0 pt.
- **Régression C → NC = −1,64 pt** (49 / 61 = 80,33 %) dès qu'**une** page du périmètre de score est touchée. Un défaut introduit sur une page d'administration seule ne coûte aucun point : le signaler quand même, « hors score (administration) ». Les 50 critères C, dont les 20 corrigés depuis 2025 (§ 5), sont autant de régressions possibles.
- **Nouvelle applicabilité** : un critère NA qui devient applicable (vidéo, iframe, CAPTCHA…) sur une page comptée entre au dénominateur ; C → 51 / 62 = 82,26 % (+0,29) ; NC → 50 / 62 = 80,65 % (−1,32). Sur l'administration seule, il n'y entre pas.
- Pas de taux par page : aucune base par page n'est tenue sur le périmètre complet. Pour une correction locale, dire combien de pages comptées restent NC sur le critère, et combien de pages d'administration (hors score).
- Objectif 100 % = 11 bascules. Les critères transverses (9.1, 10.2, 12.1) se corrigent surtout dans `Header.tsx`, `Footer.tsx` et les `layout.tsx` de groupe, qui couvrent d'un coup toutes les pages qui les rendent.

### Priorisation : où se trouvent les défauts connus

« Zones connues » = composants et routes où le défaut a été relevé. Elles ne sont **pas exhaustives** : un composant partagé porte le défaut sur toutes les pages qui le rendent (lister ses consommateurs), et d'autres pages peuvent le porter.

| Critère | Zones connues (composants → routes) | Correction principale |
|---|---|---|
| 5.6 | `app/(espace-pro)/_components/Table.tsx`, `TableWithPagination.tsx`, `VirtualTable.tsx` → `/espace-pro/cfa`, et toute page qui rend ces tableaux | `<th>` Actions avec texte `fr-sr-only` |
| 10.3 | `CreationCompte.tsx` (bloc OPCO) → `/espace-pro/creation/entreprise`, `/espace-pro/creation/cfa` ; `components/DepotOffre` → toutes les routes de création / édition d'offre | ordre DOM = ordre visuel |
| 10.13 | `InfoToolTip.tsx`, `CustomTooltip.tsx` → création de compte, création / édition d'offre, comptes entreprise / CFA / OPCO | `Tooltip` DSFR |
| 7.3 | tooltips ci-dessus ; tri des tableaux espace pro | `<button type="button">`, `aria-sort` |
| 9.3 | pages Notion (`/faq` et autres `(editorial-with-notion)`), `components/ItemDetail` (détails d'offre et de formation) | `<ul>/<ol>` réels, listes imbriquées dans le `<li>` |
| 13.1 | session de l'espace pro (`shared/src/constants/session.ts`, `ui/proxy.ts`, layout `(connected)`) → toutes les pages `/espace-pro/{cfa,entreprise,opco}/*`, création de compte, dépôt d'offre | avertir + prolonger, ou session ≥ 20 h |
| 12.2 | layouts sans navigation : `(candidat)/(recherche)`, `emploi`, `formation`, `formulaire-intention`, `detail-rendez-vous`, `postuler`, `(from-mail)`, `(rdva)`, widget, pages de confirmation | sortie vers une page complète, navigation constante |
| 7.1 | `RechercheForm` (accueil), `SearchBar.tsx` (recherche), `ItemDetail`, `CandidatureLba`, pages Notion, tooltips, `DepotOffre`, tableaux espace pro | rôles, intitulés de boutons icône, `aria-label` qui reprend le visible |
| 12.1 | toutes les pages : le plan du site doit être atteignable depuis chacune, y compris celles sans footer | lien plan du site / recherche dans chaque layout |
| 9.1, 10.2 | transverses : `Footer.tsx`, titres simulés, liens externes et icônes CSS sur toutes les pages | voir § 4 |

## 4. Défauts connus encore ouverts, par composant

Rapport 2025 filtré sur les critères NC de la grille 10/2026. « Sév. » = sévérité 2025. « Routes » = routes où le défaut a été relevé **et** routes actuelles qui rendent le même composant ; recalculer les consommateurs avant de chiffrer. Quand la grille est NC sans défaut détaillé dans le rapport, la ligne le dit : le défaut est à identifier.

### Transverses (layouts, header, footer, session)
| Critère | Sév. | Composant → routes | Problème → solution |
|---|---|---|---|
| 13.1 | Bloquant | Session espace pro → `/espace-pro/{cfa,entreprise,opco}/*`, création de compte, dépôt d'offre | Session expirant sans contrôle → supprimer / prolonger / ≥ 20 h. Au 30/11/2026, `SESSION_COOKIE_OPTIONS.maxAge` vaut 30 jours (`shared/src/constants/session.ts`) : vérifier qu'aucun autre délai (jeton, inactivité, formulaire) ne coupe la session avant de déclarer le critère conforme |
| 12.1 | Majeur | Toutes les pages | Un seul système de navigation. Le plan du site existe (`(editorial)/plan-du-site`, lié dans `Footer.tsx`) : vérifier qu'il est atteignable depuis **chaque** page du périmètre, y compris les layouts sans footer |
| 12.2 | Majeur | Layouts de processus (recherche, détails, pages arrivées par mail, confirmation) | Ni menu ni footer ; la fermeture renvoie vers une page sans navigation → renvoyer vers une page complète |
| 7.1 | Bloquant | Navigation SPA globale | Rôle lien / bouton incohérent → lien = changement de page ; bouton = action sur la page. (Le volet focus / titre, 12.8, est conforme en 10/2026.) |
| 9.1 | Majeur | `Footer.tsx` → toutes les pages avec footer | `fr-footer__top-cat` en `<h3>` → `<h2>` (un `<h2 class="fr-sr-only">` existe désormais : vérifier la hiérarchie résultante) |
| 10.2 | Bloquant | `Footer.tsx`, liens externes (Blog, Code source) | Icône « nouvelle fenêtre » en CSS seule → `title="Blog - Nouvelle fenêtre"` |

### Accueil et moteur de recherche — `app/(home)`, `app/_components/RechercheForm`, `app/(candidat)/(recherche)/recherche/_components/*`
Le moteur a été refondu (`#5146`, août 2026) : re-vérifier chaque ligne.
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 9.1 | Majeur | Accueil : « Se former et travailler en alternance » (`p.MuiTypography-body1`) | Titre simulé → `<h1>` |
| 9.1 | Majeur | Accueil : « Vous révéler le marché caché de l'emploi » (`h1#home-content-container`) | Niveau incohérent → `<h2>` |
| 9.1 | Majeur | Accueil : « La bonne alternance recense une liste d'outils… » (`p`) | Titre simulé → `<h2>` |
| 7.1 | Majeur | Autocomplétion métier / formation : `role="listbox"` avec `<li>` de groupe sans rôle (accueil et recherche) | → `role="option"` sur les options, `role="group"` sur les groupes |
| 9.1 | Majeur | « Métiers » / « Formations » dans la liste (`p.fr-text--bold`) | Titres simulés → en-têtes de groupe (`role="group"` + `aria-labelledby`) |
| 7.1 | Bloquant | Recherche : bouton loupe (`fr-icon-search`, submit) et « retour en haut » (`fr-icon-arrow-up-line`) | Sans intitulé → texte `fr-sr-only` |
| 9.1 | Majeur | Recherche : bandeau « Psst, nous avons une info pour vous ! » (`p.fr-text--lead`) | → `<h2>` |
| 10.2 | Bloquant | Recherche : « En savoir plus » nouvelle fenêtre (`fr-icon-map-pin-2-fill`) | → `title="xxx - Nouvelle fenêtre"` |
| 10.2 | Bloquant | Recherche : bouton tooltip « Employeur handi-engagé » (`#recherche-elligible-handicap-tooltip-button`) | Icône CSS seule → texte `fr-sr-only` |

### Détails d'offre et de formation — `components/ItemDetail` (dont `CandidatureLba`, `PartnerJobComponents`), `components/RDV` → `/formation/[id]/[intitule-formation]`, `/emploi/[type]/[id]/[intitule-offre]` (types `offres_emploi_lba`, `offres_emploi_partenaires`, `recruteurs_lba`), `/postuler`, et tout autre consommateur d'`ItemDetail`
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 10.2 | Bloquant | Boutons précédent / suivant / fermer (`title="previous"`, `"next"`, `"close"`, `ri-close-line`, `data-testid="close-detail-button"`) | Icône CSS → texte `fr-sr-only` en français |
| 7.1, 10.2 | Bloquant | Bouton `?` tooltip (`question-line`, `title="label"`) | → intitulé `fr-sr-only` |
| 7.1 | Majeur | « J'envoie ma candidature » (`aria-label="Ouvrir le formulaire d'envoi de candidature"`) | → `aria-label` commence par le visible, ou le retirer |
| 7.1 | Majeur | « Je prends rendez-vous » (`data-testid="prdvButton"`, `aria-label`) | → `aria-label` reprend le visible |
| 9.1 | Majeur | « Description de la formation », « Objectifs », « Sessions », « Description du métier » (`p` / `span`) | → titres au bon niveau |
| 9.1 | Majeur | Titre de la modale de candidature (`p.MuiTypography-body1`) | → `<h2>` (ou `title` de `createModal`) |
| 9.3 | Majeur | « Qualités souhaitées » (puces « • » dans `span`) | → `<ul><li>` |
| 9.3 | — | sans défaut détaillé | défaut de liste à identifier : bloc « Nature du contrat / Niveau visé », descriptif d'offre partenaire, accordéon « Comment candidater ? » |
| 9.1 | Majeur | Accordéon « Comment candidater ? » : `h3.fr-accordion__title` sous un `h4` ; « Vous ne recevez pas de réponse ? », « Vous avez une proposition d'entretien ? » en gras | → `titleAs` cohérent ; vrais titres |
| 10.2 | Bloquant | Liens externes Diagoriente, clicnjob, cvdesignr, canva (icône CSS) | → `title="xxx - Nouvelle fenêtre"` |

### Pages Notion — `app/(editorial-with-notion)/*` (`/faq`, `/mentions-legales`, `/accessibilite`, `/politique-de-confidentialite`, `/conditions-generales-utilisation`), `public/styles/notion.css`
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 7.1 | Majeur | `<details>/<summary>` (`notion-toggle`) | → `role="button"` sur `summary` (ou `Accordion` DSFR) |
| 7.1 | Majeur | Side-menu `a.fr-sidemenu__link` qui change le contenu sans naviguer | → `<button>` ou `role="button"` + Entrée / Espace, `aria-current="true"` |
| 9.3 | Majeur | Listes imbriquées `notion-list` ; liste à tirets en `span` | → `<ul>` imbriqué dans le `<li>` parent ; `<ul><li>` |

### Pages éditoriales — `app/(editorial)/*`, `app/(landing-pages)/*`
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 10.2 | Bloquant | `/espace-developpeurs` : « Explorer l'API », « Voir la documentation » (`<a target=_blank>`) | → `title="xxx - nouvelle fenêtre"` |
| 9.1 | Majeur | `/espace-developpeurs` : « API » (`p.MuiTypography-body1`) | → titre au bon niveau |
| 9.1, 7.1 | Majeur | Guides (`/guide-*`, ex-page Ressources) : titres de cartes en `p.MuiTypography-body1`, encart « Diffusez simplement… », side-menu à `aria-current="page"` qui agit comme des onglets | → `<h3>` ; bouton + `aria-current="true"` — à localiser dans le code actuel |

### Pages arrivées par mail — `components/IntentionPage`, `components/MailCard.tsx`, `/detail-rendez-vous/[id]`
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 9.1 | Majeur | `/formulaire-intention` : « Objet : Réponse … de l'entreprise X » (`div.mail-card-title`) | → `<h2>` |
| 9.1 | Majeur | `/detail-rendez-vous/[id]` : « Un candidat souhaite être contacté… » (`p`), « Voici les coordonnées du contact : » (`span.MuiTypography-h6`) | → `<h1>`, `<h2>` |

### Formulaires espace pro — `components/espace_pro/Authentification/CreationCompte.tsx`, `SiretAutocomplete.tsx`, `(connected)/_components/InformationLegaleEntreprise.tsx`, `app/(espace-pro)/_components/InfoToolTip.tsx`, `FieldWithValue.tsx`, `AutocompleteAsync.tsx`, `components/DepotOffre`, `DropdownCombobox.tsx` → création de compte (`/espace-pro/creation/*`, widget), comptes (`/espace-pro/{entreprise,cfa,opco}/compte`, `cfa/entreprise/[establishment_id]/informations`), création / édition d'offre (`/espace-pro/entreprise/creation-offre`, `entreprise/offre/[job_id]`, `cfa/entreprise/[establishment_id]/creation-offre`, `cfa/entreprise/[establishment_id]/offre/[jobId]`, `opco/users/…/offre/[jobId]`, `/espace-pro/creation/offre`, `/espace-pro/widget/entreprise/offre`), `/espace-pro/cfa/creation-entreprise*`
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 7.3 | Bloquant | Tooltip SIRET / Enseigne (`fr-icon-information-line` sur `span`) | Non focusable → `<button type="button">` |
| 7.1 ×3 | Majeur | idem | Sans intitulé ; sans `role="tooltip"` ; non lié → `fr-sr-only` + `role="tooltip"` + `aria-describedby` (`Tooltip` DSFR) |
| 10.13 | Majeur | idem | Non fermable à Échap |
| 10.3 | Majeur | Bloc « Votre OPCO » (création de compte) | Ordre DOM ≠ visuel → déplacer avant Annuler / Suivant |
| 9.1 | Majeur | « Votre OPCO » (`p.MuiTypography-body1`) | → `<h2>` |
| 7.1 | Majeur | Bouton « Modifier » à côté de « Votre OPCO » | → `aria-describedby` vers le titre ou `fr-sr-only` « Modifier votre OPCO » |
| 7.1 | Bloquant | Formulaire d'offre : bouton `+` (nombre de postes) | Sans intitulé → `fr-sr-only` « Ajouter un poste » |
| 7.3, 10.13 | — | Formulaire d'offre, sans défaut détaillé | probablement les tooltips ci-dessus : à vérifier |
| 10.3 | Majeur | Formulaire « Votre offre » | Ordre DOM ≠ visuel : à identifier |

### Tableaux espace pro — `app/(espace-pro)/_components/Table.tsx`, `TableWithPagination.tsx`, `VirtualTable.tsx`, `PopoverMenu.tsx` → `/espace-pro/cfa`, `/espace-pro/entreprise`, `/espace-pro/opco*`, et toute page du périmètre qui les rend
| Critère | Sév. | Composant | Problème → solution |
|---|---|---|---|
| 10.2 | Majeur | Bouton loupe (`fr-icon-search-line`, `title="Lancer la recherche"`) | Icône CSS → texte `fr-sr-only` |
| 5.6 | Majeur | En-tête de colonne Actions vide (`th role="hack"`) | → « Actions » en `fr-sr-only` |
| 7.1 | Majeur | `role="hack"` | → supprimer |
| 7.1, 7.3, 10.2 | Bloquant | Tri « Entreprise » (icône cliquable, sans bouton, sans nom) | → `<button type="button">` + `fr-sr-only` + `aria-sort` |
| 10.2, 7.1 | Majeur | Bouton `#composition-button` (`fr-icon-settings-5-line`, `title="Actions sur l'entreprise"`, `aria-haspopup`) | → `fr-sr-only` « Actions » ; nom incluant l'entreprise |

## 5. Critères passés NC → C entre 11/2025 et 10/2026

Vingt critères ont basculé : **1.1, 1.2, 1.3, 3.2, 3.3, 6.1, 7.5, 8.6, 8.7, 8.9, 9.2, 10.7, 11.1, 11.4, 11.5, 11.6, 11.10, 11.13, 12.6, 12.8**. 11.11 (NA en 2025) est devenu applicable et conforme ; 8.8 et 11.7 restent NA.

Ce sont les zones de régression les plus probables, et elles n'ont été vérifiées que sur un échantillon : un diff qui touche un composant corrigé (formulaires espace pro, autocomplétions, `ItemDetail`, pages Notion, layouts) doit être vérifié sur ces critères, une rechute sur une seule page du périmètre de score coûtant 1,64 pt (sur l'administration : signalée, hors score). Les défauts 2025 correspondants ne sont plus listés ; leurs patterns restent décrits dans `criteres.md` et `patterns-stack.md`.

Indices dans le code (antérieurs à la grille, à garder en tête) :
- Plan du site : `ui/app/(editorial)/plan-du-site/page.tsx`, lié dans `Footer.tsx` (12.1).
- `Footer.tsx` : `<h2 className="fr-sr-only">Informations et liens du site</h2>` (9.1 footer).
- Nouveau moteur de recherche (`#5146`, août 2026) : `SkipLinks` desktop / mobile, `aria-labelledby` / `aria-describedby` / `aria-invalid` sur les champs de `SearchBar.tsx`.
- Commits antérieurs à l'audit 2025 : `<nav>` et rôles (#2556), `<title>` distincts (#2542), tableaux (#2585), alternatives images (#2546), liens d'évitement (#2331).
