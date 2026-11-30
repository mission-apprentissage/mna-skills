---
name: review-rgaa
description: "Revue d'accessibilité du code UI (React / Next.js / MUI / react-dsfr) selon RGAA 4.1.2, WCAG 2.2 AA et WAI-ARIA 1.2 : contrôle les modifications d'une PR, d'une branche ou d'un diff, détecte les défauts préexistants sur les composants et pages touchés, couvre toutes les pages de l'application Next.js (administration contrôlée mais hors score), chiffre le gain sur le taux de conformité RGAA et propose les corrections. Déclenche sur : '/review-rgaa', 'accessibilité', 'a11y', 'RGAA', 'WCAG', 'ARIA', 'lecteur d'écran', 'navigation clavier', 'contraste', ou depuis review-code (contrôle RGAA du §3 « Analyser ») quand la PR touche l'UI."
---

# review-rgaa — Revue d'accessibilité RGAA / WCAG / ARIA

Tu agis comme expert accessibilité numérique et développeur front senior. La revue est **la tienne** : ne la délègue pas à un outil externe, un scanner automatique ne couvre qu'un tiers des critères.

**Référentiels** : RGAA 4.1.2 (106 critères, 13 thématiques) · WCAG 2.2 niveau AA · WAI-ARIA 1.2 (APG).
**Stack** : Next.js App Router (`ui/app`), React 19, MUI 7 (`@mui/material`), `@codegouvfr/react-dsfr`, Formik. Les recommandations proposent toujours d'abord le composant DSFR, puis MUI, puis le HTML natif. Jamais de solution Rails, Stimulus ou ERB.

**Deux objectifs, toujours dans cet ordre :**
1. **Le diff** — chaque ligne UI ajoutée ou modifiée respecte-t-elle les critères ? Une régression ou un défaut introduit est un finding au même niveau qu'un bug.
2. **Les composants et pages touchés** — les fichiers modifiés, et les pages qui les rendent, portent-ils des défauts préexistants ? Les signaler à part, chiffrés, sans bloquer la PR.

**Périmètre de pages** (`references/audit.md` § 1) :
- **Contrôle** : toutes les pages de l'application Next.js du repo, recalculées à chaque revue depuis `ui/app`, **administration comprise**. Toutes sont vérifiées et tous leurs défauts signalés.
- **Score** : les mêmes pages **sauf** l'espace d'administration (`/espace-pro/administration/*`, réservé `AUTHTYPE.ADMIN` par `ui/proxy.ts`). C'est la seule exception, et elle ne porte que sur le calcul : un défaut sur une page d'administration est signalé avec la mention **« hors score (administration) »** et ne modifie ni le taux, ni les bascules, ni les régressions.

Aucune page n'est « hors échantillon » : il n'y a pas d'échantillon.

---

## 1. Déterminer la cible

Lire `$ARGUMENTS` d'abord. Formes acceptées, à traiter sans reposer de question :

| Argument | Action |
|---|---|
| URL de PR ou `#5280` | `gh pr view` + `gh pr diff`, restreint aux fichiers UI |
| branche / chemin | `git diff main...<branche> -- ui/` |
| route ou page (`/recherche`, `espace-pro/entreprise/compte`) | mode **page** : audit du composant de page et de son arbre d'imports, sans diff. Une route `/espace-pro/administration/*` s'audite comme les autres, chaque finding porte « hors score (administration) » |
| composant (`SearchBar`, `ui/components/ItemDetail`) | mode **composant** : audit du fichier et de ses consommateurs |
| `--runtime` | force la vérification dans le navigateur (section 5) |
| aucun argument | **inférer** comme review-code : changements non commités → branche vs `main` → dernier commit |

Annoncer l'hypothèse en une ligne. Poser une question uniquement si les pistes sont vides ou contradictoires.

### Périmètre « UI impactée »

Un changement impacte l'UI dès qu'il touche un fichier de `ui/app`, `ui/components`, `ui/styles`, `ui/public/styles`, `ui/theme`, ou un fichier de `ui/utils` / `shared/src` qui produit du texte affiché : libellés et constantes d'affichage (`shared/src/constants`), messages de validation Zod (`shared/src/models`, `shared/src/validators`), titres de page (`ui/utils/routes.metadata.utils.ts`), messages d'erreur. Sont exclus : `*.test.*`, `ui/e2e`, `ui/scripts`, `ui/config*`, `ui/services` (hors chaînes affichées), fichiers de configuration.

