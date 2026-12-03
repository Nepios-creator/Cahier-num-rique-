# Carnet intelligent (espace bureau) — branche `carnet-intelligent`

Rien de cette branche n'est déployé : ni la base Supabase, ni la fonction Edge, ni `main`.

## Ce que contient la branche
| Fichier | Rôle |
|---|---|
| `carnet-core.js` | Interface plein écran (#cc), dossiers, notes, réglages (thème, couleur, tuiles), accès, sauvegarde en ligne, envoi / impression / Word |
| `carnet-audio.js` | Enregistrement (reprise après coupure), import, transcription (`cn-transcrire`), résumé, PV structuré modifiable |
| `carnet-agenda.js` | Agenda, calendrier du mois, rappels (notification, voix, texte, report 10 min) |
| `carnet-outils.js` | Calculatrice, devises (taux du jour, copie hors ligne), dictionnaire (Wiktionnaire), « Reçues » |
| `carnet-demande.js` | « Demande à ton carnet » (recherche locale, réponse uniquement depuis les passages, sources cliquables) |
| `carnet-pay.js` | Écran de choix CAHIER / CARNET, confirmation, ouverture du Carnet après paiement, bouton 💼 |
| `supabase/functions/cn-carnet/index.ts` | IA : résumé, PV, demande (quotas : 30 / 20 / 40 par jour) |
| `supabase/migrations/20261203000000_carnet.sql` | Tables, accès, quotas, aiguillage des paiements |

Modifications de fichiers existants (petites) : `index.html` (6 balises script), `v32.js` (3 endroits : `espace` envoyé au serveur, ligne « Espace » du récapitulatif, message de confirmation), `supabase/functions/cn-fondeka-checkout/index.ts` (lecture et enregistrement de `espace`, uniquement s'il vaut `carnet`).

## Paiement : comment les deux espaces restent séparés
1. Compte sans accès Cahier : l'écran d'attente est remplacé par le choix **CAHIER (étudiants, bleu)** ou **CARNET (bureau, noir et or)**, puis un écran « Vous allez payer l'espace … » avec « Changer d'espace ». Le récapitulatif de paiement répète l'espace.
2. Mêmes formules et mêmes prix (`cn-fondeka-checkout` inchangé côté montants).
3. Le serveur enregistre `espace` dans `cn_fondeka_payments`. À la validation, `cn_fondeka_complete` aiguille : `carnet` vers `cn_carnet_subscriptions`, le reste vers l'ancienne fonction (renommée `cn_fondeka_complete_cahier`, code actuel conservé tel quel).
4. Un abonné Cahier n'a pas le Carnet, et inversement.

## Ordre de fusion conseillé
1. Sauvegarde / branche Supabase de test : appliquer la migration, déployer `cn-carnet` (secrets Mistral déjà présents) et la nouvelle `cn-fondeka-checkout`.
2. Tester avec un compte de test (voir la liste ci-dessous).
3. Fusionner la branche dans `main` (ou pull request), puis vérifier `index.html` en production.

## À vérifier avant de fusionner
- **Envoi d'un PV par un compte Carnet seul** : l'envoi écrit dans `cn_partages`, dont les règles (créée hors des migrations du dépôt) peuvent exiger un compte « validé » du Cahier. Si l'envoi échoue pour un abonné Carnet seul, ajouter une action « envoyer » dans `cn-carnet` (clé service) ou assouplir la règle.
- **Paiement réel** : un paiement de test Fondeka pour chaque espace ; contrôler que le Cahier (compte existant) reste actif et que `cn_carnet_subscriptions` est bien alimentée.
- **ADG** : le webhook enregistre aussi les ventes Carnet auprès d'ADG (plan selon la durée), donc commission ambassadeur comprise. À confirmer que c'est voulu.
- **Dictionnaire** : utilise l'API REST du Wiktionnaire depuis le navigateur ; non testée contre le vrai service (réseau du bac à sable restreint).
- **Rappels** : sans serveur de notifications push, un rappel ne sonne que si l'application est ouverte ou en arrière-plan ; fermée, il est rattrapé à la réouverture. Un vrai rappel application fermée demande Web Push (clés VAPID, table d'abonnements, tâche planifiée) : à prévoir en phase 2.
- **Audio** : les fichiers audio restent sur l'appareil ; seuls textes, transcriptions, PV et agenda sont sauvegardés en ligne.
- **IA** : `cn-carnet` utilise `mistral()` de `_shared/cn-common.ts`. Au besoin, y brancher le routeur `cn-llm` (secours Groq / Google / Cloudflare) comme les autres fonctions.

## Tests déjà faits (navigateur sans interface, faux Cahier)
Ouverture et accès, dossiers, notes, calculatrice (priorités, %, division par zéro, injection refusée), devises, dictionnaire (réponses simulées), nettoyage des documents reçus (scripts et attributs supprimés), rendu et échappement du PV, recherche locale de « Demande », rappel déclenché, calendrier, sauvegarde en ligne, écran de paiement, choix puis confirmation d'espace. Non testés : vrai micro, vrai paiement, vrai serveur.
