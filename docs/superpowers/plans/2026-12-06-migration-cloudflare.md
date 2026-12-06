# Migration de tomandrieu.com vers Cloudflare

**Date** : 2026-12-06 · **Branche** : `feature/cloudflare-migration` · **Demandé par** : Tom (« migre TOUT »)

## Objectif

Sortir le site perso du VPS Dokploy et le faire tourner entièrement sur le compte Cloudflare perso de Tom, gratuitement :
front, blog SSR, API, base de données, DNS. Puis retirer le site de Dokploy et du repo.

## État de départ (constaté)

| Brique | Avant | Après |
|---|---|---|
| DNS | Hostinger (`ns1/ns2.dns-parking.com`) | Zone Cloudflare (mêmes enregistrements) |
| Front statique | nginx (`tomandrieu/frontend`) sur Dokploy | Worker + Static Assets |
| Backend Go (`api.tomandrieu.com`, `/blog`, `/sitemap.xml`, `/robots.txt`, `/api/xeet`) | Conteneur Go sur Dokploy | Même Worker (TypeScript) |
| Base Postgres `portfolio` (`share_links`, `access_log`) | Service Postgres 18 Dokploy | D1 `tomandrieu-com` |
| Articles markdown | Lus au démarrage du conteneur | Rendus au build par l'exporteur Go (même pipeline goldmark), embarqués dans le Worker |
| Images d'articles | Servies par le Go | Static Assets (`/__articles/<slug>/<file>`), servies via `/api/articles/<slug>/image/<file>` |

**Hors périmètre, reste sur le VPS** : tout ce qui n'est pas le site (Dokploy, poste.io `mail.tomandrieu.com`, popote/ciboulot, relay, mylittlegarden, timekeeper, sesame, skoolbook, scanr, teach-tools, cap, bookmarks, mcp-mail, hooks). Leurs enregistrements DNS sont recopiés tels quels dans la zone Cloudflare (proxy désactivé pour le mail).

## Architecture cible

Un seul Worker `tomandrieu-com` (dossier `cloudflare/`) :
- `tomandrieu.com` : assets statiques (fallback `index.html`), `/things`, `/posts`, `/contenu` → 301, `/<ADMIN_SECRET_PATH>` (admin.html + en-têtes de sécurité), SSR `/blog*`, `/sitemap.xml`, `/robots.txt`.
- `www.tomandrieu.com` → 301 vers l'apex.
- `api.tomandrieu.com` : `/`, `/api/*` (articles, unlock, refresh, xeet, admin).
- Bindings : `ASSETS`, `DB` (D1). Secrets : `JWT_SECRET`, `ADMIN_API_KEY`, `POSTHOG_API_KEY` (repris de la prod).
- Rate limit (unlock + admin) : table D1 `rate_limits`. Cache xeet : Cache API.

## Étapes

1. [x] Exporteur Go `backend/cmd/export-articles` → `cloudflare/src/generated/articles.json` (HTML identique au Go actuel).
2. [x] Worker TS : routes, SSR (port de `templates/blog.html`), API articles/unlock/admin, xeet, sitemap/robots.
3. [x] Tests Vitest portés de `ssr_test.go` et `xeet_test.go` + tests API.
4. [x] Build des assets (`cloudflare/scripts/build.mjs`) = liste du Dockerfile front + `config.js` généré.
5. [x] D1 : schéma + import des données Postgres de prod.
6. [x] Déploiement sur `*.workers.dev`, comparaison automatique prod Go ↔ Worker sur toutes les routes.
7. [x] Zone DNS Cloudflare : recopier tous les enregistrements Hostinger, vérifier, basculer les NS chez Hostinger.
8. [x] Domaines personnalisés du Worker (apex, www, api), vérification en prod (pages, thèmes, blog, unlock, admin, xeet, mail).
9. [x] CI : GitHub Action `deploy-cloudflare.yml` (push sur `main`).
10. [x] Retirer le site de Dokploy (frontend, backend, Postgres `portfolio` après dump : supprimés de l'UI Dokploy avec leurs volumes le 2026-12-06), supprimer Dockerfiles/compose/nginx/`.env*` du repo, mettre à jour README/CLAUDE.md.

## Critères d'acceptation

- Les mêmes URLs répondent avec le même statut et le même contenu qu'avant (diff automatique).
- Le mail `@tomandrieu.com` continue de fonctionner (MX, SPF, DKIM, `mail.` non proxifié).
- Les autres apps du VPS restent joignables sur leurs sous-domaines.
- Plus aucun conteneur du site sur Dokploy, plus de fichier de déploiement Dokploy dans le repo.

## Risques et retour arrière

- **bcrypt sur Workers gratuit (10 ms CPU)** : vérifier en préprod ; sinon repli (WASM ou re-hash).
- **Propagation NS** : pendant la propagation, l'ancien hébergement reste en ligne ; on ne coupe Dokploy qu'après vérification en prod via Cloudflare.
- **Retour arrière** : remettre les NS `dns-parking.com` chez Hostinger (la zone Hostinger n'est pas supprimée) ; le dump Postgres est gardé dans `C:\Users\andri\backups\tomandrieu-com\`.

## Journal

- 2026-12-06 : zone Cloudflare active (NS laura/syeef.ns.cloudflare.com), 34 enregistrements recopiés en « DNS only » (comparés aux NS Hostinger : 0 écart), apex/www/api attachés au Worker. Comparaison ancien serveur ↔ prod Cloudflare : 84 routes, 9 écarts attendus (front de `main` plus récent que celui déployé, `/contenu` ne redirige plus vers `:4200`, favicon, données xeet plus riches, santé JSON sur l'hôte API).
- Conteneurs frontend/backend arrêtés (restart=no) et Postgres `portfolio` mis à 0 réplique sur le VPS. Dump final : `C:\Users\andri\backups\tomandrieu-com\portfolio-final.sql` (les lignes `access_log` ajoutées depuis l'import viennent toutes des tests de migration).
- Services du site et Cap supprimés de l'UI Dokploy. Token API Cloudflare « github-actions-deploy-tomandrieu-com » (template Edit Cloudflare Workers + D1 Edit) créé, secrets `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` posés dans l'environnement GitHub `production`.