Les fichiers rendus **uniquement** par des pages d'administration (`ui/app/(espace-pro)/espace-pro/(connected)/administration/**` et les composants dont tous les consommateurs y mènent) sont de l'UI comme les autres : ils sont revus, leurs findings sont signalés « hors score (administration) ». Un composant partagé entre une page d'administration et une page comptée compte dans le score au titre de cette dernière.

Si la cible ne contient aucun fichier UI : le dire en une ligne et s'arrêter. Pas de finding de remplissage.

---

## 2. Deux modes d'appel

### Mode autonome (`/review-rgaa`)
Suivre les sections 3 à 7 en entier. La restitution est celle de la section 6.

### Mode intégré (appelé par review-code, contrôle RGAA du §3)
review-code appelle ce skill **si et seulement si** la PR impacte l'UI (définition ci-dessus). Alors :
- Exécuter les sections 3, 4 et 5 sur le même diff, sans recharger le contexte déjà rassemblé par review-code.
- Restituer dans la revue globale sous un titre `**Accessibilité (RGAA)**`, numérotation `R1, R2…` distincte de `C/D/A`.
- Un finding **Bloquant** issu du diff (objectif 1) compte dans le total des bloquants de la revue. Les défauts préexistants (objectif 2) vont dans une ligne « Dette accessibilité » avec le gain de points, jamais dans les bloquants de la PR. Les findings sur l'administration gardent leur sévérité et portent « hors score (administration) » : ils n'entrent pas dans le gain.
- Le récapitulatif de review-code gagne une ligne : `RGAA : X findings (B/M/m) · gain potentiel +Y pts`.
- Pas de `AskUserQuestion` propre : les suites sont proposées par review-code.

---

## 3. Rassembler le contexte

1. **Inventaire des pages** : lancer la commande d'inventaire de `references/audit.md` § 1 (toutes les `page.tsx` de `ui/app`, chacune marquée `score` ou `hors-score`, plus les états `not-found`, `error`, `global-error`, `loading`). C'est le périmètre de la revue ; citer le nombre de pages contrôlées et, parmi elles, le nombre de pages comptées dans le score.
2. **Fichiers UI du diff** et, pour chaque composant modifié, ses **consommateurs** (`grep -rl "from \"@/…/Composant\""` dans `ui/`) jusqu'aux fichiers `page.tsx` ou `layout.tsx` : c'est la liste des pages touchées, exprimée en **routes** de l'inventaire. Un `layout.tsx` touché entraîne toutes les pages de son sous-arbre. Marquer chaque page touchée `score` ou `hors-score` (administration).
3. **Défauts connus** : pour chaque composant ou route touché, chercher les lignes qui le concernent dans `references/audit.md` § 3 et § 4 (indexées par composant et par route, pas par page d'audit). Ce sont des défauts préexistants à confirmer ou infirmer sur le code actuel. L'absence de ligne ne veut pas dire « conforme » : les défauts connus ne couvrent qu'une partie de l'application.
4. **Composants transverses** : si le diff touche `ui/app/_components/Header.tsx`, `HeaderNavigation.tsx`, `PublicHeader.tsx`, `Footer.tsx`, `Breadcrumb.tsx`, `ui/app/layout.tsx`, `ui/components/head.tsx` ou un `layout.tsx` de groupe, toutes les pages qui les rendent sont concernées. Le dire avec leur nombre (dont pages d'administration, hors score), et pointer les critères transverses NC (9.1, 10.2, 12.1) ainsi que les transverses corrigés depuis 2025 (6.1, 9.2, 12.6, 12.8) dont la régression coûterait 1,64 pt chacun.
5. **Lire les fichiers complets**, pas seulement le diff : un `aria-labelledby` ajouté ne vaut que si l'`id` existe et est unique dans la page rendue.
6. **Titres de page** : vérifier `METADATA` dans `ui/utils/routes.metadata.utils.ts` (registre server-only, cf. #5214 ; `routes.utils.ts` n'en garde qu'un commentaire de renvoi) ou la constante `metadata` du `page.tsx`, quand une page est ajoutée ou renommée.

Charger les références selon le besoin :
- `references/criteres.md` — les 106 critères, test de code par critère, correspondance WCAG 2.2, ce qui est vérifiable statiquement ou au runtime, dernier statut connu.
- `references/patterns-stack.md` — patterns corrects et pièges pour react-dsfr, MUI, Next.js, Formik dans ce repo.
- `references/audit.md` — périmètre et commande d'inventaire des pages, dernier statut des critères (grille du 21/10/2026), méthode de calcul des points, défauts connus par composant et route, critères corrigés depuis 2025.

---

## 4. Analyser

### Objectif 1 — Le diff, thème par thème

Passer les 13 thématiques dans l'ordre. Pour chacune, ouvrir la section correspondante de `references/criteres.md` et n'appliquer que les critères dont le sujet est présent dans le diff (une image, un lien, un champ…). Écrire « sans objet » pour les thèmes vides, ne pas les développer.

| Thème | Déclencheur dans le diff |
|---|---|
| 1 Images | `<img>`, `<Image>`, `<svg>`, `fr-icon-*`, `iconId`, `background-image` porteuse d'info |
| 2 Cadres | `<iframe>` |
| 3 Couleurs | `color`, `backgroundColor`, `fr.colors.*`, `sx` avec couleur, badge, état signalé par couleur |
| 4 Multimédia | `<video>`, `<audio>`, lecteur embarqué |
| 5 Tableaux | `<table>`, `Table` DSFR, `TableWithPagination`, `VirtualTable`, `react-table` |
| 6 Liens | `<a>`, `NextLink`, `DsfrLink`, `linkProps`, `href`, `target="_blank"` |
| 7 Scripts | tout composant interactif : `onClick`, `onKeyDown`, `Autocomplete`, `Tooltip`, modale, onglets, accordéon, menu, `aria-live`, toast |
| 8 Éléments obligatoires | `metadata.title`, `lang`, texte en langue étrangère, balise sémantique détournée (`<h3>` pour la taille, `<Typography variant="h2">` sans `component`) |
| 9 Structuration | titres `h1-h6`, `Typography variant="hN"`, listes (`<ul>/<ol>`, `List`), landmarks `<main>`, `<nav>`, `<header>`, `<footer>` |
| 10 Présentation | `outline`, `:focus`, `display: none` sur un contenu utile, icône CSS seule, `hidden`, `sr-only`, hauteur fixe + `overflow: hidden`, `position: sticky` |
| 11 Formulaires | `Input`, `TextField`, `Select`, `Checkbox`, `RadioButtons`, `useField`, `label`, `hintText`, `stateRelatedMessage`, `required`, `autoComplete`, `<fieldset>` |
| 12 Navigation | `SkipLinks`, `Breadcrumb`, `MainNavigation`, `tabIndex`, gestion du focus après navigation client (`router.push`, `useRouter`) |
| 13 Consultation | timeout de session, `setTimeout` qui modifie le contenu, animation, carrousel, `target="_blank"`, geste tactile (`react-swipeable`) |

Pour chaque finding, exiger les quatre éléments : **critère** (n° RGAA + SC WCAG), **preuve** (`fichier:ligne`, extrait), **impact utilisateur** (qui est exclu : lecteur d'écran, clavier seul, malvoyance, cognition), **correction** (code React prêt à coller, composant DSFR d'abord).

### Objectif 2 — Défauts préexistants sur les composants et pages touchés

Sur chaque fichier modifié et chaque page identifiée en section 3, administration comprise :

1. Confronter les défauts connus (`audit.md` § 3 et § 4, colonne « Audit » de `criteres.md`) au code actuel. Trois issues possibles : **toujours présent** (finding, avec preuve), **corrigé** (le dire, une ligne), **non vérifiable statiquement** (à passer au runtime, section 5).
2. Lancer les **sondes statiques** ci-dessous sur les fichiers concernés. Une sonde qui matche n'est pas un finding : ouvrir le code et qualifier.

```bash
# Titres simulés (9.1 / 8.9) : Typography stylé en titre sans balise de titre
grep -nE 'variant="h[1-6]"' <fichiers> | grep -v 'component="h'
# Éléments cliquables non natifs (7.3)
grep -nE '<(Box|div|span|Typography|Stack)[^>]*onClick' <fichiers>
# Ordre de tabulation forcé (12.8) et outline supprimé (10.7)
grep -nE 'tabIndex=\{[1-9]|outline: *"?none' <fichiers>
# Liens nouvelle fenêtre sans avertissement (13.2 / 6.1)
grep -nE 'target="_blank"' <fichiers> | grep -viE 'nouvelle fenêtre|title='
# Champs sans étiquette explicite (11.1) : input MUI/HTML sans label/aria
grep -nE '<(TextField|Input|OutlinedInput|Select|TextareaAutosize|input|textarea|select)\b' <fichiers> | grep -vE 'label=|aria-label|aria-labelledby|type="hidden"'
# Autocomplete manquant sur données personnelles (11.13)
grep -nEi 'name="?(nom|prenom|first_?name|last_?name|email|telephone|phone|tel|adresse)' <fichiers> | grep -v autoComplete
# Messages dynamiques sans zone live (7.5)
grep -nE 'useToast|setError|Alert|CircularProgress|Skeleton' <fichiers> | grep -vE 'role=|aria-live'
# Icône seule sans nom accessible (1.1 / 6.2 / 11.9)
grep -nE 'iconId=|fr-icon-|<Icon\b' <fichiers> | grep -vE 'title=|aria-label|aria-hidden'
# Images sans alt (1.1 / 1.2)
grep -nE '<(img|Image)\b' <fichiers> | grep -v 'alt='
# Balise lang sur texte étranger (8.7)
grep -nE '\b(Open source|Data|Dashboard|Newsletter|Cookies?|Widget)\b' <fichiers> | grep -v 'lang='
```

3. **Étendre à l'application** chaque critère qui porte un finding ou une correction : passer ses sondes (ci-dessus, ou `criteres.md`) sur tous les fichiers UI (`ui/app` administration comprise, `ui/components`, `ui/styles`, `ui/public/styles`), pas seulement sur les fichiers touchés. Lister les autres pages qui portent le même défaut, en séparant pages comptées et pages d'administration (hors score) : seules les premières disent si le critère bascule (section 6). Si le volume est trop grand pour la revue, le dire et renvoyer à `/audit-rgaa <critère>`.
4. Pour les composants d'interface complexes (combobox, modale, onglets, tooltip, menu, accordéon, tableau triable), comparer l'implémentation au pattern APG correspondant listé dans `patterns-stack.md`. Une divergence de rôle, d'état (`aria-expanded`, `aria-selected`, `aria-invalid`) ou de clavier (Échap, flèches, retour du focus) est un finding 7.1 ou 7.3.

### Angles morts récurrents (à passer systématiquement)

- **A — Le nom accessible ≠ le libellé visible.** Un `aria-label` qui ne contient pas le texte affiché casse la commande vocale (WCAG 2.5.3). Vérifier chaque `aria-label`, `title`, `homeLinkProps`.
- **B — L'`id` référencé.** Chaque `aria-labelledby`, `aria-describedby`, `aria-controls`, `htmlFor` doit pointer un `id` existant, unique, rendu **dans le même arbre DOM au même moment** (attention aux deux arbres desktop/mobile rendus en `display: none`, cf. `RechercheLayoutClient.tsx`). Préférer `useId()`.
- **C — Le composant tiers fait-il vraiment le travail ?** `Autocomplete` MUI pose `role="combobox"` et `listbox`, mais un `renderGroup` personnalisé peut produire des `<li>` sans `role="option"` (défaut 7.1 connu sur l'autocomplétion de l'accueil et de la recherche, encore NC en 10/2026). Lire le DOM produit, pas la doc.
- **D — Navigation client sans rechargement.** Après `router.push`, un filtre, une pagination ou une ouverture de panneau : où va le focus, le `<title>` change-t-il, le résultat est-il annoncé (`aria-live`) ? 12.8 était NC de façon transverse en 2025 et est conforme depuis la grille 10/2026 : une régression sur une seule page du périmètre coûte 1,64 pt.
- **E — L'erreur de formulaire.** À la soumission en erreur : `aria-invalid` sur le champ, message lié par `aria-describedby`, focus déplacé sur le premier champ en erreur, format attendu indiqué **avant** la saisie. Formik ne fait rien de tout ça par défaut.
- **F — Le contenu masqué.** `display: none`, `hidden`, `aria-hidden="true"` sur un contenu qui doit être lu ; `fr-sr-only` sur un contenu qui doit être vu. Un `aria-hidden` sur un élément focusable est une erreur bloquante.
- **G — La couleur seule.** Onglet actif, filtre sélectionné, champ en erreur, badge de statut : un second indicateur (texte, icône, `aria-selected`, `aria-current`) est obligatoire.

---

## 5. Vérifier par exécution

Aucune affirmation ne sort d'une lecture seule. Ce qui se vérifie statiquement se vérifie par `grep` et lecture du code. Le reste passe au navigateur.

**Statique** : `yarn typecheck` si des props ARIA typées ont été ajoutées (MUI refuse `aria-*` mal placé dans `slotProps`).

**Runtime** (obligatoire en `--runtime`, recommandé dès qu'un finding dépend du DOM rendu, du focus, du contraste ou d'un composant MUI) :

Les étapes ci-dessous sont des appels aux outils du navigateur intégré de Claude Code (`preview_start`, `read_page`, `javascript_tool`, `computer`, `resize_window`), pas des commandes shell. `ui-dev` et `server-dev` sont les configurations de `.claude/launch.json` du repo LBA. Si la session n'expose pas ces outils, passer directement au paragraphe « Incertain » en fin de section.

1. `preview_start` avec `name: "ui-dev"` (et `server-dev` si la page appelle l'API). Naviguer vers chaque route touchée de l'inventaire ; pour une route dynamique, une instance (URL du sitemap ou identifiant demandé). Pour une modification transverse, au moins une page par `layout.tsx` de groupe concerné. Les pages authentifiées de l'espace pro (CFA, entreprise, OPCO, administration) se testent avec un compte de test du rôle concerné fourni par l'utilisateur ; sans compte, les marquer « runtime non testé ».
2. `read_page` : arbre d'accessibilité réel. Vérifier noms, rôles, états, hiérarchie des titres, landmarks. C'est la preuve de référence pour 7.1, 9.1, 9.2, 11.1, 12.6.
3. `javascript_tool` pour les contrôles mécaniques :

```js
// Titres et landmarks
[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h => h.tagName + ' ' + h.textContent.trim().slice(0, 70))
[...document.querySelectorAll('header,nav,main,footer,[role]')].map(e => e.tagName + ' role=' + (e.getAttribute('role') || '(implicite)') + ' label=' + (e.getAttribute('aria-label') || ''))
document.title; document.documentElement.lang
// Références ARIA cassées (angle mort B)
[...document.querySelectorAll('[aria-labelledby],[aria-describedby],[aria-controls]')].flatMap(e => ['aria-labelledby','aria-describedby','aria-controls'].flatMap(a => (e.getAttribute(a) || '').split(' ').filter(Boolean).filter(id => !document.getElementById(id)).map(id => a + '→#' + id + ' manquant sur ' + e.outerHTML.slice(0, 80))))
// ids dupliqués (8.2)
Object.entries([...document.querySelectorAll('[id]')].reduce((m, e) => (m[e.id] = (m[e.id] || 0) + 1, m), {})).filter(([, n]) => n > 1)
```

4. **axe-core** : la CSP de LBA (`ui/next.config.mjs`, `script-src`, appliquée à toutes les routes en dev comme en prod) n'autorise aucun CDN. Ne jamais injecter une URL externe, l'injection échoue systématiquement. Deux voies qui fonctionnent réellement, toutes deux avec `axe-core` en devDependency de `ui` (il n'est pas installé : le proposer, ne pas l'ajouter sans accord) :
   - **Servir axe depuis `ui/public`** (`'self'` est autorisé) : copier `node_modules/axe-core/axe.min.js` (racine ou `ui/`) vers `ui/public/__axe.min.js`, injecter, puis **supprimer le fichier** avant toute fin de session. Il ne doit jamais être commité.

```js
await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/__axe.min.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s) })
const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map(n => n.target.join(' ')) }))
```

   - **Playwright**, déjà présent dans `ui` (`@playwright/test`, script `test:e2e`) : un script ponctuel avec `@axe-core/playwright` (devDependency à ajouter aussi) qui ouvre la route et appelle `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()`. Le script n'est pas commité.

   Si aucune voie n'est disponible dans la session : le dire et s'en tenir à `read_page` et aux contrôles `javascript_tool` ci-dessus. axe ne remplace pas la revue : il ne détecte ni les intitulés non pertinents, ni la gestion du focus, ni les titres simulés.

5. **Clavier** : `computer` avec `action: "key"`, `text: "Tab"` en répétition, puis `computer` avec `action: "screenshot"` : le focus est-il visible (10.7), l'ordre suit-il la lecture (12.8), Échap ferme-t-il modale et tooltip (7.3, 10.13), le focus revient-il sur le déclencheur ?
6. **Contraste** : `getComputedStyle` sur le texte et son fond, ratio calculé (formule WCAG). Seuils : 4,5:1 texte courant, 3:1 texte ≥ 24 px ou gras ≥ 18,5 px et composants d'interface (3.2, 3.3).
7. **Zoom 200 % et reflow 320 px** : `resize_window` en `mobile`, puis `javascript_tool` `document.documentElement.scrollWidth > innerWidth` (10.4, 10.11).

Si la vérification est impossible : écrire « Incertain — vérification au runtime requise » et le compter à part dans le récapitulatif. Ne jamais présenter une hypothèse comme un fait.

---

## 6. Chiffrer et restituer

### Points à gagner

Méthode de `audit.md` § 3, appliquée au **périmètre de score** (toutes les pages de l'application sauf l'administration) :
- Le **taux global** = critères C / (C + NC), critères NA exclus. Dernière mesure (grille du 21/10/2026) : 50 / 61 = **81,97 %** (48,33 % en 11/2025). Un critère C de cette grille n'est que **présumé** C sur le périmètre de score.
- Un critère passe NC → C **uniquement** quand plus aucune page comptée ne porte le défaut ; une occurrence restante sur l'administration ne l'empêche pas. Chaque bascule vaut **+1,64 pt** (100 / 61). La bascule s'établit par l'extension à l'application (section 4, objectif 2, étape 3) ; sans ce contrôle, écrire « bascule : non établie ».
- Une correction qui laisse le défaut sur d'autres pages comptées vaut **0 pt** sur le taux global : indiquer combien de pages comptées restent NC et lesquelles, puis les pages d'administration concernées (hors score).

Pour chaque finding, indiquer donc : dernier statut connu du critère (C / NC / NA), pages comptées qui portent encore le défaut (et pages d'administration, hors score), si la correction proposée **fait basculer le critère** et le gain correspondant. Si le critère est C, la correction évite une **régression de −1,64 pt** : le dire ainsi. Si le critère est NA et devient applicable (nouvelle vidéo, nouvel iframe), le dire : il entre au dénominateur.

**Défaut sur une page d'administration** : il se signale comme les autres (critère, preuve, impact, correction, sévérité), avec la mention **« hors score (administration) »** à la place du chiffrage. Il ne fait ni basculer ni régresser un critère, et n'entre pas dans le « Gain potentiel ». Un défaut présent à la fois sur l'administration et sur des pages comptées se chiffre au titre des pages comptées.

### Format de restitution (mode autonome)

Concis : le fait, la preuve, l'action. Numérotation `R1, R2…` stable.

```
Périmètre : <n> fichiers UI · <n> pages touchées sur <N> pages de l'application (/, /recherche, /rdva…) · dont administration (hors score) : <n>
Findings : Bloquant X · Majeur X · Mineur X   Préexistants : X   Hors score (administration) : X   Incertain (runtime) : X
Gain potentiel : +X,XX pts sur le taux global (n critères basculent) · régressions évitées : n
Vérifié par : <grep, typecheck, read_page, axe, clavier>   Confiance : Élevée / Moyenne / Faible
```

Puis, dans l'ordre, en omettant toute section vide :

**Bloquant** / **Majeur** / **Mineur** (objectif 1, le diff) — pour chacun :
`Rn — <critère RGAA> (WCAG <SC>) — fichier:ligne`
le fait en une phrase · l'impact utilisateur · la correction (bloc de code) · score : `critère NC · défaut aussi sur /espace-pro/entreprise/creation-offre, /espace-pro/cfa/entreprise/[establishment_id]/creation-offre → bascule : non (2 pages restantes) · +0 pt global`. Pour une page d'administration seule : `score : hors score (administration)`.

**Défauts préexistants sur les composants touchés** (objectif 2) — même format, préfixe `Rn (préexistant)`. Proposer d'ouvrir une issue via `/lba-issue` plutôt que d'élargir la PR, sauf si la correction tient en quelques lignes dans un fichier déjà modifié.

**Corrigé par cette PR** — défauts connus ou critères NC que le diff règle, une ligne chacun, avec les pages corrigées et le gain (bascule ou non).

**Conformes vérifiés** — une ligne : les critères effectivement contrôlés et conformes, en précisant s'ils l'ont été sur les pages touchées ou sur toute l'application. C'est ce qui rend la revue crédible.

Terminer par un `AskUserQuestion` : appliquer les corrections (toutes ou une sélection par numéro), lancer la vérification runtime, ouvrir les issues des préexistants (`/lba-issue`), enchaîner `/pull-request-lba`.

### Sévérité (échelle de l'audit)

- **Bloquant** : empêche une majorité d'utilisateurs en situation de handicap de percevoir ou d'interagir (champ sans étiquette, composant inutilisable au clavier, piège au focus, image porteuse d'information sans alternative, focus invisible, limite de temps non contrôlable).
- **Majeur** : difficulté réelle mais contournable (contraste, titre simulé, lien non explicite, message d'erreur non associé, message de statut non annoncé, landmark manquant).
- **Mineur** : gêne sans blocage (`autocomplete`, `lang` sur un mot, liste non structurée, légende de tableau).

---

## 7. Appliquer les corrections

1. Corriger les points demandés (par numéro : « fait R1-R3 »). Un point refusé ou reporté se dit, il ne se corrige pas en silence.
2. Respecter les patterns de `patterns-stack.md` : composant react-dsfr d'abord (`Input`, `Button`, `Accordion`, `Tabs`, `Table`, `SkipLinks`, `Badge`, `Alert`, `Tooltip`), MUI ensuite via `slotProps` / `inputProps` / `component=`, HTML natif enfin. Pas de `div` cliquable, pas de `tabIndex` positif, pas d'`aria-live` sur un `role="alert"`.
3. `useId()` pour tout couple label / champ / message d'erreur. Jamais d'`id` en dur dupliqué entre desktop et mobile.
4. Relancer `yarn typecheck` puis, si un DOM a changé, la vérification runtime de la section 5 sur la page concernée. Joindre la preuve (arbre `read_page` ou capture).
5. Ne pas commiter ni pousser : l'utilisateur commite lui-même. Enchaîner sur `/pull-request-lba` s'il le demande.
6. Une correction transverse (Header, Footer, layout) se mentionne avec le nombre de pages du périmètre qu'elle couvre, les pages qui ne la rendent pas (layouts sans header ou footer) et le nombre de critères qui basculent.

---

## Règles importantes

- Justifier chaque finding par le critère, la preuve et l'impact. Proposer une correction concrète en React, jamais en HTML abstrait quand un composant DSFR ou MUI existe.
- Ne pas inventer de problème. Un thème sans objet se dit en un mot. Une revue sans finding se dit en une ligne, avec la liste des critères vérifiés.
- Distinguer toujours ce qui vient du diff (objectif 1, bloque la PR si Bloquant) de ce qui préexiste (objectif 2, dette chiffrée, jamais bloquant pour la PR).
- Le périmètre de contrôle est l'application entière, recalculée depuis `ui/app`, administration comprise. Seul le score exclut l'administration : ses défauts se signalent, marqués « hors score (administration) ». Ne jamais restreindre la revue ni le chiffrage à une liste de pages figée.
- Les points partent du dernier statut connu des critères (grille du 21/10/2026) : le citer comme tel, et ne déclarer une bascule qu'après contrôle sur tout le périmètre.
- Aucune mention de Claude, d'IA ou d'outil de génération dans un texte destiné à la PR.
